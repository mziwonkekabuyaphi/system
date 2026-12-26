// lib/services/vvip-tables.ts
/**
 * VVIP tables — WhatsApp side. A shop's tables (Admin > VVIP: packages with their own price, bar-tab credit and
 * tables, each linked to an event) can now be bought by customers in the chat.
 * ----------------------------------------------------------------------------
 * Gates: the Events module (the bot's events flow) AND the VVIP module. Both are re-checked by the database.
 *
 * WHERE IT SHOWS UP (event-tickets.ts calls into this file; nothing here imports event-tickets.ts)
 *   - Tap Events -> choose an event -> the list has a "🍾 VVIP tables" row next to the ticket rows.
 *     An event that only has tables (no ticket types) goes straight to its tables.
 *   - Typing "tables" / "book a table" / "vip tables" starts here directly (see EVENT_PHRASES in intent-router.ts).
 *
 * STATES (all start with "events_" so event-tickets.ts / action-router.ts already route them):
 *   events_tbl_event -> events_tbl_package -> [events_tbl_table] -> events_tbl_payment
 *   Tap-only, like tickets: event, package and table are WhatsApp lists (ids evt_tblevent: / evt_pkg: / evt_tbl:),
 *   payment is the Passport button or the Pay Now link.
 *   events_tbl_table only appears when the tenant switched on "Customers choose their table" (Settings > Event
 *   settings > VVIP tables) and the package has two or more free tables. Otherwise the customer is given the next free table.
 *
 * MONEY: Passport (or a free package) is one database call. Card: we only start the checkout; the signed webhook
 *   books the table after the payment is verified (settle.ts -> vvip_fulfil_card_booking_whatsapp), and refunds it
 *   if the last table went while the customer was paying.
 * The booking reference is what the team looks up. A card customer's picked table is kept with the payment: if someone
 * else took it while they were paying, they get the next free table and the confirmation says so.
 */

import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"

import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ActionResult } from "@/lib/types/action"
import type { ConversationState } from "@/lib/services/state"
import { formatPassportMoney } from "@/lib/services/passport"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { loadTableNames, loadVvipPassSettings, loadVvipTableSettings, tableNamesOf, type TableNames } from "@/lib/services/event-settings"
import { getTenantDisplayName, scheduleTablePassImage } from "@/lib/whatsapp/ticket-image"
import { generateTicketQrCode, getTableBookingQr } from "@/lib/whatsapp/qr-generator"
import { loadVvipExtras } from "@/lib/services/vvip-extras"
import { buildChoiceList, clip } from "@/lib/whatsapp/utils/choice-list"
import { getEventPaymentOptions } from "@/lib/payments/event-checkout"
import {
  buyTableWithPassport,
  loadDepositPlan,
  loadFreeTables,
  loadOwedTables,
  loadTablePackages,
  payBalanceWithPassport,
  quoteTablePurchase,
  startBalanceCardCheckout,
  startTableCardCheckout,
  type DepositPlan,
  type FreeTable,
  type OwedTable,
  type TablePackage,
  type TableQuote,
} from "@/lib/payments/vvip-checkout"

// ============================================================================
// CONSTANTS
// ============================================================================

export const TABLE_STATE_EVENT = "events_tbl_event"
export const TABLE_STATE_PACKAGE = "events_tbl_package"
export const TABLE_STATE_TABLE = "events_tbl_table"
export const TABLE_STATE_PAYMENT = "events_tbl_payment"
export const TABLE_STATE_BALANCE_PICK = "events_tbl_balpick"
export const TABLE_STATE_BALANCE_PAY = "events_tbl_balpay"
export const TABLE_STATE_GUESTS_PICK = "events_tbl_guestpick"

/** The "🍾 VVIP tables" row in an event's ticket list. */
export const ID_TABLES = "evt_tables:"
const ID_TABLE_EVENT = "evt_tblevent:"
const ID_PACKAGE = "evt_pkg:"
const ID_TABLE = "evt_tbl:"
const ID_ANY_TABLE = "evt_tblany"
const ID_MORE_TABLES = "evt_tblmore"
const ID_BALANCE_BOOKING = "evt_balbk:"
const ID_GUEST_BOOKING = "evt_guestbk:"
/** Guest passes sent in one go; a bigger table is told to ask again for the rest. */
const MAX_PASSES_SENT = 10
/** Tables per page: 8 tables + "Any free table" + "More tables" = the 10 rows WhatsApp allows. */
const TABLES_PER_PAGE = 8

const PAY_NOW_BUTTON = "Pay Now"
const MAX_ROWS = 10
const DEFAULT_TZ = "Africa/Johannesburg"
const UNAVAILABLE_REPLY = "Sorry, I couldn't load that right now. Please try again in a moment."
const BUY_HELP = "To book a table, ask a team member at the shop."

type StateData = Record<string, unknown>

const stay = (state: string, data: StateData, reply: string, buttons: string[] = []): ActionResult => ({
  reply,
  buttons,
  nextState: { state, data },
})
const finish = (reply: string, buttons: string[] = []): ActionResult => ({ reply, buttons, nextState: null })

// ============================================================================
// SMALL HELPERS (own copies: event-tickets.ts imports this file, so it can't be imported back)
// ============================================================================

function money(n: number): string {
  const whole = Math.abs(n % 1) < 0.005
  return `R${n.toFixed(whole ? 0 : 2)}`
}

function priceLabel(price: number): string {
  return price <= 0 ? "Free" : money(price)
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

function parseChoice(raw: string, max: number): number | null {
  const m = /^\s*(\d{1,2})[.)]?\s*$/.exec(raw)
  if (!m) return null
  const n = Number(m[1])
  return n >= 1 && n <= max ? n : null
}

function tappedId(message: IncomingMessage, prefix: string): string | null {
  const id = message.interactiveId
  return id && id.startsWith(prefix) ? id.slice(prefix.length) : null
}

/** Packages grouped by event, in the order the database returned them (soonest event first). */
function groupByEvent(packages: TablePackage[]): Map<string, TablePackage[]> {
  const byEvent = new Map<string, TablePackage[]>()
  for (const p of packages) byEvent.set(p.eventId, [...(byEvent.get(p.eventId) ?? []), p])
  return byEvent
}

// ============================================================================
// ENTRY POINTS (called by event-tickets.ts)
// ============================================================================

/** The tables row for an event's ticket list, or null when the event has no table on sale. */
export function tablesRowFor(eventId: string, packages: TablePackage[]) {
  const mine = packages.filter((p) => p.eventId === eventId)
  if (mine.length === 0) return null
  const cheapest = Math.min(...mine.map((p) => p.price))
  const left = mine.reduce((sum, p) => sum + p.tablesLeft, 0)
  return {
    id: `${ID_TABLES}${eventId}`,
    title: clip(`🍾 ${mine[0].names.plural}`, 24),
    description: `${cheapest > 0 ? `From ${money(cheapest)}` : "Free"} · ${left} left`,
  }
}

/** The package list for one event. `packages` = this event's packages (already filtered to tables left). */
export function packageStep(packages: TablePackage[], timeZone: string): ActionResult {
  const event = packages[0]
  const names = event.names
  const shown = packages.slice(0, MAX_ROWS)
  const header = [
    `🍾 *${names.plural}*`,
    `*${event.eventName}*`,
    `📅 ${formatWhen(event.eventStart, timeZone)}`,
    ...(event.eventLocation ? [`📍 ${event.eventLocation}`] : []),
  ].join("\n")

  const lines = shown.map((p) => {
    const parts = [priceLabel(p.price)]
    if (p.tabCredit > 0) parts.push(`${money(p.tabCredit)} bar tab`)
    if (p.seatsPerTable > 0) parts.push(`${p.seatsPerTable} seats`)
    return `• *${p.name}*: ${parts.join(" · ")}`
  })
  // A WhatsApp list body is at most 1024 characters: if many packages push past it, fall back to the header only.
  let body = `${header}\n\n${lines.join("\n")}\n\nWhich ${names.singular.toLowerCase()} would you like?`
  if (body.length > 1000) body = `${header}\n\nWhich ${names.singular.toLowerCase()} would you like?`

  return {
    // Empty main reply on purpose: send-action-result.ts skips it, so the header lives in the list body.
    ...stay(TABLE_STATE_PACKAGE, { eventId: event.eventId, packageIds: shown.map((p) => p.packageId) }, ""),
    followUp: [
      buildChoiceList(body, clip(`Choose ${names.singular.toLowerCase()}`, 20), [
        {
          title: clip(names.plural, 24),
          rows: shown.map((p) => {
            const price = priceLabel(p.price)
            return {
              id: `${ID_PACKAGE}${p.packageId}`,
              title: `${clip(p.name, 24 - 3 - price.length)} · ${price}`,
              description: [p.tabCredit > 0 ? `${money(p.tabCredit)} bar tab` : null, `${p.tablesLeft} left`].filter(Boolean).join(" · "),
            }
          }),
        },
      ]),
    ],
  }
}

/**
 * Typed "tables" / "book a table": straight to the tables, without going through the ticket list.
 * One event with tables -> its packages; several -> an event list; none -> a short message.
 */
export async function beginTables(supabase: SupabaseClient, tenantId: string, timeZone: string): Promise<ActionResult> {
  const packages = await loadTablePackages(supabase, tenantId)
  const names = packages[0]?.names ?? (await loadTableNames(supabase, tenantId))
  if (packages.length === 0) {
    return finish(`🍾 *${names.plural}*\n\nThere is nothing on sale right now. Check back soon!`, ["Events", "Main Menu"])
  }
  const byEvent = groupByEvent(packages)
  if (byEvent.size === 1) return packageStep([...byEvent.values()][0], timeZone)

  const events = [...byEvent.values()].slice(0, MAX_ROWS)
  return {
    ...stay(TABLE_STATE_EVENT, { eventIds: events.map((list) => list[0].eventId) }, ""),
    followUp: [
      buildChoiceList(`🍾 *${names.plural}*\n\nWhich event would you like a ${names.singular.toLowerCase()} for?`, "Choose event", [
        {
          title: "Events",
          rows: events.map((list) => ({
            id: `${ID_TABLE_EVENT}${list[0].eventId}`,
            title: list[0].eventName,
            description: [formatWhen(list[0].eventStart, timeZone), list[0].eventLocation].filter(Boolean).join(" · "),
          })),
        },
      ]),
    ],
  }
}

// ============================================================================
// PACKAGE -> PAYMENT
// ============================================================================

interface PackageExtras {
  description: string | null
  benefits: string[]
}

async function readExtras(supabase: SupabaseClient, tenantId: string, packageId: string): Promise<PackageExtras> {
  const { data } = await supabase
    .from("vvip_packages")
    .select("description, benefits")
    .eq("tenant_id", tenantId)
    .eq("id", packageId)
    .maybeSingle()
  const row = data as { description?: string | null; benefits?: unknown } | null
  return {
    description: row?.description?.trim() || null,
    benefits: Array.isArray(row?.benefits) ? (row?.benefits as string[]).filter((b) => typeof b === "string" && b.trim()) : [],
  }
}

function depositLines(quote: TableQuote, plan: DepositPlan | null, timeZone: string, one: string): string[] {
  if (!plan) return [`*Total: ${priceLabel(quote.price)}*`, ""]
  const rest = Math.max(0, quote.price - plan.deposit)
  return [
    `*Total: ${money(quote.price)}*`,
    `💰 *Pay now (deposit): ${money(plan.deposit)}*`,
    plan.dueAt
      ? `⏳ Balance of ${money(rest)} is due by *${formatWhen(plan.dueAt, timeZone)}*. After that the ${one} goes back on sale.`
      : `⏳ Balance of ${money(rest)} is paid at the venue.`,
    "",
  ]
}

function summaryLines(quote: TableQuote, extras: PackageExtras, timeZone: string, note?: string, tableLabel?: string | null, names: TableNames = tableNamesOf(null), plan: DepositPlan | null = null): string[] {
  return [
    ...(note ? [note, ""] : []),
    `🧾 *${names.singular} summary*`,
    `🍾 *${quote.packageName}*`,
    `🎪 ${quote.eventName}`,
    `📅 ${formatWhen(quote.eventStart, timeZone)}`,
    ...(tableLabel ? [`🪑 ${names.singular}: *${tableLabel}*`] : []),
    ...(quote.seatsPerTable > 0 ? [`👥 Seats ${quote.seatsPerTable} guests`] : []),
    ...(quote.tabCredit > 0 ? [`🥂 ${money(quote.tabCredit)} bar tab included`] : []),
    ...(extras.description ? [`ℹ️ ${clip(extras.description, 200)}`] : []),
    ...extras.benefits.slice(0, 6).map((b) => `✔️ ${clip(b, 100)}`),
    "",
    ...depositLines(quote, plan, timeZone, names.singular.toLowerCase()),
  ]
}

async function cardCheckoutReply(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  quote: TableQuote,
  lines: string[],
  tableId: string | null,
  plan: DepositPlan | null = null,
): Promise<ActionResult> {
  const card = await startTableCardCheckout({ supabase, tenantId, customerId, quote, tableId, deposit: plan })
  if (!card.ok) return finish(card.message, ["Events", "Main Menu"])
  const names = await loadTableNames(supabase, tenantId)
  const testNote = card.mode === "test" ? "\n\n_Test mode: no real money is charged._" : ""
  return finish(
    [
      ...lines,
      "💳 Tap the link to pay securely:",
      card.url,
      "",
      `Your ${names.singular.toLowerCase()} is booked and confirmed here as soon as the ${plan ? "deposit " : ""}payment goes through.`,
    ].join("\n") + testNote,
  )
}

/**
 * Package tapped. If the tenant lets customers pick their table and two or more are free, show the table list;
 * otherwise (the default) straight to payment with the next free table. Never blocks the sale: any problem
 * reading the setting or the tables falls back to the default.
 */
async function afterPackagePicked(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  packageId: string,
  timeZone: string,
): Promise<ActionResult> {
  const settings = await loadVvipTableSettings(supabase, tenantId)
  if (settings.customersPickTable) {
    const picker = await pickTableReply(supabase, tenantId, customerId, packageId, 0)
    if (picker) return picker
  }
  return await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, null)
}

/**
 * The "choose your table" list (paged), or null when there is nothing to choose between (0 or 1 free table).
 * A failed quote (sold out, event closed) is returned as the message to show.
 */
async function pickTableReply(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  packageId: string,
  page: number,
  note?: string,
): Promise<ActionResult | null> {
  const q = await quoteTablePurchase(supabase, tenantId, customerId, packageId)
  if (!q.ok) return finish(q.message, ["Events", "Main Menu"])
  const free = await loadFreeTables(supabase, tenantId, packageId)
  if (free.length < 2) return null

  const pages = Math.ceil(free.length / TABLES_PER_PAGE)
  const at = ((page % pages) + pages) % pages // "More tables" on the last page wraps back to the first
  const shown = free.slice(at * TABLES_PER_PAGE, (at + 1) * TABLES_PER_PAGE)
  const seats = q.quote.seatsPerTable > 0 ? `Seats ${q.quote.seatsPerTable}` : undefined
  const names = await loadTableNames(supabase, tenantId)
  const one = names.singular.toLowerCase()
  const many = names.plural.toLowerCase()

  const body = [
    ...(note ? [note, ""] : []),
    `🪑 *Choose your ${one}*`,
    `*${q.quote.packageName}* · ${q.quote.eventName}`,
    `${free.length} ${free.length === 1 ? one : many} free${pages > 1 ? ` (page ${at + 1} of ${pages})` : ""}`,
    "",
    `Tap the ${one} you would like, or let us pick one.`,
  ].join("\n")

  return {
    ...stay(TABLE_STATE_TABLE, { packageId, page: at }, ""),
    followUp: [
      buildChoiceList(body, clip(`Choose ${one}`, 20), [
        {
          title: clip(`Free ${many}`, 24),
          rows: shown.map((t) => ({ id: `${ID_TABLE}${t.tableId}`, title: t.label, ...(seats ? { description: seats } : {}) })),
        },
        {
          title: "Other",
          rows: [
            { id: ID_ANY_TABLE, title: clip(`🎲 Any free ${one}`, 24), description: "We pick one for you" },
            ...(pages > 1 ? [{ id: ID_MORE_TABLES, title: clip(`➡️ More ${many}`, 24), description: `Page ${(at + 1) % pages + 1} of ${pages}` }] : []),
          ],
        },
      ]),
    ],
  }
}

/** Quote -> free table, the "how would you like to pay" screen, or straight to the card link. */
async function proceedToTablePayment(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  packageId: string,
  timeZone: string,
  /** The table the customer picked (null = next free table). */
  chosen: FreeTable | null,
  note?: string,
): Promise<ActionResult> {
  const q = await quoteTablePurchase(supabase, tenantId, customerId, packageId)
  if (!q.ok) return finish(q.message, ["Events", "Main Menu"])
  const quote = q.quote
  const extras = await readExtras(supabase, tenantId, packageId)
  const tableId = chosen?.tableId ?? null

  // Free package: no payment step. The database books it directly.
  if (quote.price <= 0) {
    const res = await buyTableWithPassport({ supabase, tenantId, customerId, packageId, tableId, idempotencyKey: randomUUID() })
    if (!res.ok) return finish(res.message, ["Events", "Main Menu"])
    return await confirmedReply(supabase, tenantId, res.bookingId, customerId)
  }

  const plan = await loadDepositPlan(supabase, tenantId, packageId)
  const dueNow = plan ? plan.deposit : quote.price
  const options = await getEventPaymentOptions(supabase, tenantId, customerId, dueNow)
  const lines = summaryLines(quote, extras, timeZone, note, chosen?.label, await loadTableNames(supabase, tenantId), plan)

  // Card is the only way to pay: summary + link straight away.
  if (options.card && !options.passport.ok) return await cardCheckoutReply(supabase, tenantId, customerId, quote, lines, tableId, plan)

  const choices: string[] = []
  if (options.passport.ok) {
    choices.push("Passport")
    lines.push(`💰 *Passport* (balance ${formatPassportMoney(options.passport.balance, options.passport.currency)})`)
  } else if (options.passport.reason === "low_balance") {
    lines.push(`Your Passport balance (${formatPassportMoney(options.passport.balance, options.passport.currency)}) is too low for this table.`)
  }
  if (options.card) {
    choices.push(PAY_NOW_BUTTON)
    lines.push("💳 *Online Payment* (Secure Payment page)")
  }

  if (choices.length === 0) {
    return finish([...lines, "", "Online payment isn't available for this table right now.", BUY_HELP].join("\n"), ["Events", "Main Menu"])
  }

  const buttons = [...choices, "Cancel"]
  lines.push("", "How would you like to pay?")
  return stay(
    TABLE_STATE_PAYMENT,
    { packageId, tableId, tableLabel: chosen?.label ?? null, total: quote.price, deposit: plan?.deposit ?? null, nonce: randomUUID(), buttons },
    lines.join("\n"),
    buttons,
  )
}

// ============================================================================
// CONFIRMATION (shared by the bot and the card webhook)
// ============================================================================

/** Confirmation text for a booked table: reference, table, event, tab. Throws on a database error. */
export async function buildTableConfirmation(
  supabase: SupabaseClient,
  tenantId: string,
  bookingId: string,
  headline?: string,
  /** The table the customer picked and paid for by card; if the booking got a different one, the text says why. */
  requestedTableId?: string | null,
): Promise<string> {
  const { data: booking, error } = await supabase
    .from("vvip_bookings")
    .select("reference, package_id, table_id, price_paid, tab_credit_issued, payment_method, price_total, balance_due, balance_due_at")
    .eq("tenant_id", tenantId)
    .eq("id", bookingId)
    .maybeSingle()
  if (error || !booking) throw new Error(`Failed to read table booking: ${error?.message ?? "not found"}`)
  const b = booking as {
    reference: string
    package_id: string
    table_id: string | null
    price_paid: number | string
    tab_credit_issued: number | string
    payment_method: string
    price_total: number | string | null
    balance_due: number | string | null
    balance_due_at: string | null
  }

  const [pkgRes, tableRes, timeZone, pass] = await Promise.all([
    supabase.from("vvip_packages").select("name, seats_per_table, event_id").eq("tenant_id", tenantId).eq("id", b.package_id).maybeSingle(),
    b.table_id
      ? supabase.from("vvip_tables").select("label").eq("tenant_id", tenantId).eq("id", b.table_id).maybeSingle()
      : Promise.resolve({ data: null }),
    getTenantTimezone(supabase, tenantId).catch(() => DEFAULT_TZ),
    loadVvipPassSettings(supabase, tenantId),
  ])
  const pkg = pkgRes.data as { name: string; seats_per_table: number; event_id: string } | null
  const { data: eventData } = pkg
    ? await supabase.from("events").select("name, start_time, location").eq("tenant_id", tenantId).eq("id", pkg.event_id).maybeSingle()
    : { data: null }
  const event = eventData as { name: string; start_time: string; location: string | null } | null
  const label = (tableRes.data as { label?: string } | null)?.label

  const paid = Number(b.price_paid) || 0
  const credit = Number(b.tab_credit_issued) || 0
  const names = await loadTableNames(supabase, tenantId)
  const lines = [headline ?? `✅ *Your ${names.singular.toLowerCase()} is booked!*`, ""]
  if (pkg) lines.push(`🍾 *${pkg.name}*`)
  if (event) {
    lines.push(`🎪 ${event.name}`, `📅 ${formatWhen(event.start_time, timeZone)}`)
    if (event.location) lines.push(`📍 ${event.location}`)
  }
  if (label) lines.push(`🪑 ${names.singular}: *${label}*${pkg?.seats_per_table ? ` (${pkg.seats_per_table} seats)` : ""}`)
  if (requestedTableId && b.table_id && requestedTableId !== b.table_id) {
    lines.push(`ℹ️ The ${names.singular.toLowerCase()} you picked was taken just before your payment cleared, so we gave you the next free one.`)
  }
  lines.push(`🔖 Reference: *${b.reference}*`)
  const owing = Number(b.balance_due) || 0
  if (paid > 0) lines.push(owing > 0 ? `💳 Deposit paid: ${money(paid)} of ${money(Number(b.price_total) || paid + owing)}` : `💳 Paid: ${money(paid)}`)
  if (owing > 0) {
    lines.push(
      b.balance_due_at
        ? `⏳ Balance of *${money(owing)}* is due by *${formatWhen(b.balance_due_at, timeZone)}*. Reply *Pay balance* to settle it, or the ${names.singular.toLowerCase()} goes back on sale.`
        : `⏳ Balance of *${money(owing)}* is paid at the venue. You can also reply *Pay balance* to settle it now.`,
    )
  }
  if (credit > 0) lines.push(`🥂 Bar tab: ${money(credit)} loaded and ready to use`)
  lines.push("", "Show your QR code or reference at the venue and the team will take you to your table.")
  if (pass.enabled) {
    const shop = await getTenantDisplayName(supabase, tenantId)
    lines.push(`⏳ *${shop}* is generating your table pass image. It will arrive here in about 30 seconds.${pass.sendQr ? " Your QR code already works." : " Your reference already works."}`)
  }
  return lines.join("\n")
}

/** Confirmation text, then the plain QR (ActionResult.media) and, after the reply, the branded table pass image. */
async function confirmedReply(supabase: SupabaseClient, tenantId: string, bookingId: string, customerId: string): Promise<ActionResult> {
  const text = await buildTableConfirmation(supabase, tenantId, bookingId)
  let media: { url: string; caption?: string }[] = []
  try {
    const pass = await loadVvipPassSettings(supabase, tenantId)
    const { data: cust } = await supabase.from("tenant_customers").select("phone").eq("tenant_id", tenantId).eq("id", customerId).maybeSingle()
    const phone = (cust as { phone?: string } | null)?.phone
    if (pass.sendQr || !pass.enabled) {
      const qr = await getTableBookingQr(supabase, tenantId, bookingId)
      if (qr) media = [qr]
    }
    if (phone) scheduleTablePassImage(tenantId, bookingId, phone)
  } catch (err) {
    console.error("[vvip-tables] table pass delivery failed (table is already booked)", err instanceof Error ? err.message : String(err))
  }
  return { ...finish(text, ["Events", "Main Menu"]), ...(media.length > 0 ? { media } : {}) }
}

/** The customer's upcoming tables, as lines for the "My tickets" reply. Never throws; [] when none. */
export async function readMyTableLines(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  timeZone: string,
): Promise<string[]> {
  try {
    const { data } = await supabase
      .from("vvip_bookings")
      .select("reference, package_id, table_id, status, tab_balance, balance_due, balance_due_at")
      .eq("tenant_id", tenantId)
      .eq("customer_id", customerId)
      .in("status", ["confirmed", "checked_in", "seated"])
      .order("created_at", { ascending: false })
      .limit(5)
    const bookings = (data ?? []) as Array<{ reference: string; package_id: string; table_id: string | null; tab_balance: number | string; balance_due: number | string | null; balance_due_at: string | null }>
    if (bookings.length === 0) return []

    const packageIds = [...new Set(bookings.map((b) => b.package_id))]
    const { data: pkgData } = await supabase.from("vvip_packages").select("id, name, event_id").eq("tenant_id", tenantId).in("id", packageIds)
    const pkgs = new Map(((pkgData ?? []) as Array<{ id: string; name: string; event_id: string }>).map((p) => [p.id, p]))
    const eventIds = [...new Set([...pkgs.values()].map((p) => p.event_id))]
    const { data: eventData } = await supabase.from("events").select("id, name, start_time, end_time").eq("tenant_id", tenantId).in("id", eventIds)
    const events = new Map(((eventData ?? []) as Array<{ id: string; name: string; start_time: string; end_time: string | null }>).map((e) => [e.id, e]))
    const tableIds = bookings.map((b) => b.table_id).filter((v): v is string => Boolean(v))
    const { data: tableData } = tableIds.length
      ? await supabase.from("vvip_tables").select("id, label").eq("tenant_id", tenantId).in("id", tableIds)
      : { data: [] }
    const labels = new Map(((tableData ?? []) as Array<{ id: string; label: string }>).map((t) => [t.id, t.label]))

    const now = Date.now()
    const lines: string[] = []
    let owes = false
    for (const b of bookings) {
      const pkg = pkgs.get(b.package_id)
      const event = pkg ? events.get(pkg.event_id) : undefined
      if (!pkg || !event) continue
      const end = event.end_time ? Date.parse(event.end_time) : Date.parse(event.start_time) + 6 * 3_600_000
      if (end < now) continue // that event is over
      const label = b.table_id ? labels.get(b.table_id) : null
      const tab = Number(b.tab_balance) || 0
      lines.push(
        `🍾 *${pkg.name}*${label ? ` · ${label}` : ""}`,
        `   ${event.name} · ${formatWhen(event.start_time, timeZone)}`,
        `   Ref *${b.reference}*${tab > 0 ? ` · tab ${money(tab)}` : ""}`,
      )
      const owing = Number(b.balance_due) || 0
      if (owing > 0) {
        owes = true
        lines.push(`   ⏳ Balance ${money(owing)}${b.balance_due_at ? ` due ${formatWhen(b.balance_due_at, timeZone)}` : " at the venue"}`)
      }
    }
    if (lines.length > 0) {
      if (owes) lines.push("", "Reply *Pay balance* to settle what's owing.")
      if ((await loadVvipExtras(supabase, tenantId)).guestPassesEnabled) lines.push("Reply *Guest passes* to send a pass to each guest.")
    }
    return lines
  } catch (error) {
    console.error("[vvip-tables] my tables failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
    return []
  }
}

// ============================================================================
// PAY THE BALANCE (tables booked with a deposit)
// ============================================================================

async function balancePayScreen(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  owed: OwedTable,
  timeZone: string,
  note?: string,
): Promise<ActionResult> {
  const options = await getEventPaymentOptions(supabase, tenantId, customerId, owed.balanceDue)
  const lines = [
    ...(note ? [note, ""] : []),
    "💳 *Table balance*",
    `🍾 *${owed.packageName}*${owed.tableLabel ? ` · ${owed.tableLabel}` : ""}`,
    `🎪 ${owed.eventName}`,
    `📅 ${formatWhen(owed.eventStart, timeZone)}`,
    `🔖 Reference: *${owed.reference}*`,
    "",
    `*Balance: ${money(owed.balanceDue)}*`,
    ...(owed.dueAt ? [`⏳ Due by ${formatWhen(owed.dueAt, timeZone)}`] : []),
    "",
  ]
  const choices: string[] = []
  if (options.passport.ok) {
    choices.push("Passport")
    lines.push(`💰 *Passport* (balance ${formatPassportMoney(options.passport.balance, options.passport.currency)})`)
  } else if (options.passport.reason === "low_balance") {
    lines.push(`Your Passport balance (${formatPassportMoney(options.passport.balance, options.passport.currency)}) is too low for this payment.`)
  }
  if (options.card) {
    choices.push(PAY_NOW_BUTTON)
    lines.push("💳 *Online Payment* (Secure Payment page)")
  }
  if (choices.length === 0) {
    return finish([...lines, "", "Online payment isn't available right now. You can pay the balance at the venue."].join("\n"), ["Events", "Main Menu"])
  }
  const buttons = [...choices, "Cancel"]
  lines.push("", "How would you like to pay?")
  return stay(TABLE_STATE_BALANCE_PAY, { bookingId: owed.bookingId, amount: owed.balanceDue, buttons }, lines.join("\n"), buttons)
}

/** "Pay balance": the customer's tables that still owe money. One -> pay screen; several -> a list. */
export async function beginBalancePayment(supabase: SupabaseClient, tenantId: string, customerId: string, timeZone: string): Promise<ActionResult> {
  const owed = await loadOwedTables(supabase, tenantId, customerId)
  if (owed.length === 0) return finish("You don't have a table with a balance to pay. 🎉", ["Events", "Main Menu"])
  if (owed.length === 1) return await balancePayScreen(supabase, tenantId, customerId, owed[0], timeZone)
  const shown = owed.slice(0, MAX_ROWS)
  return {
    ...stay(TABLE_STATE_BALANCE_PICK, { bookingIds: shown.map((o) => o.bookingId) }, ""),
    followUp: [
      buildChoiceList("💳 *Table balance*\n\nWhich table would you like to pay for?", "Choose table", [
        {
          title: "Tables",
          rows: shown.map((o) => ({
            id: `${ID_BALANCE_BOOKING}${o.bookingId}`,
            title: clip(`${o.packageName}${o.tableLabel ? ` · ${o.tableLabel}` : ""}`, 24),
            description: clip(`${money(o.balanceDue)} · ${o.eventName}`, 72),
          })),
        },
      ]),
    ],
  }
}

// ============================================================================
// GUEST PASSES (one QR per seat; the host's own seat is the table QR)
// ============================================================================

async function guestPassesReply(supabase: SupabaseClient, tenantId: string, customerId: string, bookingId: string): Promise<ActionResult> {
  const { data, error } = await supabase.rpc("vvip_guest_passes_whatsapp", { p_tenant_id: tenantId, p_customer_id: customerId, p_booking_id: bookingId })
  if (error) {
    console.error("[vvip-tables] guest passes failed", { tenantId, error: error.message })
    return finish(/not switched on|no longer active|not found/i.test(error.message) ? "Guest passes aren't available for that table." : UNAVAILABLE_REPLY, ["Events", "Main Menu"])
  }
  const rows = (data ?? []) as Array<{ seat_no: number; qr_token: string; status: string; reference: string; table_label: string | null; package_name: string; event_name: string; event_start: string; seats: number }>
  if (rows.length === 0) return finish("Your table has one seat, so there are no guest passes. Use your table QR code.", ["Events", "Main Menu"])

  const first = rows[0]
  const waiting = rows.filter((r) => r.status === "issued")
  const arrived = rows.length - waiting.length
  const send = waiting.slice(0, MAX_PASSES_SENT)
  const media: { url: string; caption?: string }[] = []
  for (const r of send) {
    try {
      const url = await generateTicketQrCode(tenantId, `${bookingId}-guest-${r.seat_no}`, r.qr_token)
      media.push({ url, caption: `Guest pass ${r.seat_no - 1} of ${rows.length} · ${first.package_name}${first.table_label ? ` · ${first.table_label}` : ""} · ${first.event_name}` })
    } catch (err) {
      console.error("[vvip-tables] guest pass QR failed", { tenantId, error: err instanceof Error ? err.message : String(err) })
    }
  }
  if (media.length === 0) return finish(waiting.length === 0 ? "All your guests have already arrived. 🎉" : UNAVAILABLE_REPLY, ["Events", "Main Menu"])

  const text = [
    `🎟️ *Guest passes* · ${first.package_name}${first.table_label ? ` · ${first.table_label}` : ""}`,
    `🎪 ${first.event_name}`,
    "",
    `Forward one pass to each guest. A pass lets in one person, once. Your own seat uses your table QR code (${first.reference}).`,
    ...(arrived > 0 ? [`✅ ${arrived} of ${rows.length} guests have already arrived.`] : []),
    ...(waiting.length > media.length ? [`Showing ${media.length} of ${waiting.length}. Reply *Guest passes* again for the rest.`] : []),
  ].join("\n")
  return { ...finish(text, ["Events", "Main Menu"]), media }
}

/** "Guest passes": the customer's live tables. One -> the passes; several -> a list. */
export async function beginGuestPasses(supabase: SupabaseClient, tenantId: string, customerId: string, timeZone: string): Promise<ActionResult> {
  if (!(await loadVvipExtras(supabase, tenantId)).guestPassesEnabled) {
    return finish("Guest passes aren't available at this venue. Show your table QR code at the door.", ["Events", "Main Menu"])
  }
  const { data } = await supabase
    .from("vvip_bookings")
    .select("id, reference, package_id, table_id")
    .eq("tenant_id", tenantId)
    .eq("customer_id", customerId)
    .in("status", ["confirmed", "checked_in", "seated"])
    .order("created_at", { ascending: false })
    .limit(10)
  const rows = (data ?? []) as Array<{ id: string; reference: string; package_id: string; table_id: string | null }>
  if (rows.length === 0) return finish("You don't have a table booked. Reply *tables* to book one.", ["Events", "Main Menu"])
  if (rows.length === 1) return await guestPassesReply(supabase, tenantId, customerId, rows[0].id)

  const { data: pkgs } = await supabase.from("vvip_packages").select("id, name").eq("tenant_id", tenantId).in("id", [...new Set(rows.map((r) => r.package_id))])
  const pkgName = new Map(((pkgs ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]))
  const tableIds = rows.map((r) => r.table_id).filter((v): v is string => Boolean(v))
  const { data: tbls } = tableIds.length ? await supabase.from("vvip_tables").select("id, label").eq("tenant_id", tenantId).in("id", tableIds) : { data: [] }
  const label = new Map(((tbls ?? []) as Array<{ id: string; label: string }>).map((t) => [t.id, t.label]))
  void timeZone
  return {
    ...stay(TABLE_STATE_GUESTS_PICK, { bookingIds: rows.map((r) => r.id) }, ""),
    followUp: [
      buildChoiceList("🎟️ *Guest passes*\n\nWhich table are the passes for?", "Choose table", [
        {
          title: "Tables",
          rows: rows.map((r) => ({
            id: `${ID_GUEST_BOOKING}${r.id}`,
            title: clip(`${pkgName.get(r.package_id) ?? "Table"}${r.table_id && label.get(r.table_id) ? ` · ${label.get(r.table_id)}` : ""}`, 24),
            description: r.reference,
          })),
        },
      ]),
    ],
  }
}

// ============================================================================
// STATE CONTINUATION
// ============================================================================

/**
 * Owns the three events_tbl_* states. Returns null when the state isn't one of them, so event-tickets.ts can carry on.
 * The caller has already checked the Events module, the cancel words, and loaded the customer and timezone.
 */
export async function handleTableState(args: {
  supabase: SupabaseClient
  tenantId: string
  customerId: string
  state: ConversationState
  message: IncomingMessage
  typed: string
  timeZone: string
}): Promise<ActionResult | null> {
  const { supabase, tenantId, customerId, state, message, typed, timeZone } = args
  if (!state.state.startsWith("events_tbl_")) return null
  const data = (state.data ?? {}) as StateData

  try {
    switch (state.state) {
      case TABLE_STATE_EVENT: {
        const ids = (data.eventIds as string[] | undefined) ?? []
        const n = parseChoice(typed, ids.length)
        const eventId = tappedId(message, ID_TABLE_EVENT) ?? (n !== null ? ids[n - 1] : null)
        if (!eventId) return stay(state.state, data, "Please pick an event from the list above (tap *Choose event*), or reply *cancel*.")
        const mine = (await loadTablePackages(supabase, tenantId)).filter((p) => p.eventId === eventId)
        if (mine.length === 0) return finish("Sorry, there are no tables left for that event.", ["Events", "Main Menu"])
        return packageStep(mine, timeZone)
      }

      case TABLE_STATE_PACKAGE: {
        const ids = (data.packageIds as string[] | undefined) ?? []
        const n = parseChoice(typed, ids.length)
        const packageId = tappedId(message, ID_PACKAGE) ?? (n !== null ? ids[n - 1] : null)
        if (!packageId) return stay(state.state, data, "Please pick a table from the list above (tap *Choose table*), or reply *cancel*.")
        return await afterPackagePicked(supabase, tenantId, customerId, packageId, timeZone)
      }

      case TABLE_STATE_TABLE: {
        const packageId = data.packageId as string
        const page = Number(data.page) || 0

        if (message.interactiveId === ID_MORE_TABLES) {
          const next = await pickTableReply(supabase, tenantId, customerId, packageId, page + 1)
          return next ?? (await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, null))
        }
        if (message.interactiveId === ID_ANY_TABLE || typed.toLowerCase() === "any") {
          return await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, null)
        }
        const tableId = tappedId(message, ID_TABLE)
        if (!tableId) {
          return stay(state.state, data, "Please pick a table from the list above (tap *Choose table*), or reply *cancel*.")
        }
        // Re-read the free tables: someone may have taken it while this customer was looking.
        const free = await loadFreeTables(supabase, tenantId, packageId)
        const chosen = free.find((t) => t.tableId === tableId)
        if (!chosen) {
          const again = await pickTableReply(supabase, tenantId, customerId, packageId, page, "⚠️ That table was just taken. Please pick another.")
          return again ?? (await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, null))
        }
        return await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, chosen)
      }

      case TABLE_STATE_PAYMENT: {
        const packageId = data.packageId as string
        const tableId = (data.tableId as string | null | undefined) ?? null
        const tableLabel = (data.tableLabel as string | null | undefined) ?? null
        const shownTotal = Number(data.total)
        const shownDeposit = data.deposit === null || data.deposit === undefined ? null : Number(data.deposit)
        const nonce = data.nonce as string
        const buttons = (data.buttons as string[] | undefined) ?? ["Cancel"]
        const choice = typed.toLowerCase()
        const wantsPassport = choice.includes("passport")
        const wantsCard = choice.includes("pay now") || choice.includes("card") || choice.includes("online")
        if (!wantsPassport && !wantsCard) {
          return stay(state.state, data, `Please tap *Passport* or *${PAY_NOW_BUTTON}* (or reply *cancel*).`, buttons)
        }

        // Re-ask the database right before taking money: price and availability may have moved.
        const q = await quoteTablePurchase(supabase, tenantId, customerId, packageId)
        if (!q.ok) return finish(q.message, ["Events", "Main Menu"])
        const plan = await loadDepositPlan(supabase, tenantId, packageId)
        const nowDeposit = plan?.deposit ?? null
        const termsMoved = (nowDeposit === null) !== (shownDeposit === null) || (nowDeposit !== null && shownDeposit !== null && Math.abs(nowDeposit - shownDeposit) > 0.001)
        if (Math.abs(q.quote.price - shownTotal) > 0.001 || termsMoved) {
          return await proceedToTablePayment(
            supabase,
            tenantId,
            customerId,
            packageId,
            timeZone,
            tableId && tableLabel ? { tableId, label: tableLabel } : null,
            "⚠️ The price or payment terms changed, so here is your updated order.",
          )
        }

        // A picked table must still be free right before money moves (Passport books exactly that table).
        if (tableId && !(await loadFreeTables(supabase, tenantId, packageId)).some((t) => t.tableId === tableId)) {
          const again = await pickTableReply(supabase, tenantId, customerId, packageId, 0, "⚠️ That table was just taken. Please pick another.")
          return again ?? (await proceedToTablePayment(supabase, tenantId, customerId, packageId, timeZone, null))
        }

        if (wantsPassport) {
          if (!buttons.includes("Passport")) return stay(state.state, data, "Passport isn't available for this table. Please choose another option.", buttons)
          const res = await buyTableWithPassport({ supabase, tenantId, customerId, packageId, tableId, idempotencyKey: nonce, deposit: plan !== null })
          if (!res.ok) return finish(res.message, ["Events", "Main Menu"])
          return await confirmedReply(supabase, tenantId, res.bookingId, customerId)
        }

        if (!buttons.includes(PAY_NOW_BUTTON)) return stay(state.state, data, "Online payment isn't available for this table. Please choose another option.", buttons)
        const extras = await readExtras(supabase, tenantId, packageId)
        return await cardCheckoutReply(supabase, tenantId, customerId, q.quote, summaryLines(q.quote, extras, timeZone, undefined, tableLabel, await loadTableNames(supabase, tenantId), plan), tableId, plan)
      }

      case TABLE_STATE_BALANCE_PICK: {
        const ids = (data.bookingIds as string[] | undefined) ?? []
        const n = parseChoice(typed, ids.length)
        const bookingId = tappedId(message, ID_BALANCE_BOOKING) ?? (n !== null ? ids[n - 1] : null)
        if (!bookingId) return stay(state.state, data, "Please pick a table from the list above (tap *Choose table*), or reply *cancel*.")
        const owed = (await loadOwedTables(supabase, tenantId, customerId)).find((o) => o.bookingId === bookingId)
        if (!owed) return finish("Nothing is owing on that table any more. 🎉", ["Events", "Main Menu"])
        return await balancePayScreen(supabase, tenantId, customerId, owed, timeZone)
      }

      case TABLE_STATE_BALANCE_PAY: {
        const bookingId = data.bookingId as string
        const buttons = (data.buttons as string[] | undefined) ?? ["Cancel"]
        const choice = typed.toLowerCase()
        const wantsPassport = choice.includes("passport")
        const wantsCard = choice.includes("pay now") || choice.includes("card") || choice.includes("online")
        if (!wantsPassport && !wantsCard) return stay(state.state, data, `Please tap *Passport* or *${PAY_NOW_BUTTON}* (or reply *cancel*).`, buttons)

        // The amount can have changed (paid at the door, cancelled): ask the database right before taking money.
        const owed = (await loadOwedTables(supabase, tenantId, customerId)).find((o) => o.bookingId === bookingId)
        if (!owed) return finish("Nothing is owing on that table any more. 🎉", ["Events", "Main Menu"])
        if (Math.abs(owed.balanceDue - Number(data.amount)) > 0.001) return await balancePayScreen(supabase, tenantId, customerId, owed, timeZone, "⚠️ The amount changed, so here is your updated balance.")

        if (wantsPassport) {
          if (!buttons.includes("Passport")) return stay(state.state, data, "Passport isn't available for this payment. Please choose another option.", buttons)
          const res = await payBalanceWithPassport({ supabase, tenantId, customerId, bookingId })
          if (!res.ok) return finish(res.message, ["Events", "Main Menu"])
          return finish(`✅ *Balance paid*\n\n🍾 *${owed.packageName}*${owed.tableLabel ? ` · ${owed.tableLabel}` : ""}\n🎪 ${owed.eventName}\n💳 ${money(owed.balanceDue)} paid. Your table is fully paid. See you there!`, ["Events", "Main Menu"])
        }
        if (!buttons.includes(PAY_NOW_BUTTON)) return stay(state.state, data, "Online payment isn't available for this payment. Please choose another option.", buttons)
        const card = await startBalanceCardCheckout({ supabase, tenantId, customerId, owed })
        if (!card.ok) return finish(card.message, ["Events", "Main Menu"])
        return finish(`💳 Tap the link to pay your ${money(owed.balanceDue)} balance securely:\n${card.url}\n\nYour table is marked fully paid here as soon as the payment goes through.${card.mode === "test" ? "\n\n_Test mode: no real money is charged._" : ""}`)
      }

      case TABLE_STATE_GUESTS_PICK: {
        const ids = (data.bookingIds as string[] | undefined) ?? []
        const n = parseChoice(typed, ids.length)
        const bookingId = tappedId(message, ID_GUEST_BOOKING) ?? (n !== null ? ids[n - 1] : null)
        if (!bookingId) return stay(state.state, data, "Please pick a table from the list above (tap *Choose table*), or reply *cancel*.")
        return await guestPassesReply(supabase, tenantId, customerId, bookingId)
      }

      default:
        return null
    }
  } catch (error) {
    console.error("[vvip-tables] step failed", { tenantId, state: state.state, error: error instanceof Error ? error.message : String(error) })
    return finish(UNAVAILABLE_REPLY)
  }
}
