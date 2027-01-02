// lib/site/load-site.ts
//
// Everything a public tenant site needs, for ONE tenant, read with the service-role client
// (public visitors have no session; same trust model as /kiosk and /web). The slug is resolved to a
// tenant here and every query after that is filtered by that tenant's id.
//
// A site is only shown when: the tenant is active, the "web" module is on, and the owner has
// published. Otherwise this returns null and the page falls back to the old /web page.
// Only the PUBLISHED template's data is loaded (shisha: menu + areas; events: events + packages).

import { isOnSaleNow, type SalesWindow } from "@/lib/services/event-windows"
import { applyDayRules, daysText, loadEventDays } from "@/lib/services/event-days"
import { loadEventSalesRules } from "@/lib/services/event-settings"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { safeTimezone } from "@/app/admin/tz"
import type { SiteBookingPolicy } from "./policy"
import type { HourRow } from "./open-now"
import { freeSiteHost } from "@/lib/domains/sites-domain"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { resolveVoiceAccess } from "@/lib/ai/voice-transcription"
import { DEFAULT_ACCENT, TEMPLATES, isTemplate, sanitizeContent, type SiteContent, type SiteTemplate } from "./types"

export interface SiteTicketType {
  id: string
  name: string
  price: number
  soldOut: boolean
  /** Tickets still available, or null when the tier has no capacity limit. */
  left: number | null
  /** Reserved seating: this section has a seat map, so visitors pick seats instead of a quantity. */
  seated: boolean
}
export interface SiteEvent {
  id: string
  name: string
  description: string | null
  location: string | null
  startTime: string
  /** null = the shop didn't set an end time. */
  endTime: string | null
  imageUrl: string | null
  tickets: SiteTicketType[]
}
/** events: a night that has already happened (flyer, name, date). Only ones with a picture. */
export interface SitePastEvent { id: string; name: string; startTime: string; location: string | null; imageUrl: string }
export interface SitePackage {
  id: string
  name: string
  description: string | null
  price: number
  tabCredit: number
  seats: number | null
  benefits: string[]
  imageUrl: string | null
  eventName: string | null
  /** The event's own banner: shown on the table card when the package has no picture of its own. */
  eventImageUrl?: string | null
}

export interface SiteCatalogueGroup {
  key: string
  label: string
  ageRestricted: boolean
  items: { id: string; name: string; description: string | null; price: number; /** The product's photo (https only), or null. */ imageUrl: string | null; /** Most one customer can put in the cart (stock, capped at 50). */ max?: number }[]
}
export interface SiteDeliveryArea { id: string; name: string; fee: number; freeOver: number | null }
export interface SiteOrderInfo {
  collection: boolean
  delivery: boolean
  dineIn: boolean
  collectionInstructions: string | null
  deliveryMinutes: number
  prepMinutes: number
  minOrder: number | null
  maxOrder?: number | null
  /** order_settings.allowed_payment_methods: what the cart offers. */
  payMethods?: ("card" | "cash" | "wallet")[]
  walletLabel?: string
  /** The age asked for before an age-restricted item goes in the cart. */
  minAge?: number
}

export interface SiteService { id: string; name: string; price: number; durationMinutes: number }
export interface SiteStaff { id: string; name: string }

/**
 * What the Booking & Queue extras need from the shop's own settings. Read with the service role like the rest of this file,
 * and NEVER allowed to break the page: any failed read degrades to "nothing to show" (no staff, no policy, one service per visit).
 */
export interface BookingFacts {
  /** Active staff, by name. */
  staff: SiteStaff[]
  /** booking_settings.allow_customer_staff_choice: the WhatsApp bot only honours "book with Sipho" while this is on. */
  staffChoiceOn: boolean
  /** The shop's real payment rules for bookings (Payments > Payment rules + Booking rules' cancellation window). */
  policy: SiteBookingPolicy | null
  /** 1 to 5 (anything else = 1), same rule as the booking page itself. */
  maxServicesBooking: number
  maxServicesQueue: number
}

export interface PublishedSite {
  template: SiteTemplate
  tenantId: string
  slug: string
  name: string
  logoUrl: string | null
  accent: string
  currency: string
  timezone: string
  content: SiteContent
  /** shisha: live from shisha_products (available, not archived). */
  menu: { id: string; name: string; price: number }[]
  /** events: nights that already happened and have a picture (newest first), for the "Past events" section. */
  pastEvents: SitePastEvent[]
  /** shisha: flavours switched to "unavailable" (not archived). Kept apart from `menu` so nothing that reads the menu changes: only the
   *  "Show sold-out flavours" switch and a special linked to a flavour use it. */
  menuSoldOut: { id: string; name: string; price: number }[]
  /** shisha: live from shisha_locations (active, not archived). */
  areas: { id: string; name: string }[]
  /** events: upcoming, on sale, soonest first. */
  events: SiteEvent[]
  /** events + vvip: active table packages for those events. */
  packages: SitePackage[]
  /** booking: live from services (active). */
  services: SiteService[]
  /** booking: active staff the customer may book with. Empty unless the shop allows customers to choose a team member. */
  staff: SiteStaff[]
  /** booking: the shop's real deposit / refund rules, or null when they couldn't be read. */
  bookingPolicy: SiteBookingPolicy | null
  /** booking: how many services one visit may include (1 to 5), for service combos. */
  maxServices: { booking: number; queue: number }
  /** booking: live from business_hours, consecutive days with the same hours merged. */
  businessHours: { label: string; value: string }[]
  /** booking: which buttons to show (a product must be on for its button). */
  canBook: boolean
  canQueue: boolean
  /** True only when a voice note would really be understood (switched on, AI working, budget left). */
  voiceNotes: boolean
  /** The one address search engines should index: the shop's own domain if it has one, else its free address. */
  canonicalHost: string | null
  /** The shop's business email and phone (tenant_settings.contact_email / contact_phone). Null when not set. */
  email?: string | null
  phone?: string | null
  /** booking: lifetime totals for the footer counters (people booked / people through the queue). Null when unreadable. */
  stats?: { bookings: number | null; queue: number | null }
  /** Hide the "Powered by ZozoQueue" footer: the owner turned it off in Branding AND the plan still includes remove_powered_by. */
  removePoweredBy: boolean
  /** orders: live catalogue grouped by category (active, available, in stock). */
  catalogue: SiteCatalogueGroup[]
  /** orders: may customers choose a time for later today, and the minimum notice (order_settings). */
  scheduling: { allow: boolean; leadMinutes: number }
  /** orders: the raw opening-hours rows, so the page can work out which times today are still open. */
  hourRows: HourRow[]
  /** orders: active delivery areas with fees, only when delivery is on. */
  deliveryAreas: SiteDeliveryArea[]
  orderInfo: SiteOrderInfo | null
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const SIX_HOURS = 6 * 3_600_000
type Db = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Row = Record<string, unknown>

async function loadShisha(db: Db, tenantId: string) {
  const [products, locations] = await Promise.all([
    db.from("shisha_products").select("id, name, price, is_available").eq("tenant_id", tenantId).is("archived_at", null).order("name", { ascending: true }),
    db.from("shisha_locations").select("id, name").eq("tenant_id", tenantId).eq("is_active", true).is("archived_at", null).order("name", { ascending: true }),
  ])
  const all = (products.data ?? []).map((p) => ({ id: p.id as string, name: p.name as string, price: Number(p.price) || 0, available: p.is_available === true }))
  return {
    menu: all.filter((p) => p.available).map(({ id, name, price }) => ({ id, name, price })),
    menuSoldOut: all.filter((p) => !p.available).map(({ id, name, price }) => ({ id, name, price })),
    areas: (locations.data ?? []).map((l) => ({ id: l.id as string, name: l.name as string })),
  }
}

async function loadEvents(db: Db, tenantId: string, withPackages: boolean) {
  const TIER_OLD = "id, name, price, capacity, sold, is_active, sort_order, sales_starts_at, sales_ends_at"
  const base = "id, name, description, location, start_time, end_time, image_url"
  const query = (select: string) =>
    db.from("events").select(select).eq("tenant_id", tenantId).eq("status", "active").order("start_time", { ascending: true }).limit(30)
  // Seat maps add two columns. If the database doesn't have them yet, the site still loads (just without seat maps).
  let { data, error } = await query(`${base}, reserved_seating, event_ticket_types(${TIER_OLD}, seated)`)
  if (error) ({ data } = await query(`${base}, event_ticket_types(${TIER_OLD})`))

  const now = Date.now()
  const upcoming = ((data ?? []) as unknown as Row[])
    .filter((e) => {
      const start = Date.parse(String(e.start_time))
      const end = e.end_time ? Date.parse(String(e.end_time)) : start + SIX_HOURS
      return Number.isFinite(end) && end >= now
    })
    .slice(0, 12)

  const eventDays = await loadEventDays(db, tenantId, upcoming.map((e) => String(e.id)))
  if (eventDays.size > 0) {
    const zone = (await getTenantTimezone(db, tenantId)) || "Africa/Johannesburg"
    const { stopSalesMinutesBefore } = await loadEventSalesRules(db, tenantId)
    for (const e of upcoming) {
      const days = eventDays.get(String(e.id))
      if (!days) continue
      e.description = [daysText(days, zone), e.description].filter(Boolean).join("\n")
      const tiers = ((e.event_ticket_types as Row[] | null) ?? []).map((t) => ({ ...t, id: String(t.id), event_id: String(e.id), capacity: Number(t.capacity), sold: Number(t.sold) }))
      // capacity 0 means "no limit shown" below, so a full pass with nothing left keeps capacity = sold >= 1.
      e.event_ticket_types = (await applyDayRules(db, tenantId, tiers, stopSalesMinutesBefore)).map((t) => ({ ...t, sold: Math.max(t.sold, t.capacity === 0 ? 1 : 0), capacity: Math.max(t.capacity, 1) }))
    }
  }

  const events: SiteEvent[] = upcoming.map((e) => ({
    id: String(e.id),
    name: String(e.name),
    description: (e.description as string | null) ?? null,
    location: (e.location as string | null) ?? null,
    startTime: String(e.start_time),
    endTime: e.end_time ? String(e.end_time) : null,
    imageUrl: typeof e.image_url === "string" && e.image_url.startsWith("https://") ? e.image_url : null,
    tickets: ((e.event_ticket_types as Row[] | null) ?? [])
      .filter((t) => t.is_active && isOnSaleNow(t as SalesWindow))
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order) || Number(a.price) - Number(b.price))
      .map((t) => ({
        id: String(t.id),
        name: String(t.name),
        price: Number(t.price) || 0,
        soldOut: Number(t.capacity) > 0 && Number(t.sold) >= Number(t.capacity),
        left: Number(t.capacity) > 0 ? Math.max(0, Number(t.capacity) - (Number(t.sold) || 0)) : null,
        seated: e.reserved_seating === true && t.seated === true,
      })),
  }))

  let packages: SitePackage[] = []
  if (withPackages && events.length > 0) {
    const names = new Map(events.map((e) => [e.id, e.name]))
    const banners = new Map(events.map((e) => [e.id, e.imageUrl]))
    const { data: pk } = await db
      .from("vvip_packages")
      .select("id, event_id, name, description, price, tab_credit, seats_per_table, benefits, image_url")
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .in("event_id", [...names.keys()])
      .order("price", { ascending: true })
    packages = ((pk ?? []) as Row[]).map((p) => ({
      id: String(p.id),
      name: String(p.name),
      description: (p.description as string | null) ?? null,
      price: Number(p.price) || 0,
      tabCredit: Number(p.tab_credit) || 0,
      seats: p.seats_per_table == null ? null : Number(p.seats_per_table),
      benefits: Array.isArray(p.benefits) ? (p.benefits as unknown[]).filter((b): b is string => typeof b === "string").slice(0, 6) : [],
      imageUrl: typeof p.image_url === "string" && p.image_url.startsWith("https://") ? p.image_url : null,
      eventName: names.get(String(p.event_id)) ?? null,
      eventImageUrl: banners.get(String(p.event_id)) ?? null,
    }))
  }

  // Nights that already happened, for the "Past events" section: finished (or still-"active" but over), with a picture. A read that
  // fails just means no past events; it never breaks the page.
  let pastEvents: SitePastEvent[] = []
  try {
    const { data: past } = await db
      .from("events")
      .select("id, name, location, start_time, end_time, image_url")
      .eq("tenant_id", tenantId)
      .in("status", ["active", "ended"])
      .not("image_url", "is", null)
      .lt("start_time", new Date(now).toISOString())
      .order("start_time", { ascending: false })
      .limit(24)
    pastEvents = ((past ?? []) as Row[])
      .filter((e) => {
        const start = Date.parse(String(e.start_time))
        const end = e.end_time ? Date.parse(String(e.end_time)) : start + SIX_HOURS
        return Number.isFinite(end) && end < now && typeof e.image_url === "string" && e.image_url.startsWith("https://")
      })
      .slice(0, 8)
      .map((e) => ({ id: String(e.id), name: String(e.name), startTime: String(e.start_time), location: (e.location as string | null) ?? null, imageUrl: String(e.image_url) }))
  } catch {
    pastEvents = []
  }
  return { events, packages, pastEvents }
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const hm = (t: unknown) => String(t ?? "").slice(0, 5)

/** Mon..Sun, merging neighbours with identical hours: "Mon – Fri 09:00 – 18:00". */
function groupHours(rows: Row[]): { label: string; value: string }[] {
  const byDay = new Map(rows.map((r) => [Number(r.day_of_week), r]))
  const order = [1, 2, 3, 4, 5, 6, 0]
  const text = (d: number) => {
    const r = byDay.get(d)
    return !r || r.is_closed || !r.open_time || !r.close_time ? "Closed" : `${hm(r.open_time)} – ${hm(r.close_time)}`
  }
  const out: { label: string; value: string }[] = []
  let i = 0
  while (i < order.length) {
    let j = i
    while (j + 1 < order.length && text(order[j + 1]) === text(order[i])) j++
    out.push({ label: i === j ? DAY[order[i]] : `${DAY[order[i]]} – ${DAY[order[j]]}`, value: text(order[i]) })
    i = j + 1
  }
  return out
}

async function loadOrders(db: Db, tenantId: string) {
  // Scheduling is read on its own so that a problem with these two columns can never take the delivery and collection info down with it.
  const schedulingRes = await db.from("order_settings").select("allow_scheduling, schedule_min_lead_minutes").eq("tenant_id", tenantId).maybeSingle()
  const scheduling = {
    allow: !schedulingRes.error && schedulingRes.data?.allow_scheduling === true,
    leadMinutes: Math.max(0, Number(schedulingRes.data?.schedule_min_lead_minutes) || 0),
  }
  // Read on its own for the same reason: a problem here only means the cart lets the assistant ask about payment.
  const payRes = await db.from("order_settings").select("allowed_payment_methods, min_age, wallet_label, max_order_value").eq("tenant_id", tenantId).maybeSingle()
  const pay = (payRes.data ?? null) as Row | null
  const payMethods = (Array.isArray(pay?.allowed_payment_methods) ? (pay.allowed_payment_methods as unknown[]) : [])
    .filter((m): m is "card" | "cash" | "wallet" => m === "card" || m === "cash" || m === "wallet")
  const [products, cats, settings, areas, hours] = await Promise.all([
    db.from("products").select("id, name, short_description, description, price, category_id, track_inventory, stock_quantity, image_url")
      .eq("tenant_id", tenantId).eq("status", "active").eq("is_available", true).order("name", { ascending: true }).limit(300),
    db.from("product_categories").select("id, key, label, age_restricted, sort_order").eq("tenant_id", tenantId).eq("is_active", true).order("sort_order", { ascending: true }),
    db.from("order_settings").select("collection_enabled, delivery_enabled, dine_in_enabled, collection_instructions, prep_time_minutes, delivery_time_minutes, min_order_value").eq("tenant_id", tenantId).maybeSingle(),
    db.from("order_delivery_areas").select("id, name, fee, free_over").eq("tenant_id", tenantId).eq("is_active", true).order("sort_order", { ascending: true }).order("name", { ascending: true }),
    db.from("business_hours").select("day_of_week, is_closed, open_time, close_time").eq("tenant_id", tenantId),
  ])

  const inStock = (p: Row) => !p.track_inventory || Number(p.stock_quantity) > 0
  const groups = new Map<string, SiteCatalogueGroup>()
  // A product points at its category by id (products.category_id); the page groups by the category's key.
  const keyById = new Map<string, string>()
  for (const c of (cats.data ?? []) as Row[]) {
    groups.set(String(c.key), { key: String(c.key), label: String(c.label), ageRestricted: Boolean(c.age_restricted), items: [] })
    keyById.set(String(c.id), String(c.key))
  }
  for (const p of ((products.data ?? []) as Row[]).filter(inStock)) {
    const key = (p.category_id ? keyById.get(String(p.category_id)) : undefined) ?? "other"
    if (!groups.has(key)) groups.set(key, { key, label: key === "other" ? "Other" : key, ageRestricted: false, items: [] })
    groups.get(key)!.items.push({
      id: String(p.id),
      name: String(p.name),
      description: ((p.short_description ?? p.description) as string | null) || null,
      price: Number(p.price) || 0,
      imageUrl: typeof p.image_url === "string" && p.image_url.startsWith("https://") ? p.image_url : null,
      max: p.track_inventory ? Math.min(50, Math.floor(Number(p.stock_quantity))) : 50,
    })
  }

  const o = (settings.data ?? null) as Row | null
  const delivery = Boolean(o?.delivery_enabled)
  return {
    catalogue: [...groups.values()].filter((g) => g.items.length > 0),
    deliveryAreas: delivery
      ? ((areas.data ?? []) as Row[]).map((a) => ({ id: String(a.id), name: String(a.name), fee: Number(a.fee) || 0, freeOver: a.free_over == null ? null : Number(a.free_over) }))
      : [],
    orderInfo: o
      ? {
          collection: Boolean(o.collection_enabled),
          delivery,
          dineIn: Boolean(o.dine_in_enabled),
          collectionInstructions: (o.collection_instructions as string | null) || null,
          deliveryMinutes: Number(o.delivery_time_minutes) || 0,
          prepMinutes: Number(o.prep_time_minutes) || 0,
          minOrder: o.min_order_value == null ? null : Number(o.min_order_value),
          maxOrder: pay?.max_order_value == null ? null : Number(pay.max_order_value),
          payMethods,
          walletLabel: String(pay?.wallet_label || "Wallet"),
          minAge: Number(pay?.min_age) || 18,
        }
      : null,
    businessHours: groupHours((hours.data ?? []) as Row[]),
    scheduling,
    hourRows: ((hours.data ?? []) as Row[]).map((h) => ({ day_of_week: Number(h.day_of_week), is_closed: h.is_closed === null ? null : Boolean(h.is_closed), open_time: (h.open_time as string | null) ?? null, close_time: (h.close_time as string | null) ?? null })),
  }
}

const resolveMaxServices = (v: unknown): number => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1
}

export async function loadBookingFacts(db: Db, tenantId: string): Promise<BookingFacts> {
  const none: BookingFacts = { staff: [], staffChoiceOn: false, policy: null, maxServicesBooking: 1, maxServicesQueue: 1 }
  try {
    const [staff, bs, qs, pol] = await Promise.all([
      db.from("staff").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name", { ascending: true }),
      db.from("booking_settings").select("allow_customer_staff_choice, cancellation_window_minutes, max_services_per_booking").eq("tenant_id", tenantId).maybeSingle(),
      db.from("queue_settings").select("max_services_per_queue_entry").eq("tenant_id", tenantId).maybeSingle(),
      db
        .from("payment_policies")
        .select("payment_timing, deposit_type, deposit_value, payment_deadline_minutes, refund_mode, refund_percent, refund_note")
        .eq("tenant_id", tenantId)
        .eq("scope", "booking")
        .maybeSingle(),
    ])
    const p = pol.error ? null : (pol.data as Row | null)
    const timing = p?.payment_timing
    const policy: SiteBookingPolicy | null =
      timing === "full" || timing === "deposit" || timing === "after_service"
        ? {
            timing,
            depositType: p?.deposit_type === "fixed" || p?.deposit_type === "percentage" ? p.deposit_type : null,
            depositValue: p?.deposit_value === null || p?.deposit_value === undefined ? null : Number(p.deposit_value),
            deadlineMinutes: p?.payment_deadline_minutes === null || p?.payment_deadline_minutes === undefined ? null : Number(p.payment_deadline_minutes),
            refundMode: p?.refund_mode === "full" || p?.refund_mode === "partial" || p?.refund_mode === "none" ? p.refund_mode : null,
            refundPercent: p?.refund_percent === null || p?.refund_percent === undefined ? null : Number(p.refund_percent),
            refundNote: typeof p?.refund_note === "string" && p.refund_note.trim() ? p.refund_note.trim().slice(0, 500) : null,
            cancellationWindowMinutes: Math.max(0, Number(bs.data?.cancellation_window_minutes) || 0),
          }
        : null
    return {
      staff: staff.error ? [] : ((staff.data ?? []) as Row[]).map((r) => ({ id: String(r.id), name: String(r.name ?? "").trim() })).filter((s) => s.name),
      staffChoiceOn: !bs.error && bs.data?.allow_customer_staff_choice === true,
      policy,
      maxServicesBooking: resolveMaxServices(bs.data?.max_services_per_booking),
      maxServicesQueue: resolveMaxServices(qs.data?.max_services_per_queue_entry),
    }
  } catch {
    return none
  }
}

/** What the owner's editor needs to build the Orders extras: the menu (so badges, tags and meal deals can point at real dishes) and the two settings the page depends on. */
export interface OrdersEditorFacts {
  products: { id: string; name: string; price: number; category: string | null }[]
  /** order_settings.allow_scheduling: "Let customers schedule an order". "Order for later" needs it. */
  allowScheduling: boolean
  /** The shop has at least one active delivery area. */
  hasDelivery: boolean
}

/** null when the shop doesn't have the Orders module. Never throws. */
export async function loadOrdersEditorFacts(db: Db, tenantId: string): Promise<OrdersEditorFacts | null> {
  try {
    if (!(await isModuleEnabled(tenantId, "orders"))) return null
    const [products, cats, scheduling, areas] = await Promise.all([
      db.from("products").select("id, name, price, category_id").eq("tenant_id", tenantId).eq("status", "active").order("name", { ascending: true }).limit(300),
      db.from("product_categories").select("id, key").eq("tenant_id", tenantId),
      db.from("order_settings").select("allow_scheduling").eq("tenant_id", tenantId).maybeSingle(),
      db.from("order_delivery_areas").select("id").eq("tenant_id", tenantId).eq("is_active", true).limit(1),
    ])
    const keyById = new Map(((cats.data ?? []) as Row[]).map((c) => [String(c.id), String(c.key)] as const))
    return {
      products: ((products.data ?? []) as Row[]).map((p) => ({ id: String(p.id), name: String(p.name), price: Number(p.price) || 0, category: (p.category_id ? keyById.get(String(p.category_id)) : undefined) ?? null })),
      allowScheduling: !scheduling.error && scheduling.data?.allow_scheduling === true,
      hasDelivery: !areas.error && (areas.data ?? []).length > 0,
    }
  } catch {
    return null
  }
}

/** What the owner's editor needs to build the Events extras: the upcoming events (so a line-up entry can be tied to one) and how many past nights have a flyer. */
export interface EventsEditorFacts {
  upcoming: { id: string; name: string; startTime: string }[]
  pastWithPictures: number
}

/** null when the shop doesn't have the Events module. Never throws. */
export async function loadEventsEditorFacts(db: Db, tenantId: string): Promise<EventsEditorFacts | null> {
  try {
    if (!(await isModuleEnabled(tenantId, "events"))) return null
    const ev = await loadEvents(db, tenantId, false)
    return { upcoming: ev.events.map((e) => ({ id: e.id, name: e.name, startTime: e.startTime })), pastWithPictures: ev.pastEvents.length }
  } catch {
    return null
  }
}

/** What the owner's editor needs to build the Shisha extras: every flavour (so a special can be linked to one) and how many hookahs there are. */
export interface ShishaEditorFacts {
  flavours: { id: string; name: string; price: number; available: boolean }[]
  /** Hookahs that can serve customers (not archived, not in maintenance). 0 = the live "busy" badge has nothing to go on. */
  hookahs: number
}

/** null when the shop doesn't have the Shisha module. Never throws. */
export async function loadShishaEditorFacts(db: Db, tenantId: string): Promise<ShishaEditorFacts | null> {
  try {
    if (!(await isModuleEnabled(tenantId, "shisha"))) return null
    const [products, devices] = await Promise.all([
      db.from("shisha_products").select("id, name, price, is_available").eq("tenant_id", tenantId).is("archived_at", null).order("name", { ascending: true }),
      db.from("shisha_devices").select("id, status, archived_at").eq("tenant_id", tenantId),
    ])
    return {
      flavours: ((products.data ?? []) as Row[]).map((p) => ({ id: String(p.id), name: String(p.name), price: Number(p.price) || 0, available: p.is_available === true })),
      hookahs: ((devices.data ?? []) as Row[]).filter((d) => d.archived_at === null && d.status !== "maintenance").length,
    }
  } catch {
    return null
  }
}

/** What the owner's editor needs to build the Booking & Queue extras: the facts above plus every active service and the currency. */
export interface BookingEditorFacts extends BookingFacts {
  services: SiteService[]
  currency: string
}

/** null when the shop has neither the Booking nor the Queue module (nothing to build extras from). Never throws. */
export async function loadBookingEditorFacts(db: Db, tenantId: string): Promise<BookingEditorFacts | null> {
  try {
    const on = (await Promise.all([isModuleEnabled(tenantId, "booking"), isModuleEnabled(tenantId, "queue")])).some(Boolean)
    if (!on) return null
    const [facts, services, settings] = await Promise.all([
      loadBookingFacts(db, tenantId),
      db.from("services").select("id, name, price, duration_minutes").eq("tenant_id", tenantId).eq("active", true).order("name", { ascending: true }),
      db.from("tenant_settings").select("currency").eq("tenant_id", tenantId).maybeSingle(),
    ])
    return {
      ...facts,
      services: ((services.data ?? []) as Row[]).map((r) => ({ id: String(r.id), name: String(r.name), price: Number(r.price) || 0, durationMinutes: Number(r.duration_minutes) || 0 })),
      currency: (settings.data?.currency as string | null) || "ZAR",
    }
  } catch {
    return null
  }
}

async function loadBooking(db: Db, tenantId: string) {
  const [services, hours, canBook, canQueue, facts] = await Promise.all([
    db.from("services").select("id, name, price, duration_minutes").eq("tenant_id", tenantId).eq("active", true).order("name", { ascending: true }),
    db.from("business_hours").select("day_of_week, is_closed, open_time, close_time").eq("tenant_id", tenantId),
    isModuleEnabled(tenantId, "booking"),
    isModuleEnabled(tenantId, "queue"),
    loadBookingFacts(db, tenantId),
  ])
  return {
    staff: facts.staffChoiceOn ? facts.staff : [],
    bookingPolicy: facts.policy,
    maxServices: { booking: facts.maxServicesBooking, queue: facts.maxServicesQueue },
    services: ((services.data ?? []) as Row[]).map((r) => ({ id: String(r.id), name: String(r.name), price: Number(r.price) || 0, durationMinutes: Number(r.duration_minutes) || 0 })),
    businessHours: groupHours((hours.data ?? []) as Row[]),
    canBook,
    canQueue,
  }
}

type TenantRef = { id: string; name: string; slug: string }

/**
 * Lifetime totals for the footer counters. Totals only ever grow, so the page cache can't make them misleading (unlike a live
 * "people waiting" number). Each read is tolerant: a failed read gives null and the footer hides that counter.
 *  - bookings: every booking that was not cancelled (status confirmed or completed).
 *  - queue: every walk-in that was actually served (queue_entries.status = "done").
 */
async function countRows(db: Db, table: "bookings" | "queue_entries", statuses: string[], tenantId: string): Promise<number | null> {
  try {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).in("status", statuses)
    return error || typeof count !== "number" ? null : count
  } catch {
    return null
  }
}

async function loadStats(db: Db, tenantId: string): Promise<{ bookings: number | null; queue: number | null }> {
  const [bookings, queue] = await Promise.all([
    countRows(db, "bookings", ["confirmed", "completed"], tenantId),
    countRows(db, "queue_entries", ["done"], tenantId),
  ])
  return { bookings, queue }
}

/** Everything a template needs, for a known tenant, template and content. Shared by the live page and the draft preview. */
async function buildSite(db: Db, tenant: TenantRef, template: SiteTemplate, rawContent: unknown): Promise<PublishedSite> {
  const tenantId = tenant.id
  const [brandingRes, settingsRes, stats] = await Promise.all([
    db.from("tenant_branding").select("display_name, logo_url, primary_color, remove_powered_by").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_settings").select("currency, timezone, contact_email, contact_phone").eq("tenant_id", tenantId).maybeSingle(),
    template === "booking" ? loadStats(db, tenantId) : Promise.resolve(undefined),
  ])

  const name = (brandingRes.data?.display_name as string | null)?.trim() || tenant.name
  const primary = brandingRes.data?.primary_color as string | null
  // Same rule as the kiosk: the switch must be on AND the plan must still include the module (a tenant that
  // downgrades gets the label back). isModuleEnabled fails closed, which here means the label stays.
  const removePoweredBy = brandingRes.data?.remove_powered_by === true && (await isModuleEnabled(tenantId, "remove_powered_by"))
  const shisha = template === "shisha" ? await loadShisha(db, tenantId) : { menu: [], menuSoldOut: [], areas: [] }
  const ev =
    template === "events"
      ? await loadEvents(db, tenantId, await isModuleEnabled(tenantId, "vvip"))
      : { events: [] as SiteEvent[], packages: [] as SitePackage[], pastEvents: [] as SitePastEvent[] }

  const booking =
    template === "booking"
      ? await loadBooking(db, tenantId)
      : {
          staff: [] as SiteStaff[],
          bookingPolicy: null as SiteBookingPolicy | null,
          maxServices: { booking: 1, queue: 1 },
          services: [] as SiteService[],
          businessHours: [] as { label: string; value: string }[],
          canBook: false,
          canQueue: false,
        }

  const orders =
    template === "orders"
      ? await loadOrders(db, tenantId)
      : { catalogue: [] as SiteCatalogueGroup[], deliveryAreas: [] as SiteDeliveryArea[], orderInfo: null as SiteOrderInfo | null, scheduling: { allow: false, leadMinutes: 30 }, hourRows: [] as HourRow[] }

  const voiceNotes = (booking.canBook || booking.canQueue) && (await resolveVoiceAccess(db, tenantId)).ok

  return {
    voiceNotes,
    template,
    tenantId,
    slug: tenant.slug,
    name,
    logoUrl: (brandingRes.data?.logo_url as string | null) ?? null,
    accent: primary && HEX.test(primary) ? primary : DEFAULT_ACCENT,
    currency: (settingsRes.data?.currency as string | null) || "ZAR",
    timezone: safeTimezone(settingsRes.data?.timezone as string | null),
    content: sanitizeContent(rawContent, name, template),
    canonicalHost: null,
    removePoweredBy,
    email: (settingsRes.data?.contact_email as string | null)?.trim() || null,
    phone: (settingsRes.data?.contact_phone as string | null)?.trim() || null,
    stats,
    ...shisha,
    ...ev,
    businessHours: [],
    ...booking,
    ...orders,
  }
}

/** True when at least one module the template reads is switched on for this tenant. */
async function templateIsOn(tenantId: string, template: SiteTemplate): Promise<boolean> {
  const def = TEMPLATES.find((t) => t.id === template)
  if (!def) return false
  return (await Promise.all(def.modules.map((m) => isModuleEnabled(tenantId, m)))).some(Boolean)
}

/** Own active primary domain (when the Custom domain module is on), else the free address, else null. */
async function canonicalHostFor(db: Db, tenantId: string, slug: string): Promise<string | null> {
  if (await isModuleEnabled(tenantId, "custom_domain")) {
    const { data } = await db.from("tenant_domains").select("domain").eq("tenant_id", tenantId).eq("status", "active").eq("is_primary", true).maybeSingle()
    if (data?.domain) return String(data.domain)
  }
  return freeSiteHost(slug)
}

export async function loadPublishedSite(slug: string): Promise<PublishedSite | null> {
  const db = getSupabaseServerClient()
  if (!db || !slug) return null

  const { data: tenant } = await db.from("tenants").select("id, name, slug").eq("slug", slug).eq("status", "active").maybeSingle()
  if (!tenant) return null
  const tenantId = tenant.id as string

  if (!(await isModuleEnabled(tenantId, "web"))) return null

  const { data: site } = await db
    .from("tenant_sites")
    .select("published, is_published, template, published_template")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (!site?.is_published || !site.published) return null
  const template: SiteTemplate = isTemplate(site.published_template) ? site.published_template : isTemplate(site.template) ? site.template : "shisha"

  // The module behind the published template was switched off: the site goes offline until they publish a template that is on.
  if (!(await templateIsOn(tenantId, template))) return null

  const built = await buildSite(db, { id: tenantId, name: tenant.name as string, slug: tenant.slug as string }, template, site.published)
  return { ...built, canonicalHost: await canonicalHostFor(db, tenantId, built.slug) }
}

/**
 * The owner's saved DRAFT, built exactly like the live page (same template, same live data) so the
 * preview can't differ from what Publish will show. Called only from the permission-checked preview
 * page, with the tenant id taken from the signed-in membership. Null when no draft has been saved.
 */
export async function loadDraftSite(tenantId: string): Promise<PublishedSite | null> {
  const db = getSupabaseServerClient()
  if (!db || !tenantId) return null

  const { data: tenant } = await db.from("tenants").select("id, name, slug").eq("id", tenantId).maybeSingle()
  if (!tenant) return null
  if (!(await isModuleEnabled(tenantId, "web"))) return null

  const { data: site } = await db.from("tenant_sites").select("draft, template").eq("tenant_id", tenantId).maybeSingle()
  if (!site || !isTemplate(site.template)) return null
  if (!(await templateIsOn(tenantId, site.template))) return null

  return buildSite(db, { id: tenantId, name: tenant.name as string, slug: tenant.slug as string }, site.template, site.draft)
}

/**
 * The shop's live facts (name, menu / services / events / catalogue names) for a template, with default
 * text. Used to brief the "Write my website for me" button so the copy is about what the shop really sells.
 * Called only from the permission-checked action, with the tenant id from the signed-in membership.
 */
export async function loadSiteFacts(tenantId: string, template: SiteTemplate): Promise<PublishedSite | null> {
  const db = getSupabaseServerClient()
  if (!db || !tenantId) return null
  const { data: tenant } = await db.from("tenants").select("id, name, slug").eq("id", tenantId).maybeSingle()
  if (!tenant) return null
  return buildSite(db, { id: tenantId, name: tenant.name as string, slug: tenant.slug as string }, template, {})
}
