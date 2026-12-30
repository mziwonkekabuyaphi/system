// lib/services/event-tickets.ts
/**
 * Events & tickets — WhatsApp side, multi-tenant, module-gated on "events".
 * ----------------------------------------------------------------------------
 * NOT the Rands tickets.* files. Those sat on purchases / tickets / wallet_transactions /
 * Yoco and a registration gate. This platform's events live in `events`,
 * `event_ticket_types`, `event_orders`, `event_tickets` (the same tables the admin
 * Events screens, box office and gate scanner use), keyed by tenant_id, with the
 * customer being a tenant_customers row.
 *
 * WHAT IT DOES
 *   - "Events": what is on sale at this shop, with tiers, prices and what is left
 *   - "My tickets": the customer's own live tickets, with the number the gate scans
 *   - "Buy Tickets": event -> tier -> quantity -> pay. Pay from the Passport balance (one database
 *     transaction), or by card on the SHOP'S OWN Yoco account (we only start the checkout here; the
 *     signed webhook issues the tickets once the payment is verified). Free tiers need no payment.
 *   - All prices and availability come from the database (event_quote_whatsapp), never from memory.
 *
 *   - VVIP tables (module "vvip"): an event with tables on sale gets a "VVIP tables" row in its ticket list,
 *     and typing "tables" / "book a table" goes straight there. The whole table flow lives in vvip-tables.ts.
 *
 * STATES (all prefixed "events_"; this service owns them, module-gated on "events"):
 *   events_choose_event -> events_choose_tier -> events_quantity -> events_choose_payment
 *   events_tbl_event -> events_tbl_package -> events_tbl_payment   (tables; handled by vvip-tables.ts)
 *   Tap-only: event and ticket are WhatsApp lists (ids evt_event:/evt_tier:), quantity is 1/2/"3 or more"
 *   buttons, payment is the Pay Now link. Typed numbers still work for older chats.
 * Menu taps are routed by id in action-router.ts; the buttons come back as typed text that the intent
 * router's exact-phrase fast path maps to the "events" intent.
 * MODULE GATE: action-router.ts gates the row / typed intent, and handle() checks the switch
 * again itself (same belt-and-braces as shisha and passport).
 * PRIVACY: only ever reads tickets of message.from's own customer record (or tickets issued to
 * that exact number at the box office). No way to look up another number's tickets.
 */

import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"

import type { RoutedIntent } from "@/lib/whatsapp/intent-router"
import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ActionResult } from "@/lib/types/action"
import type { ConversationState } from "@/lib/services/state"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getCustomer } from "@/lib/services/tenant-customer"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { isOnSaleNow } from "@/lib/services/event-windows"
import { applyDayRules, daysShort, daysText, loadEventDays, mapDay, type EventDay } from "@/lib/services/event-days"
import { formatPassportMoney } from "@/lib/services/passport"
import { getCardOption } from "@/lib/payments/card"
import { generateTicketQrCode, getOrderTicketQrs } from "@/lib/whatsapp/qr-generator"
import { getTenantDisplayName, scheduleOrderTicketImages } from "@/lib/whatsapp/ticket-image"
import { loadEventSalesRules, loadEventTicketDelivery, loadTableNames } from "@/lib/services/event-settings"
import { heldSeatIds, releaseSeats, seatLinkUrl } from "@/lib/services/seat-link"
import { seatMapMedia } from "@/lib/whatsapp/seat-map-image"
import { bestSeats, freeNumbersText, loadSeatAvailability, parseSeatNumbers, seatsText, type SeatRow } from "@/lib/services/event-extras"
import { buildChoiceList, clip } from "@/lib/whatsapp/utils/choice-list"
import {
  buyWithPassport,
  getEventPaymentOptions,
  quoteEventPurchase,
  startEventCardCheckout,
} from "@/lib/payments/event-checkout"
import { loadTablePackages, type TablePackage } from "@/lib/payments/vvip-checkout"
import { normName, parseTicketMessage, type ParsedCart } from "@/lib/site/ticket-cart"
import {
  beginBalancePayment,
  beginGuestPasses,
  beginTables,
  handleTableState,
  ID_TABLES,
  packageStep,
  readMyTableLines,
  tablesRowFor,
} from "@/lib/services/vvip-tables"

// ============================================================================
// CONSTANTS
// ============================================================================

const MAX_EVENTS_SHOWN = 5
const MAX_TICKETS_SHOWN = 10
/** QR images attached to "My Tickets" (the rest are still listed by number). */
const MAX_QR_IN_LIST = 5
/** An event with no end time is treated as still on for this long after it starts. */
const OPEN_ENDED_EVENT_HOURS = 6
const DEFAULT_TZ = "Africa/Johannesburg"

/** Shown when this shop can't take payment on WhatsApp (no Passport, no Yoco). */
const BUY_HELP = "To buy tickets, ask a team member at the shop or use the shop's online page."

export const EVENT_STATE_CHOOSE_EVENT = "events_choose_event"
export const EVENT_STATE_CHOOSE_TIER = "events_choose_tier"
export const EVENT_STATE_QUANTITY = "events_quantity"
export const EVENT_STATE_CHOOSE_PAYMENT = "events_choose_payment"
export const EVENT_STATE_SEAT_MODE = "events_seat_mode"
export const EVENT_STATE_SEAT_ROW = "events_seat_row"
export const EVENT_STATE_SEAT_PICK = "events_seat_pick"
export const EVENT_STATE_NAMES = "events_names"

const MAX_PER_PURCHASE = 10
const BUY_PATTERN = /\bbuy\b/
/** "tables", "book a table", "vip tables", "vvip": the customer wants a VVIP table, not a ticket. */
const BALANCE_PATTERN = /^pay (my |the )?(table )?balance$/
const GUEST_PASS_PATTERN = /^(guest passes?|my guests)$/
const TABLE_PATTERN = /\b(tables?|vip|vvip)\b/
/** Button label for paying on the secure online payment page (older chats may still hold a "Card" button). */
const PAY_NOW_BUTTON = "Pay Now"

// Tap-only purchase: ids carried by the list rows (WhatsApp returns them as message.interactiveId).
// The "evt_" prefix is also what action-router.ts uses to keep these taps out of its reset-word check.
const ID_EVENT = "evt_event:"
const ID_TIER = "evt_tier:"
const ID_MY_TICKETS = "evt_my"
const ID_SEAT_ROW = "evt_seatrow:"
const BEST_SEATS_BUTTON = "Best available"
const CHOOSE_SEATS_BUTTON = "Choose seats"
/** "ticket names": the customer adds the name of whoever will use each ticket (only events that ask for names). */
const NAMES_PATTERN = /^(ticket names?|attendee names?|name my tickets?|add names?)$/
/** One list holds 10 rows; one is kept for "My tickets". */
const MAX_TIER_ROWS = 9
/** Third quantity button when more than 3 tickets can be bought; the customer then types the number. */
const QTY_MORE_BUTTON = "3 or more"

const CANCEL_PATTERN = /^(cancel|no|stop|back|menu|main menu|nevermind|never mind)[.!]*$/i

const UNAVAILABLE_REPLY = "Sorry, I couldn't load that right now. Please try again in a moment."

/** Typed (or button) text that means "show me my tickets" rather than "show me the events". */
const MY_TICKETS_PATTERN = /\b(my tickets?|check my tickets?|view tickets?|my events?)\b/

// ============================================================================
// TYPES
// ============================================================================

interface EventRow {
  id: string
  name: string
  location: string | null
  start_time: string
  end_time: string | null
  collect_attendee_names?: boolean
  /** Multi-day events only. */
  days?: EventDay[]
}

/** Seats the customer chose (or was shown as best available) for this purchase. */
interface SeatChoice {
  /** Set when the seats were held from the tap-to-pick page. */
  holdKey?: string
  ids: string[]
  text: string
}

interface TierRow {
  sales_starts_at?: string | null
  sales_ends_at?: string | null
  id: string
  event_id: string
  name: string
  price: number | string
  capacity: number
  sold: number
}

interface TicketRow {
  id: string
  qr_token: string | null
  ticket_number: string
  event_id: string
  ticket_type_id: string
  status: string
  entries_allowed: number
  entries_used: number
  seat_label: string | null
  holder_name: string | null
}

// ============================================================================
// SHARED HELPERS
// ============================================================================

/** True while the event is still on or yet to start. */
function isStillOn(event: Pick<EventRow, "start_time" | "end_time">, nowMs: number): boolean {
  const end = event.end_time
    ? Date.parse(event.end_time)
    : Date.parse(event.start_time) + OPEN_ENDED_EVENT_HOURS * 3_600_000
  return end > nowMs
}

function formatWhen(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-ZA", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).format(new Date(iso))
  } catch {
    return ""
  }
}

const whenText = (e: { start_time: string; days?: EventDay[] }, timeZone: string) =>
  e.days ? daysText(e.days, timeZone).split("\n").join("\n   ") : formatWhen(e.start_time, timeZone)

function formatPrice(price: number): string {
  if (price <= 0) return "Free"
  const whole = Math.abs(price % 1) < 0.005
  return `R${price.toFixed(whole ? 0 : 2)}`
}

/** Events on sale (status active) that have not finished, soonest first. Throws on a database error. */
async function readOnSaleEvents(supabase: SupabaseClient, tenantId: string): Promise<EventRow[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id, name, location, start_time, end_time, collect_attendee_names")
    .eq("tenant_id", tenantId)
    .eq("status", "active")
    // A day of slack so a long-running event that started yesterday still shows; isStillOn does the exact cut.
    // Multi-day events started long ago can still be on, so the end counts too.
    .or(`start_time.gte.${new Date(Date.now() - 24 * 3_600_000).toISOString()},end_time.gte.${new Date().toISOString()}`)
    .order("start_time", { ascending: true })
    .limit(20)
  if (error) throw new Error(`Failed to read events: ${error.message}`)
  const now = Date.now()
  // The shop's "stop selling N minutes before the start" rule: closed events leave the list (the
  // database refuses the sale too, this just stops us offering what can't be bought).
  const { stopSalesMinutesBefore } = await loadEventSalesRules(supabase, tenantId)
  const cutoffMs = stopSalesMinutesBefore * 60_000
  const rows = (data ?? []) as EventRow[]
  const days = await loadEventDays(supabase, tenantId, rows.map((e) => e.id))
  // A multi-day event's cut-off applies per pass (applyDayRules), not to the whole event.
  return rows
    .map((e) => ({ ...e, days: days.get(e.id) }))
    .filter((e) => isStillOn(e, now) && (!!e.days || cutoffMs === 0 || now < Date.parse(e.start_time) - cutoffMs))
}

/** How many more tickets this customer may buy for the event under the shop's per-customer limit (null = no limit). */
async function remainingForCustomer(supabase: SupabaseClient, tenantId: string, eventId: string, customerId: string, limit: number | null): Promise<number | null> {
  if (limit == null) return null
  const { count } = await supabase
    .from("event_tickets")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("event_id", eventId)
    .eq("customer_id", customerId)
    .in("status", ["issued", "used"])
  return Math.max(limit - (count ?? 0), 0)
}

// ============================================================================
// EVENTS LIST
// ============================================================================

/** Offer buying only when this shop can take payment here: Passport on, a card provider connected, or a free tier. */
async function canBuyHere(supabase: SupabaseClient, tenantId: string, tiers: TierRow[], hasFreeTables = false): Promise<boolean> {
  return (
    tiers.some((t) => Number(t.price) <= 0 && t.capacity > t.sold) ||
    // A free table needs no payment; a paid one needs Passport or a card (the next two lines).
    hasFreeTables ||
    (await isModuleEnabled(tenantId, "wallet")) ||
    Boolean(await getCardOption(supabase, tenantId))
  )
}

function tierLine(t: TierRow): string {
  const left = Math.max(t.capacity - t.sold, 0)
  const status = left === 0 ? "sold out" : left <= 10 ? `only ${left} left` : `${left} left`
  return `${t.name} · ${formatPrice(Number(t.price) || 0)} (${status})`
}

async function buildEventsReply(supabase: SupabaseClient, tenantId: string, timeZone: string): Promise<ActionResult> {
  const events = (await readOnSaleEvents(supabase, tenantId)).slice(0, MAX_EVENTS_SHOWN)

  if (events.length === 0) {
    return {
      reply: "🎟️ *Events*\n\nThere are no events on sale right now. Check back soon!",
      buttons: ["My Tickets", "Main Menu"],
      nextState: null,
    }
  }

  const { data: tierData, error } = await supabase
    .from("event_ticket_types")
    .select("id, event_id, name, price, capacity, sold, sales_starts_at, sales_ends_at")
    .eq("tenant_id", tenantId)
    .eq("is_active", true)
    .in("event_id", events.map((e) => e.id))
    .order("sort_order", { ascending: true })
  if (error) throw new Error(`Failed to read ticket types: ${error.message}`)
  const tiers = await dayAware(supabase, tenantId, ((tierData ?? []) as TierRow[]).filter((t) => isOnSaleNow(t)))

  const blocks = events.map((event, i) => {
    const lines = [`${i + 1}. *${event.name}*`, `   📅 ${whenText(event, timeZone)}`]
    if (event.location) lines.push(`   📍 ${event.location}`)
    const eventTiers = tiers.filter((t) => t.event_id === event.id)
    if (eventTiers.length > 0) lines.push(...eventTiers.map((t) => `   🎟️ ${tierLine(t)}`))
    return lines.join("\n")
  })

  // Offer "Buy Tickets" only when this shop can take payment here: Passport on, a card provider connected, or a free tier.
  const canBuy = await canBuyHere(supabase, tenantId, tiers)

  return {
    reply: ["🎟️ *Upcoming events*", "", blocks.join("\n\n"), "", canBuy ? "Tap *Buy Tickets* to get yours." : BUY_HELP].join("\n"),
    buttons: canBuy ? ["Buy Tickets", "My Tickets", "Main Menu"] : ["My Tickets", "Main Menu"],
    nextState: null,
  }
}

// ============================================================================
// MY TICKETS
// ============================================================================

/** Customers' live tickets: issued (not yet fully used) for events that are still on. */
async function readUpcomingTickets(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string | null,
  phone: string,
): Promise<{ tickets: TicketRow[]; events: Map<string, EventRow>; types: Map<string, string> }> {
  // Own customer record, plus anything issued to exactly this number at the box office.
  const safePhone = phone.replace(/[^0-9+]/g, "")
  const filters = [customerId ? `customer_id.eq.${customerId}` : null, safePhone ? `customer_phone.eq.${safePhone}` : null].filter(
    (f): f is string => f !== null,
  )
  if (filters.length === 0) return { tickets: [], events: new Map(), types: new Map() }

  const { data, error } = await supabase
    .from("event_tickets")
    .select("id, qr_token, ticket_number, event_id, ticket_type_id, status, entries_allowed, entries_used, seat_label, holder_name")
    .eq("tenant_id", tenantId)
    .eq("status", "issued")
    .or(filters.join(","))
    .order("issued_at", { ascending: false })
    .limit(50)
  if (error) throw new Error(`Failed to read tickets: ${error.message}`)
  const rows = (data ?? []) as TicketRow[]
  if (rows.length === 0) return { tickets: [], events: new Map(), types: new Map() }

  const eventIds = [...new Set(rows.map((t) => t.event_id))]
  const typeIds = [...new Set(rows.map((t) => t.ticket_type_id))]
  const [eventRes, typeRes] = await Promise.all([
    supabase.from("events").select("id, name, location, start_time, end_time, status, collect_attendee_names").eq("tenant_id", tenantId).in("id", eventIds),
    supabase.from("event_ticket_types").select("id, name").eq("tenant_id", tenantId).in("id", typeIds),
  ])
  if (eventRes.error) throw new Error(`Failed to read ticket events: ${eventRes.error.message}`)
  if (typeRes.error) throw new Error(`Failed to read ticket tiers: ${typeRes.error.message}`)

  const now = Date.now()
  const events = new Map<string, EventRow>()
  const eventDays = await loadEventDays(supabase, tenantId, eventIds)
  for (const e of (eventRes.data ?? []) as Array<EventRow & { status: string }>) {
    // A cancelled or finished event's tickets are not "upcoming".
    if (e.status !== "cancelled" && isStillOn(e, now)) events.set(e.id, { ...e, days: eventDays.get(e.id) })
  }
  const types = new Map<string, string>(((typeRes.data ?? []) as Array<{ id: string; name: string }>).map((t) => [t.id, t.name]))

  const tickets = rows
    .filter((t) => events.has(t.event_id))
    .sort((a, b) => Date.parse(events.get(a.event_id)!.start_time) - Date.parse(events.get(b.event_id)!.start_time))
  return { tickets, events, types }
}

/** How many live tickets this customer has. Used by the profile screen. Throws on a database error. */
export async function countUpcomingTickets(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  phone: string,
): Promise<number> {
  const { tickets } = await readUpcomingTickets(supabase, tenantId, customerId, phone)
  return tickets.length
}

async function buildMyTicketsReply(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string | null,
  phone: string,
  timeZone: string,
): Promise<ActionResult> {
  const { tickets, events, types } = await readUpcomingTickets(supabase, tenantId, customerId, phone)
  const ticketDays = await ticketDaysFor(supabase, tenantId, tickets.map((t) => t.id))
  const delivery = await loadEventTicketDelivery(supabase, tenantId)
  // Upcoming VVIP tables of this customer (a table has a reference, not a QR; [] when none or VVIP is off).
  const tableLines = customerId ? await readMyTableLines(supabase, tenantId, customerId, timeZone) : []
  const tablesTitle = tableLines.length > 0 ? (await loadTableNames(supabase, tenantId)).plural : "Tables"

  if (tickets.length === 0) {
    return {
      reply:
        tableLines.length > 0
          ? ["🎟️ *My tickets*", "", "You don't have any upcoming tickets.", "", `🍾 *Your ${tablesTitle.toLowerCase()}*`, ...tableLines, "", "Show your QR code or reference at the venue."].join("\n")
          : ["🎟️ *My tickets*", "", "You don't have any upcoming tickets.", "", BUY_HELP].join("\n"),
      buttons: ["Events", "Main Menu"],
      nextState: null,
    }
  }

  const shown = tickets.slice(0, MAX_TICKETS_SHOWN)
  const blocks = shown.map((t, i) => {
    const event = events.get(t.event_id)!
    const lines = [
      `${i + 1}. ${types.get(t.ticket_type_id) ?? "Ticket"} — *${event.name}*`,
      `   📅 ${whenText({ ...event, days: ticketDays.get(t.id) ?? event.days }, timeZone)}`,
      `   Ticket #: ${t.ticket_number} • Valid`,
    ]
    if (t.seat_label) lines.push(`   🎭 ${t.seat_label}`)
    if (t.holder_name) lines.push(`   👤 ${t.holder_name}`)
    if (t.entries_allowed > 1) lines.push(`   Entries used: ${t.entries_used} of ${t.entries_allowed}`)
    return lines.join("\n")
  })
  const more = tickets.length > shown.length ? `\n\n…and ${tickets.length - shown.length} more.` : ""
  const needNames = tickets.some((t) => events.get(t.event_id)?.collect_attendee_names && !t.holder_name)

  // QR images for the first few tickets (best effort; the numbers above always work at the gate).
  // Skipped when the shop only sends the ticket image: that image is in the chat from when they bought.
  const media: { url: string; caption: string }[] = []
  for (const t of delivery.qr ? shown.slice(0, MAX_QR_IN_LIST) : []) {
    if (!t.qr_token) continue
    try {
      media.push({ url: await generateTicketQrCode(tenantId, t.id, t.qr_token), caption: `Ticket #${t.ticket_number}${t.seat_label ? ` · ${t.seat_label}` : ""}${t.holder_name ? ` · ${t.holder_name}` : ""}` })
    } catch (error) {
      console.error("[event-tickets] QR failed in My Tickets", { tenantId, error: error instanceof Error ? error.message : String(error) })
    }
  }

  return {
    reply: [
      "🎟️ *My tickets*",
      "",
      blocks.join("\n\n") + more,
      "",
      delivery.qr ? "Show the QR code (or the ticket number) at the gate." : "Show your ticket image (or the ticket number) at the gate.",
      ...(needNames ? ["", "📝 Reply *Ticket names* to add who is coming on each ticket."] : []),
      ...(tableLines.length > 0 ? ["", `🍾 *Your ${tablesTitle.toLowerCase()}*`, ...tableLines, "", "Show your QR code or reference at the venue."] : []),
    ].join("\n"),
    buttons: ["Events", "Main Menu"],
    nextState: null,
    ...(media.length > 0 ? { media } : {}),
  }
}

/**
 * A ticket cart sent from the tenant's website ("Hi, I'd like to buy tickets for X:" + "2 x VIP" lines; see lib/site/ticket-cart.ts).
 * Finds the event and ticket types by name and goes straight to payment, so the customer doesn't pick again what they already picked.
 * One order holds one ticket type, so with several types the first goes to payment now and the rest are listed for next time.
 * Returns null when anything doesn't line up (event gone, name not found, nothing left): the normal tap flow takes over, which is always correct.
 */
async function beginCartPurchase(
  supabase: SupabaseClient,
  tenantId: string,
  phone: string,
  customerId: string,
  cart: ParsedCart,
): Promise<ActionResult | null> {
  const events = await readOnSaleEvents(supabase, tenantId)
  const want = normName(cart.eventName)
  const event = events.find((e) => normName(e.name) === want) ?? events.find((e) => normName(e.name).includes(want) || want.includes(normName(e.name)))
  if (!event) return null

  const tiers = await readSellableTiers(supabase, tenantId, event.id)
  const rules = await loadEventSalesRules(supabase, tenantId)
  const remaining = await remainingForCustomer(supabase, tenantId, event.id, customerId, rules.maxPerCustomer)

  const found: { tier: TierRow; qty: number; seats?: { row: string; seat: string }[] }[] = []
  const unmatched: string[] = []
  for (const line of cart.lines) {
    const tier = tiers.find((t) => normName(t.name) === normName(line.name))
    if (tier) found.push({ tier, qty: line.qty, seats: line.seats })
    else unmatched.push(`${line.qty} × ${line.name}`)
  }
  if (found.length === 0) return null

  const first = found[0]
  const left = Math.max(first.tier.capacity - first.tier.sold, 0)
  const max = Math.min(rules.maxPerPurchase, left, remaining ?? Number.POSITIVE_INFINITY)
  if (max < 1) return null
  const qty = Math.min(first.qty, max)

  const notes: string[] = []
  if (qty < first.qty) notes.push(`Only ${qty} × *${first.tier.name}* can be bought in one go, so I've set it to ${qty}.`)
  const rest = [...found.slice(1).map((f) => `${f.qty} × ${f.tier.name}`), ...unmatched]
  if (rest.length > 0) {
    notes.push(
      `You asked for more than one ticket type. I'm doing *${qty} × ${first.tier.name}* first.`,
      `Still to buy: ${rest.join(", ")}. Reply *buy tickets* after this one to do the next.`,
    )
  }
  const note = notes.length > 0 ? notes.join("\n") : undefined

  // Seats picked on the website's seat map. They are only believed if they are all still free; otherwise the customer
  // goes through the normal seat step (best available or choose) with a heads-up. A section without a seat map ignores them.
  const rows = await loadSeatAvailability(supabase, tenantId, first.tier.id)
  if (rows.length > 0) {
    const wanted = first.seats ?? []
    if (wanted.length > 0 && wanted.length === qty) {
      const ids = wanted.map((w) => rows.find((r) => r.rowLabel.toLowerCase() === w.row.toLowerCase() && r.seatLabel === w.seat && r.available)?.id)
      if (ids.every((id): id is string => Boolean(id)) && new Set(ids).size === ids.length) {
        return await proceedToPayment(supabase, tenantId, phone, customerId, first.tier.id, qty, note, { ids, text: seatsText(rows, ids) })
      }
      const lost = "⚠️ Some of the seats you picked on the website were just taken, so here are the best ones left."
      return await withSeatMap(tenantId, rows, seatModeStep(rows, first.tier.id, qty, note ? `${lost}\n\n${note}` : lost))
    }
    return await withSeatMap(tenantId, rows, seatModeStep(rows, first.tier.id, qty, note))
  }
  return await proceedToPayment(supabase, tenantId, phone, customerId, first.tier.id, qty, note)
}

// ============================================================================
// ENTRY POINT
// ============================================================================

// ============================================================================
// BUYING
// ============================================================================

type StateData = Record<string, unknown>

const stay = (state: string, data: StateData, reply: string, buttons: string[] = []): ActionResult => ({
  reply,
  buttons,
  nextState: { state, data },
})
const finish = (reply: string, buttons: string[] = []): ActionResult => ({ reply, buttons, nextState: null })

function parseChoice(raw: string, max: number): number | null {
  const m = /^\s*(\d{1,2})[.)]?\s*$/.exec(raw)
  if (!m) return null
  const n = Number(m[1])
  return n >= 1 && n <= max ? n : null
}

async function readTier(supabase: SupabaseClient, tenantId: string, tierId: string): Promise<TierRow | null> {
  const { data, error } = await supabase
    .from("event_ticket_types")
    .select("id, event_id, name, price, capacity, sold, is_active, sales_starts_at, sales_ends_at")
    .eq("tenant_id", tenantId)
    .eq("id", tierId)
    .maybeSingle()
  if (error) throw new Error(`Failed to read ticket type: ${error.message}`)
  const row = data as (TierRow & { is_active: boolean }) | null
  return row && row.is_active && isOnSaleNow(row) ? ((await dayAware(supabase, tenantId, [row]))[0] ?? null) : null
}

/** The days each ticket holds (multi-day events only). */
async function ticketDaysFor(supabase: SupabaseClient, tenantId: string, ticketIds: string[]): Promise<Map<string, EventDay[]>> {
  const out = new Map<string, EventDay[]>()
  if (ticketIds.length === 0) return out
  const { data, error } = await supabase.from("event_ticket_days").select("ticket_id, event_days(id, starts_at, ends_at, label, capacity, sold)").eq("tenant_id", tenantId).in("ticket_id", ticketIds)
  if (error) throw new Error(`Failed to read ticket days: ${error.message}`)
  for (const r of (data ?? []) as unknown as Array<{ ticket_id: string; event_days: Record<string, unknown> }>) {
    out.set(r.ticket_id, [...(out.get(r.ticket_id) ?? []), mapDay(r.event_days)])
  }
  return out
}

async function dayAware(supabase: SupabaseClient, tenantId: string, tiers: TierRow[]): Promise<TierRow[]> {
  const { stopSalesMinutesBefore } = await loadEventSalesRules(supabase, tenantId)
  return applyDayRules(supabase, tenantId, tiers, stopSalesMinutesBefore)
}

async function readSellableTiers(supabase: SupabaseClient, tenantId: string, eventId: string): Promise<TierRow[]> {
  const { data, error } = await supabase
    .from("event_ticket_types")
    .select("id, event_id, name, price, capacity, sold, sales_starts_at, sales_ends_at")
    .eq("tenant_id", tenantId)
    .eq("event_id", eventId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
  if (error) throw new Error(`Failed to read ticket types: ${error.message}`)
  const open = await dayAware(supabase, tenantId, ((data ?? []) as TierRow[]).filter((t) => isOnSaleNow(t)))
  return open.filter((t) => t.capacity > t.sold)
}

/** The id of a tapped list row with this prefix, or null (typed text, or some other tap). */
function tappedId(message: IncomingMessage, prefix: string): string | null {
  const id = message.interactiveId
  return id && id.startsWith(prefix) ? id.slice(prefix.length) : null
}

/** "General · R150", with "Only 15 left" shown only when stock is low. The name is cut first so the price always shows. */
function tierRow(t: TierRow) {
  const price = formatPrice(Number(t.price) || 0)
  const left = Math.max(t.capacity - t.sold, 0)
  return {
    id: `${ID_TIER}${t.id}`,
    title: `${clip(t.name, 24 - 3 - price.length)} · ${price}`,
    ...(left <= 10 ? { description: `Only ${left} left` } : {}),
  }
}

const MY_TICKETS_ROW = { title: "More", rows: [{ id: ID_MY_TICKETS, title: "My tickets" }] }

/** Event header, then one list: tap a ticket. Replaces the old "Which ticket? Reply with the number" screen. */
function beginTierStep(event: EventRow, tiers: TierRow[], timeZone: string, packages: TablePackage[] = []): ActionResult {
  // Tables for this event: its own row in the list (one of the 10 rows WhatsApp allows, so one ticket row less).
  const tablesRow = tablesRowFor(event.id, packages)
  const shown = tiers.slice(0, MAX_TIER_ROWS - (tablesRow ? 1 : 0))
  const header = [
    `🎟️ *${event.name}*`,
    `📅 ${whenText(event, timeZone)}`,
    ...(event.location ? [`📍 ${event.location}`] : []),
  ].join("\n")
  return {
    // Empty main reply on purpose: send-action-result.ts skips it, so the header lives in the list body.
    ...stay(EVENT_STATE_CHOOSE_TIER, { eventId: event.id, tierIds: shown.map((t) => t.id) }, ""),
    followUp: [
      buildChoiceList(`${header}\n\nWhich ticket would you like?`, "Choose ticket", [
        { title: "Tickets", rows: shown.map(tierRow) },
        ...(tablesRow ? [{ title: (packages.find((p) => p.eventId === event.id)?.names.plural ?? "Tables").slice(0, 24), rows: [tablesRow] }] : []),
        MY_TICKETS_ROW,
      ]),
    ],
  }
}

/**
 * One event: its ticket list (with a tables row when it has tables). An event that has tables but no ticket
 * left goes straight to its tables.
 */
function eventStep(event: EventRow, tiers: TierRow[], packages: TablePackage[], timeZone: string): ActionResult {
  const mine = packages.filter((p) => p.eventId === event.id)
  if (tiers.length === 0 && mine.length > 0) return packageStep(mine, timeZone)
  return beginTierStep(event, tiers, timeZone, packages)
}

/** 1 / 2 / "3 or more" buttons (only as many as are actually left). Only the big number is ever typed. */
function quantityStep(tier: TierRow, max: number): ActionResult {
  const buttons = max <= 3 ? Array.from({ length: max }, (_, i) => String(i + 1)) : ["1", "2", QTY_MORE_BUTTON]
  return stay(EVENT_STATE_QUANTITY, { tierId: tier.id, max }, `How many *${tier.name}* tickets?`, buttons)
}

/**
 * Starts the tap-only purchase: the ticket list (one event) or the event list (several).
 * With onlyIfPayable it returns null when there is nothing to buy or this shop cannot take
 * payment here, so the caller can fall back to the read-only events text.
 */
async function beginPurchase(
  supabase: SupabaseClient,
  tenantId: string,
  timeZone: string,
  opts: { onlyIfPayable?: boolean } = {},
): Promise<ActionResult | null> {
  const events = (await readOnSaleEvents(supabase, tenantId)).slice(0, MAX_EVENTS_SHOWN)
  // VVIP tables on sale (empty when the shop has VVIP off). An event counts if it has tickets OR tables.
  const packages = await loadTablePackages(supabase, tenantId)
  const withTiers: Array<{ event: EventRow; tiers: TierRow[] }> = []
  for (const event of events) {
    const tiers = await readSellableTiers(supabase, tenantId, event.id)
    if (tiers.length > 0 || packages.some((p) => p.eventId === event.id)) withTiers.push({ event, tiers })
  }

  if (withTiers.length === 0) {
    if (opts.onlyIfPayable) return null
    return finish("🎟️ *Buy tickets*\n\nThere are no tickets available right now.", ["My Tickets", "Main Menu"])
  }
  if (opts.onlyIfPayable && !(await canBuyHere(supabase, tenantId, withTiers.flatMap((x) => x.tiers), packages.some((p) => p.price <= 0)))) return null

  if (withTiers.length === 1) return eventStep(withTiers[0].event, withTiers[0].tiers, packages, timeZone)

  return {
    ...stay(EVENT_STATE_CHOOSE_EVENT, { eventIds: withTiers.map((x) => x.event.id) }, ""),
    followUp: [
      buildChoiceList("🎟️ *Upcoming events*\n\nWhich event would you like?", "Choose event", [
        {
          title: "Events",
          rows: withTiers.map(({ event }) => ({
            id: `${ID_EVENT}${event.id}`,
            title: event.name,
            description: [event.days ? daysShort(event.days, timeZone) : formatWhen(event.start_time, timeZone), event.location].filter(Boolean).join(" · "),
          })),
        },
        MY_TICKETS_ROW,
      ]),
    ],
  }
}

/** Confirmation text for an issued order. Shared by the bot (Passport) and the webhook (card). */
export async function buildOrderConfirmation(
  supabase: SupabaseClient,
  tenantId: string,
  orderId: string,
  heading = "🎉 *Your tickets are confirmed!*",
): Promise<string> {
  const { data: order, error } = await supabase
    .from("event_orders")
    .select("id, event_id, ticket_type_id, quantity, total, payment_method")
    .eq("tenant_id", tenantId)
    .eq("id", orderId)
    .maybeSingle()
  if (error || !order) throw new Error("order not found for confirmation")

  const [eventRes, typeRes, ticketRes, timeZone, shopName, delivery] = await Promise.all([
    supabase.from("events").select("name, start_time, location, collect_attendee_names").eq("tenant_id", tenantId).eq("id", order.event_id).maybeSingle(),
    supabase.from("event_ticket_types").select("name").eq("tenant_id", tenantId).eq("id", order.ticket_type_id).maybeSingle(),
    supabase.from("event_tickets").select("id, ticket_number, seat_label, holder_name").eq("tenant_id", tenantId).eq("order_id", orderId).order("created_at", { ascending: true }),
    getTenantTimezone(supabase, tenantId).catch(() => DEFAULT_TZ),
    getTenantDisplayName(supabase, tenantId),
    loadEventTicketDelivery(supabase, tenantId),
  ])
  const event = eventRes.data as { name: string; start_time: string; location: string | null; collect_attendee_names?: boolean } | null
  const tier = (typeRes.data as { name: string } | null)?.name ?? "Ticket"
  const ticketRows = (ticketRes.data ?? []) as Array<{ ticket_number: string; seat_label: string | null; holder_name: string | null }>
  const numbers = ticketRows.map((t) => `${t.ticket_number}${t.seat_label ? ` · ${t.seat_label}` : ""}${t.holder_name ? ` · ${t.holder_name}` : ""}`)

  const paid =
    Number(order.total) <= 0
      ? "Free"
      : order.payment_method === "wallet"
        ? `${formatPrice(Number(order.total))} · paid from your Passport`
        : order.payment_method === "card"
          ? `${formatPrice(Number(order.total))} · paid by card`
          : formatPrice(Number(order.total))

  const lines = [heading, ""]
  if (event) {
    const days = await ticketDaysFor(supabase, tenantId, ((ticketRes.data ?? []) as Array<{ id: string }>).map((t) => t.id))
    lines.push(`*${event.name}*`, `📅 ${whenText({ ...event, days: days.values().next().value }, timeZone)}`)
    if (event.location) lines.push(`📍 ${event.location}`)
    lines.push("")
  }
  lines.push(`${order.quantity} × ${tier}`, paid, "", "*Your ticket numbers*", ...numbers.map((n, i) => `${i + 1}. ${n}`), "")
  if (event?.collect_attendee_names && ticketRows.some((t) => !t.holder_name)) {
    lines.push("📝 *Who is coming?* Reply *Ticket names* to add the name of the person using each ticket.", "")
  }
  // Wording follows what this shop sends (Event settings > Ticket): QR only, image only, or both.
  lines.push(delivery.qr ? "Show the QR code (or a ticket number) at the gate." : "Show your ticket image (or a ticket number) at the gate.")
  // The branded ticket image takes about 30 seconds, so tell the customer it is coming (see ticket-image.ts).
  // Skipped when the shop has switched ticket images off.
  if (delivery.image) {
    lines.push(
      "",
      `⏳ *${shopName}* is generating your ticket image. It will arrive here in about 30 seconds, so no need to worry.${delivery.qr ? " Your QR code already works." : " Your ticket number already works at the gate."}`,
    )
  }
  return lines.join("\n")
}

/** Confirmation text, then one QR image per ticket (sent after the text, see ActionResult.media). */
async function confirmedOrderReply(supabase: SupabaseClient, tenantId: string, orderId: string, phone: string): Promise<ActionResult> {
  const text = await buildOrderConfirmation(supabase, tenantId, orderId)
  // Plain QR codes only when the shop sends them; image-only shops get just the ticket image below.
  const delivery = await loadEventTicketDelivery(supabase, tenantId)
  const media = delivery.qr ? await getOrderTicketQrs(supabase, tenantId, orderId) : []
  // Runs after the reply (text + QR codes) has gone out, then sends the ticket images.
  scheduleOrderTicketImages(tenantId, orderId, phone)
  return { ...finish(text, ["My Tickets", "Main Menu"]), ...(media.length > 0 ? { media } : {}) }
}

/** One message: order summary + Yoco link. Used when card is the only way to pay, and after "Pay Now". */
async function cardCheckoutReply(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  quote: Parameters<typeof startEventCardCheckout>[0]["quote"],
  note?: string,
  seat?: SeatChoice,
): Promise<ActionResult> {
  if (seat?.holdKey) await releaseSeats(supabase, tenantId, seat.holdKey)
  const card = await startEventCardCheckout({ supabase, tenantId, customerId, quote, seatIds: seat?.ids })
  if (!card.ok) return finish(card.message, ["Events", "Main Menu"])
  const testNote = card.mode === "test" ? "\n\n_Test mode: no real money is charged._" : ""
  return finish(
    [
      ...(note ? [note, ""] : []),
      "🧾 *Order summary*",
      `${quote.quantity} × ${quote.ticketTypeName} — ${quote.eventName}`,
      ...(seat ? [`🎭 ${seat.text}`] : []),
      `*Total: ${formatPrice(quote.total)}*`,
      "",
      "💳 Tap the link to pay securely:",
      card.url,
      "",
      "Your tickets will be sent to you here as soon as the payment goes through.",
    ].join("\n") + testNote,
  )
}

/** Quote -> free ticket, or the "how would you like to pay" screen. */
async function proceedToPayment(
  supabase: SupabaseClient,
  tenantId: string,
  phone: string,
  customerId: string,
  tierId: string,
  quantity: number,
  note?: string,
  seat?: SeatChoice,
): Promise<ActionResult> {
  const q = await quoteEventPurchase(supabase, tenantId, customerId, tierId, quantity)
  if (!q.ok) return finish(q.message, ["Events", "Main Menu"])
  const quote = q.quote

  // Free tier: no payment step. The database issues it directly.
  if (quote.total <= 0) {
    if (seat?.holdKey) await releaseSeats(supabase, tenantId, seat.holdKey)
    const res = await buyWithPassport({ supabase, tenantId, customerId, ticketTypeId: tierId, quantity, idempotencyKey: randomUUID(), seatIds: seat?.ids })
    if (!res.ok) return finish(res.message, ["Events", "Main Menu"])
    return await confirmedOrderReply(supabase, tenantId, res.orderId, phone)
  }

  const options = await getEventPaymentOptions(supabase, tenantId, customerId, quote.total)

  // Card is the only way to pay: no menu, send summary + link straight away.
  if (options.card && !options.passport.ok) {
    return await cardCheckoutReply(supabase, tenantId, customerId, quote, note, seat)
  }

  const choices: string[] = []
  const lines = [
    ...(note ? [note, ""] : []),
    "🧾 *Order summary*",
    `${quote.quantity} × ${quote.ticketTypeName} — ${quote.eventName}`,
    ...(seat ? [`🎭 ${seat.text}`] : []),
    `*Total: ${formatPrice(quote.total)}*`,
    "",
  ]

  if (options.passport.ok) {
    choices.push("Passport")
    lines.push(`💰 *Passport* (balance ${formatPassportMoney(options.passport.balance, options.passport.currency)})`)
  } else if (options.passport.reason === "low_balance") {
    lines.push(`Your Passport balance (${formatPassportMoney(options.passport.balance, options.passport.currency)}) is too low for this order.`)
  }
  if (options.card) {
    choices.push(PAY_NOW_BUTTON)
    lines.push("💳 *Online Payment* (Secure Payment page)")
  }

  if (choices.length === 0) {
    return finish(
      [...lines, "", "Online payment isn't available for this order right now.", BUY_HELP].join("\n"),
      ["Events", "Main Menu"],
    )
  }

  const buttons = [...choices, "Cancel"]
  lines.push("", "How would you like to pay?")
  return stay(
    EVENT_STATE_CHOOSE_PAYMENT,
    { tierId, quantity, total: quote.total, nonce: randomUUID(), buttons, ...(seat ? { seatIds: seat.ids, seatText: seat.text, holdKey: seat.holdKey } : {}) },
    lines.join("\n"),
    buttons,
  )
}

// ============================================================================
// RESERVED SEATING (only for events the shop set up with a seat map)
// ============================================================================


/** The "best available or choose" screen. */
function seatModeStep(rows: SeatRow[], tierId: string, quantity: number, note?: string): ActionResult {
  const best = bestSeats(rows, quantity)
  if (!best) return finish(`Sorry, only ${rows.filter((r) => r.available).length} seat(s) are left in this section.`, ["Events", "Main Menu"])
  const text = seatsText(rows, best)
  const buttons = [BEST_SEATS_BUTTON, CHOOSE_SEATS_BUTTON, "Cancel"]
  return stay(
    EVENT_STATE_SEAT_MODE,
    { tierId, quantity, seatIds: best, seatText: text },
    [...(note ? [note, ""] : []), "🎭 *Your seats*", "", `Best available for ${quantity}: *${text}*`, "", "Keep these, or choose your own?"].join("\n"),
    buttons,
  )
}

/** Adds the seat map picture and, on the first seat screen, the tap-to-pick link. */
async function withSeatMap(tenantId: string, rows: SeatRow[], step: ActionResult, keepKey?: unknown): Promise<ActionResult> {
  const data = step.nextState?.data as StateData | undefined
  if (!step.nextState || !data) return step
  const holdKey = typeof keepKey === "string" ? keepKey : randomUUID()
  const url = step.nextState.state === EVENT_STATE_SEAT_MODE ? seatLinkUrl({ tenantId, tierId: String(data.tierId), quantity: Number(data.quantity), holdKey }) : null
  const media = await seatMapMedia(tenantId, rows, (data.seatIds as string[] | undefined) ?? [], String(data.tierId))
  return {
    ...step,
    reply: url ? `${step.reply}\n\n👆 Or tap to pick on the map:\n${url}` : step.reply,
    nextState: { ...step.nextState, data: { ...data, holdKey } },
    ...(media.length > 0 ? { media } : {}),
  }
}

/** Rows that still have `quantity` free seats (a party sits in one row when it chooses). */
function rowsWithRoom(rows: SeatRow[], quantity: number): Array<{ rowNo: number; label: string; free: number }> {
  const byRow = new Map<number, { rowNo: number; label: string; free: number }>()
  for (const r of rows) {
    const entry = byRow.get(r.rowNo) ?? { rowNo: r.rowNo, label: r.rowLabel, free: 0 }
    if (r.available) entry.free++
    byRow.set(r.rowNo, entry)
  }
  return [...byRow.values()].filter((r) => r.free >= quantity).sort((a, b) => a.rowNo - b.rowNo)
}

function seatRowStep(rows: SeatRow[], tierId: string, quantity: number, note?: string): ActionResult {
  const candidates = rowsWithRoom(rows, quantity)
  if (candidates.length === 0) {
    return stay(
      EVENT_STATE_SEAT_MODE,
      { tierId, quantity, seatIds: bestSeats(rows, quantity) ?? [], seatText: "" },
      `No single row has ${quantity} free seats together. Tap *${BEST_SEATS_BUTTON}* and I'll seat you as close together as I can.`,
      [BEST_SEATS_BUTTON, "Cancel"],
    )
  }
  const shown = candidates.slice(0, 9)
  const more = candidates.length > shown.length ? `\nMore rows are free: ${candidates.slice(9).map((r) => r.label).join(", ")}. Type a row to pick one of those.` : ""
  return {
    ...stay(EVENT_STATE_SEAT_ROW, { tierId, quantity }, ""),
    followUp: [
      buildChoiceList(`${note ? `${note}\n\n` : ""}🎭 *Choose a ${(rows[0]?.noun ?? "Row").toLowerCase()}*\n${rows[0]?.noun ?? "Row"}s with ${quantity} or more free seats.${more}`, `Choose ${(rows[0]?.noun ?? "Row").toLowerCase()}`, [
        { title: `${rows[0]?.noun ?? "Row"}s`, rows: shown.map((r) => ({ id: `${ID_SEAT_ROW}${r.rowNo}`, title: `${rows[0]?.noun ?? "Row"} ${r.label}`, description: `${r.free} free` })) },
      ]),
    ],
  }
}

/** Quantity chosen: sections with a seat map get the seat step first, everything else goes straight to payment. */
async function seatStepOrPay(supabase: SupabaseClient, tenantId: string, phone: string, customerId: string, tierId: string, quantity: number, note?: string): Promise<ActionResult> {
  const rows = await loadSeatAvailability(supabase, tenantId, tierId)
  if (rows.length === 0) return await proceedToPayment(supabase, tenantId, phone, customerId, tierId, quantity, note)
  return await withSeatMap(tenantId, rows, seatModeStep(rows, tierId, quantity, note))
}

// ============================================================================
// ATTENDEE NAMES (only for events that ask for them)
// ============================================================================

interface NameItem {
  id: string
  label: string
}

function nameStepReply(items: NameItem[], i: number, saved: number, myName: string | null, note?: string): ActionResult {
  const item = items[i]
  const buttons = [...(myName ? ["Me"] : []), "Skip"]
  return stay(
    EVENT_STATE_NAMES,
    { items, i, saved, myName },
    [
      ...(note ? [note, ""] : []),
      `🎟️ *Ticket ${i + 1} of ${items.length}*`,
      item.label,
      "",
      `Who will use this ticket? Reply with their full name${myName ? `, *me* to use yours (${myName})` : ""}, or *skip*.`,
    ].join("\n"),
    buttons,
  )
}

/** "Ticket names": walks through the customer's upcoming tickets that still have no name. */
async function beginTicketNames(
  supabase: SupabaseClient,
  tenantId: string,
  customer: { id: string; name: string | null },
  phone: string,
  timeZone: string,
): Promise<ActionResult> {
  void timeZone
  const { tickets, events, types } = await readUpcomingTickets(supabase, tenantId, customer.id, phone)
  const asking = tickets.filter((t) => events.get(t.event_id)?.collect_attendee_names)
  const todo = asking.filter((t) => !t.holder_name)
  if (todo.length === 0) {
    return finish(asking.length > 0 ? "All your tickets already have names. ✅" : "None of your upcoming events ask for names on the tickets.", ["My Tickets", "Main Menu"])
  }
  const items: NameItem[] = todo.slice(0, 20).map((t) => ({
    id: t.id,
    label: `${types.get(t.ticket_type_id) ?? "Ticket"} · *${events.get(t.event_id)!.name}*${t.seat_label ? ` · ${t.seat_label}` : ""} (${t.ticket_number})`,
  }))
  return nameStepReply(items, 0, 0, customer.name?.trim() || null)
}

async function nameTicketStep(
  supabase: SupabaseClient,
  tenantId: string,
  customer: { id: string; name: string | null },
  state: ConversationState,
  typed: string,
): Promise<ActionResult> {
  const data = (state.data ?? {}) as { items?: NameItem[]; i?: number; saved?: number; myName?: string | null }
  const items = data.items ?? []
  const i = Number(data.i) || 0
  let saved = Number(data.saved) || 0
  const myName = data.myName ?? null
  if (!items[i]) return finish("All done. ✅", ["My Tickets", "Main Menu"])

  const answer = typed.trim()
  const lower = answer.toLowerCase()
  if (lower !== "skip") {
    const name = lower === "me" ? myName : answer
    if (!name) return nameStepReply(items, i, saved, myName, "I don't have your name yet, so please type the name for this ticket.")
    const { error } = await supabase.rpc("event_set_ticket_holder_whatsapp", { p_tenant_id: tenantId, p_customer_id: customer.id, p_ticket_id: items[i].id, p_name: name })
    if (error) {
      const tooShortOrLong = /2 to 80/.test(error.message)
      if (!tooShortOrLong) console.error("[event-tickets] set holder failed", { tenantId, error: error.message })
      return nameStepReply(items, i, saved, myName, tooShortOrLong ? "A name needs 2 to 80 characters. Please try again." : "I couldn't save that name. Please try again, or reply *skip*.")
    }
    saved++
  }
  if (i + 1 >= items.length) {
    return finish(`✅ Done. ${saved} name${saved === 1 ? "" : "s"} saved. Reply *My Tickets* to see them.`, ["My Tickets", "Main Menu"])
  }
  return nameStepReply(items, i + 1, saved, myName)
}

// ============================================================================
// STATE CONTINUATION
// ============================================================================

/** Owns "events_*" states. null = not mine. */
async function handleState(tenantId: string, state: ConversationState, message: IncomingMessage): Promise<ActionResult | null> {
  if (!state.state.startsWith("events_")) return null

  if (!(await isModuleEnabled(tenantId, "events"))) return finish("Sorry, that service isn't available right now.")

  const typed = (message.text ?? message.contentSummary ?? "").trim()
  if (CANCEL_PATTERN.test(typed)) return finish("No problem, nothing was charged. Send *menu* whenever you need me.")

  const supabase = getSupabaseServerClient()
  if (!supabase) return finish(UNAVAILABLE_REPLY)
  const data = (state.data ?? {}) as StateData

  try {
    const customer = await getCustomer(tenantId, message.from)
    if (!customer) return finish(UNAVAILABLE_REPLY)
    const timeZone = await getTenantTimezone(supabase, tenantId).catch(() => DEFAULT_TZ)

    // "My tickets" row at the bottom of either list.
    if (message.interactiveId === ID_MY_TICKETS) {
      return await buildMyTicketsReply(supabase, tenantId, customer.id, message.from, timeZone)
    }

    // Table purchase steps (events_tbl_*) live in vvip-tables.ts.
    if (state.state.startsWith("events_tbl_")) {
      return await handleTableState({ supabase, tenantId, customerId: customer.id, state, message, typed, timeZone })
    }
    // "done" after confirming on the tap-to-pick page: carry on with the seats held there.
    const seatStates: string[] = [EVENT_STATE_SEAT_MODE, EVENT_STATE_SEAT_ROW, EVENT_STATE_SEAT_PICK]
    // Picking "best" in chat instead: drop any seats held from the page so they count as free again.
    const heldKey = (state.data as StateData | undefined)?.holdKey
    if (state.state === EVENT_STATE_SEAT_MODE && heldKey && typed.toLowerCase().includes("best")) await releaseSeats(supabase, tenantId, String(heldKey))
    if (seatStates.includes(state.state) && typed.trim().toLowerCase() === "done") {
      const d = state.data as StateData
      const tierId = String(d.tierId)
      const quantity = Number(d.quantity)
      const ids = d.holdKey ? await heldSeatIds(supabase, tenantId, String(d.holdKey)) : []
      if (ids.length !== quantity) return stay(state.state, d, "I don't see confirmed seats yet. Open the map link, tap *Confirm seats*, then send *done*.", ["Cancel"])
      const rows = await loadSeatAvailability(supabase, tenantId, tierId)
      return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity, undefined, { ids, text: seatsText(rows, ids), holdKey: String(d.holdKey) })
    }

    switch (state.state) {
      case EVENT_STATE_CHOOSE_EVENT: {
        const ids = (data.eventIds as string[] | undefined) ?? []
        // A list tap carries the event id; a typed number still works for old chats.
        const n = parseChoice(typed, ids.length)
        const eventId = tappedId(message, ID_EVENT) ?? (n !== null ? ids[n - 1] : null)
        if (!eventId) return stay(state.state, data, "Please pick an event from the list above (tap *Choose event*), or reply *cancel*.")
        const events = await readOnSaleEvents(supabase, tenantId)
        const event = events.find((e) => e.id === eventId)
        if (!event) return finish("Sorry, that event is no longer available.", ["Events", "Main Menu"])
        const tiers = await readSellableTiers(supabase, tenantId, event.id)
        const packages = await loadTablePackages(supabase, tenantId)
        if (tiers.length === 0 && !packages.some((p) => p.eventId === event.id)) return finish("Sorry, that event just sold out.", ["Events", "Main Menu"])
        return eventStep(event, tiers, packages, timeZone)
      }

      case EVENT_STATE_CHOOSE_TIER: {
        // The "🍾 VVIP tables" row of this event's list.
        const tablesEventId = tappedId(message, ID_TABLES)
        if (tablesEventId) {
          const mine = (await loadTablePackages(supabase, tenantId)).filter((p) => p.eventId === tablesEventId)
          if (mine.length === 0) return finish("Sorry, there are no tables left for that event.", ["Events", "Main Menu"])
          return packageStep(mine, timeZone)
        }
        const ids = (data.tierIds as string[] | undefined) ?? []
        const n = parseChoice(typed, ids.length)
        const tierId = tappedId(message, ID_TIER) ?? (n !== null ? ids[n - 1] : null)
        if (!tierId) return stay(state.state, data, "Please pick a ticket from the list above (tap *Choose ticket*), or reply *cancel*.")
        const tier = await readTier(supabase, tenantId, tierId)
        const left = tier ? Math.max(tier.capacity - tier.sold, 0) : 0
        if (!tier || left === 0) return finish("Sorry, that ticket just sold out.", ["Events", "Main Menu"])
        const rules = await loadEventSalesRules(supabase, tenantId)
        const remaining = await remainingForCustomer(supabase, tenantId, tier.event_id, customer.id, rules.maxPerCustomer)
        if (remaining !== null && remaining <= 0) {
          return finish(`Sorry, there's a limit of ${rules.maxPerCustomer} ticket${rules.maxPerCustomer === 1 ? "" : "s"} per person for this event, and you already have ${rules.maxPerCustomer === 1 ? "it" : "them"}.`, ["My Tickets", "Events", "Main Menu"])
        }
        const max = Math.min(rules.maxPerPurchase, left, remaining ?? Number.POSITIVE_INFINITY)
        // Only one left: nothing to ask, go straight to payment.
        if (max === 1) return await proceedToPayment(supabase, tenantId, message.from, customer.id, tier.id, 1)
        return quantityStep(tier, max)
      }

      case EVENT_STATE_QUANTITY: {
        const tierId = data.tierId as string | undefined
        const max = Number(data.max) || MAX_PER_PURCHASE
        if (!tierId) return finish(UNAVAILABLE_REPLY)
        // "3 or more" button: this is the only time the customer types a number.
        if (typed.toLowerCase() === QTY_MORE_BUTTON.toLowerCase()) {
          return stay(state.state, data, `Type how many you need (3 to ${max}).`)
        }
        const quantity = parseChoice(typed, max)
        if (quantity === null) return stay(state.state, data, `Please type a number from 1 to ${max}, or *cancel*.`)
        return await seatStepOrPay(supabase, tenantId, message.from, customer.id, tierId, quantity)
      }

      case EVENT_STATE_CHOOSE_PAYMENT: {
        const tierId = data.tierId as string
        const quantity = Number(data.quantity)
        const shownTotal = Number(data.total)
        const nonce = data.nonce as string
        const buttons = (data.buttons as string[] | undefined) ?? ["Cancel"]
        const seat: SeatChoice | undefined = Array.isArray(data.seatIds) && data.seatIds.length > 0 ? { ids: data.seatIds as string[], text: String(data.seatText ?? ""), holdKey: data.holdKey as string | undefined } : undefined
        const choice = typed.toLowerCase()
        const wantsPassport = choice.includes("passport")
        const wantsCard = choice.includes("pay now") || choice.includes("card") || choice.includes("online")
        if (!wantsPassport && !wantsCard) {
          return stay(state.state, data, `Please tap *Passport* or *${PAY_NOW_BUTTON}* (or reply *cancel*).`, buttons)
        }

        // Re-ask the database right before taking money: price and availability may have moved.
        const q = await quoteEventPurchase(supabase, tenantId, customer.id, tierId, quantity)
        if (!q.ok) return finish(q.message, ["Events", "Main Menu"])
        if (Math.abs(q.quote.total - shownTotal) > 0.001) {
          return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity, "⚠️ The price changed, so here is your updated order.", seat)
        }

        if (wantsPassport) {
          if (!buttons.includes("Passport")) return stay(state.state, data, "Passport isn't available for this order. Please choose another option.", buttons)
          if (seat?.holdKey) await releaseSeats(supabase, tenantId, seat.holdKey)
          const res = await buyWithPassport({ supabase, tenantId, customerId: customer.id, ticketTypeId: tierId, quantity, idempotencyKey: nonce, seatIds: seat?.ids })
          if (!res.ok) return finish(res.message, ["Events", "Main Menu"])
          return await confirmedOrderReply(supabase, tenantId, res.orderId, message.from)
        }

        if (!buttons.includes(PAY_NOW_BUTTON) && !buttons.includes("Card")) return stay(state.state, data, "Online payment isn't available for this order. Please choose another option.", buttons)
        return await cardCheckoutReply(supabase, tenantId, customer.id, q.quote, undefined, seat)
      }

      case EVENT_STATE_SEAT_MODE: {
        const tierId = data.tierId as string
        const quantity = Number(data.quantity)
        const choice = typed.toLowerCase()
        const rows = await loadSeatAvailability(supabase, tenantId, tierId)
        if (rows.length === 0) return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity)

        if (choice.includes("choose")) {
          await releaseSeats(supabase, tenantId, String(data.holdKey))
          const fresh = await loadSeatAvailability(supabase, tenantId, tierId)
          return await withSeatMap(tenantId, fresh, seatRowStep(fresh, tierId, quantity), data.holdKey)
        }
        if (!choice.includes("best")) return stay(state.state, data, `Please tap *${BEST_SEATS_BUTTON}* or *${CHOOSE_SEATS_BUTTON}* (or reply *cancel*).`, [BEST_SEATS_BUTTON, CHOOSE_SEATS_BUTTON, "Cancel"])

        // The seats shown a moment ago may have gone: confirm they are still free, else offer the new best.
        const ids = (data.seatIds as string[] | undefined) ?? []
        const free = new Set(rows.filter((r) => r.available).map((r) => r.id))
        if (ids.length === quantity && ids.every((id) => free.has(id))) {
          return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity, undefined, { ids, text: String(data.seatText ?? seatsText(rows, ids)) })
        }
        return await withSeatMap(tenantId, rows, seatModeStep(rows, tierId, quantity, "⚠️ Those seats were just taken, so here are the best ones left."))
      }

      case EVENT_STATE_SEAT_ROW: {
        const tierId = data.tierId as string
        const quantity = Number(data.quantity)
        const rows = await loadSeatAvailability(supabase, tenantId, tierId)
        if (rows.length === 0) return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity)
        const tapped = tappedId(message, ID_SEAT_ROW)
        const candidates = rowsWithRoom(rows, quantity)
        const row = tapped ? candidates.find((r) => String(r.rowNo) === tapped) : candidates.find((r) => r.label.toLowerCase() === typed.toLowerCase())
        if (!row) return seatRowStep(rows, tierId, quantity, "I couldn't find that row. Tap a row from the list or type its letter or number.")
        const nums = rows.filter((r) => r.rowNo === row.rowNo && r.available).map((r) => r.seatNo)
        return stay(
          EVENT_STATE_SEAT_PICK,
          { holdKey: data.holdKey, tierId, quantity, rowNo: row.rowNo },
          `🎭 *${rows[0]?.noun ?? "Row"} ${row.label}*\nFree seats: ${freeNumbersText(nums)}\n\nWhich ${quantity === 1 ? "seat" : `${quantity} seats`}? Reply with the seat number${quantity === 1 ? "" : "s"}, e.g. *${nums.slice(0, quantity).join(" ")}*.`,
        )
      }

      case EVENT_STATE_SEAT_PICK: {
        const tierId = data.tierId as string
        const quantity = Number(data.quantity)
        const rowNo = Number(data.rowNo)
        const rows = await loadSeatAvailability(supabase, tenantId, tierId)
        if (rows.length === 0) return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity)
        const inRow = rows.filter((r) => r.rowNo === rowNo)
        const freeNums = inRow.filter((r) => r.available).map((r) => r.seatNo)
        const wanted = [...new Set(parseSeatNumbers(typed))]
        const ok = wanted.length === quantity && wanted.every((n) => freeNums.includes(n))
        if (!ok) {
          return stay(
            state.state,
            data,
            `Please reply with ${quantity === 1 ? "one free seat number" : `${quantity} different free seat numbers`} from row ${inRow[0]?.rowLabel ?? ""}: ${freeNumbersText(freeNums) || "none left"}. Or reply *cancel*.`,
          )
        }
        const ids = wanted.map((n) => inRow.find((r) => r.seatNo === n)!.id)
        return await proceedToPayment(supabase, tenantId, message.from, customer.id, tierId, quantity, undefined, { ids, text: seatsText(rows, ids) })
      }

      case EVENT_STATE_NAMES:
        return await nameTicketStep(supabase, tenantId, customer, state, typed)

      default:
        return null
    }
  } catch (error) {
    console.error("[event-tickets] purchase step failed", {
      tenantId,
      state: state.state,
      error: error instanceof Error ? error.message : String(error),
    })
    return finish(UNAVAILABLE_REPLY)
  }
}

// ============================================================================
// ENTRY POINT
// ============================================================================

async function handle(tenantId: string, _intent: RoutedIntent, message: IncomingMessage): Promise<ActionResult> {
  // Second lock behind the router's gate. Fails closed (isModuleEnabled returns false on error).
  if (!(await isModuleEnabled(tenantId, "events"))) {
    return finish("Sorry, that service isn't available right now.")
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) return finish(UNAVAILABLE_REPLY)

  const typed = (message.contentSummary ?? message.text ?? "").trim().toLowerCase()

  try {
    const timeZone = await getTenantTimezone(supabase, tenantId).catch(() => DEFAULT_TZ)

    if (MY_TICKETS_PATTERN.test(typed)) {
      const customer = await getCustomer(tenantId, message.from)
      return await buildMyTicketsReply(supabase, tenantId, customer?.id ?? null, message.from, timeZone)
    }

    const customer = await getCustomer(tenantId, message.from)

    // A ticket cart from the tenant's website. Before the table check below: a ticket type called "VIP" is a ticket, not a table.
    if (customer) {
      const cart = parseTicketMessage(message.text ?? message.contentSummary ?? "")
      if (cart) {
        const purchase = await beginCartPurchase(supabase, tenantId, message.from, customer.id, cart)
        if (purchase) return purchase
      }
    }

    // "ticket names": add who is coming on each ticket (only events that ask for names).
    if (customer && NAMES_PATTERN.test(typed)) return await beginTicketNames(supabase, tenantId, customer, message.from, timeZone)

    // "pay balance" / "guest passes": a table booked with a deposit, and passes for the host's guests (vvip-tables.ts).
    if (customer && BALANCE_PATTERN.test(typed)) return await beginBalancePayment(supabase, tenantId, customer.id, timeZone)
    if (customer && GUEST_PASS_PATTERN.test(typed)) return await beginGuestPasses(supabase, tenantId, customer.id, timeZone)

    // "tables" / "book a table" / "vip tables": straight to the tables (module and stock are checked inside).
    if (TABLE_PATTERN.test(typed) && customer) {
      return await beginTables(supabase, tenantId, timeZone)
    }

    if (BUY_PATTERN.test(typed) && customer) {
      const purchase = await beginPurchase(supabase, tenantId, timeZone)
      if (purchase) return purchase
    }

    // "Events" itself now goes straight to the tap list (the old read-only events text repeated
    // what the ticket list shows). Shops that can't take payment here keep the read-only view.
    if (customer) {
      const purchase = await beginPurchase(supabase, tenantId, timeZone, { onlyIfPayable: true })
      if (purchase) return purchase
    }

    return await buildEventsReply(supabase, tenantId, timeZone)
  } catch (error) {
    console.error("[event-tickets] failed to load", {
      tenantId,
      error: error instanceof Error ? error.message : String(error),
    })
    return finish(UNAVAILABLE_REPLY)
  }
}

export const eventTicketsService = {
  handle,
  handleState,
}
