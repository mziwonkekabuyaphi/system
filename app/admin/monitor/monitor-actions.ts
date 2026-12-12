"use server"

// app/admin/monitor/monitor-actions.ts
//
// ONE read-only Server Action that feeds the tenant Monitor.
// ------------------------------------------------------------------
// WHAT APPEARS is decided here, on the server, never in the browser:
//
//   section is built  =  its module is effectively ON for this shop
//                        (getEffectiveModules: own switch AND parents satisfied)
//                   AND  the signed-in user holds that module's view permission
//
// A shop without Shisha therefore never receives a `shisha` key, and a staff member
// without orders.view never receives order data, even if they open the tab. The tenant
// comes from the user's membership (never from the browser), every query below filters
// by .eq("tenant_id", tenantId) because this runs on the service-role client and RLS is
// not protecting these reads, and nothing here writes.
//
// One section failing (a missing table, a bad row) is reported in `errors` and does not
// take the other sections down.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getTenantPermissions, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { getEffectiveModules } from "@/lib/tenant/effective-modules"
import { getEnabledProducts } from "@/lib/services/plans"
import { loadDisplayContext, loadQueueEntries } from "../admin-data"
import { loadShishaSnapshot } from "../shisha/shisha-data"
import { addDaysKey, dateKeyInTz, startOfDayUtc } from "../tz"
import { MONITOR_SECTION_ORDER } from "./monitor-types"
import type {
  MonitorBooking,
  MonitorEventChoice,
  MonitorEvents,
  MonitorOrders,
  MonitorQueue,
  MonitorResult,
  MonitorScan,
  MonitorSectionKey,
  MonitorShisha,
  MonitorSnapshot,
  MonitorVvip,
  MonitorWallet,
} from "./monitor-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Row = Record<string, unknown>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE = 1000
const HOUR = 3_600_000
/** An event with no end time is treated as running for this long after it starts. */
const OPEN_ENDED_EVENT_HOURS = 12

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)
const money = (n: number): number => Math.round(n * 100) / 100
const minutesSince = (iso: string, now: number): number => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))

/** PostgREST caps one response (1,000 rows), so a total must be read page by page. */
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  cap = 20_000,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; from < cap; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }
  return rows
}

const chunks = <T,>(list: T[], size = 100): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

// ============================================================================
// Entry point
// ============================================================================

const PERMISSIONS: PermissionKey[] = [
  "events.view",
  "tickets.view",
  "tickets.scan",
  "vvip.view",
  "shisha.view",
  "orders.view",
  "bookings.view",
  "queue.view",
  "wallet.view",
]

/** Builds the whole monitor. `eventId` (optional) picks which event the Event and VVIP sections show. */
export async function loadMonitor(eventId?: string | null): Promise<MonitorResult> {
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }

  const { member, granted } = await getTenantPermissions(PERMISSIONS)
  const tenantId = member.tenantId
  const can = (k: PermissionKey) => granted.has(k)

  const [mods, products] = await Promise.all([getEffectiveModules(tenantId), getEnabledProducts(supabase, tenantId)])

  const wanted: Record<MonitorSectionKey, boolean> = {
    events: mods.on("events") && can("events.view"),
    vvip: mods.on("vvip") && can("vvip.view") && can("events.view"),
    shisha: mods.on("shisha") && can("shisha.view"),
    orders: mods.on("orders") && can("orders.view"),
    // Booking and Queue are gated the same way page.tsx gates their tabs (tenant_modules via getEnabledProducts).
    booking: products.booking && can("bookings.view"),
    queue: products.queue && can("queue.view"),
    wallet: mods.on("wallet") && can("wallet.view"),
  }
  const available = MONITOR_SECTION_ORDER.filter((k) => wanted[k])
  if (available.length === 0) {
    return { ok: false, error: "None of your modules have a monitor you can see yet." }
  }

  const now = Date.now()
  const ctx = await loadDisplayContext(supabase, tenantId)
  const { timezone } = ctx
  const todayKey = dateKeyInTz(new Date(now), timezone)
  const dayStart = startOfDayUtc(todayKey, timezone)
  const dayEnd = startOfDayUtc(addDaysKey(todayKey, 1), timezone)

  const [tenantRes, settingsRes] = await Promise.all([
    supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    supabase.from("tenant_settings").select("currency").eq("tenant_id", tenantId).maybeSingle(),
  ])

  const snapshot: MonitorSnapshot = {
    generatedAt: new Date(now).toISOString(),
    tenantName: str((tenantRes.data as Row | null)?.name) ?? "",
    timezone,
    currency: str((settingsRes.data as Row | null)?.currency) ?? "ZAR",
    available,
    errors: {},
  }

  // Events must resolve first: VVIP is scoped to the chosen event.
  let chosenEventId: string | null = null
  if (wanted.events || wanted.vvip) {
    try {
      const events = await loadEvents(supabase, tenantId, eventId ?? null, now, {
        sales: can("tickets.view"),
        scans: can("tickets.view") || can("tickets.scan"),
      })
      chosenEventId = events.event?.id ?? null
      if (wanted.events) snapshot.events = events
    } catch (err) {
      console.error("[monitor] events failed", { tenantId, error: err })
      snapshot.errors.events = "Couldn't load the event."
    }
  }

  const tasks: Array<Promise<void>> = []
  const run = <K extends Exclude<MonitorSectionKey, "events">>(key: K, job: () => Promise<NonNullable<MonitorSnapshot[K]>>) => {
    if (!wanted[key]) return
    tasks.push(
      job().then(
        (value) => {
          ;(snapshot as unknown as Record<string, unknown>)[key] = value
        },
        (err) => {
          console.error(`[monitor] ${key} failed`, { tenantId, error: err })
          snapshot.errors[key] = `Couldn't load ${key}.`
        },
      ),
    )
  }

  run("vvip", () => loadVvip(supabase, tenantId, chosenEventId))
  run("shisha", () => loadShisha(supabase, tenantId))
  run("orders", () => loadOrders(supabase, tenantId, now, dayStart, dayEnd))
  run("queue", () => loadQueue(supabase, tenantId, ctx, now))
  run("booking", () => loadBookings(supabase, tenantId, now, dayStart, dayEnd))
  run("wallet", () => loadWallet(supabase, tenantId, dayStart, dayEnd))
  await Promise.all(tasks)

  return { ok: true, snapshot }
}

// ============================================================================
// Events (one selected event)
// ============================================================================

async function loadEvents(
  supabase: ServerClient,
  tenantId: string,
  requestedId: string | null,
  now: number,
  allow: { sales: boolean; scans: boolean },
): Promise<MonitorEvents> {
  const since = new Date(now - 48 * HOUR).toISOString()
  const { data, error } = await supabase
    .from("events")
    .select("id, name, location, start_time, end_time, status")
    .eq("tenant_id", tenantId)
    .in("status", ["active", "ended"])
    .gte("start_time", since)
    .order("start_time", { ascending: true })
    .limit(20)
  if (error) throw new Error(error.message)
  let rows = (data ?? []) as Row[]

  // An explicitly requested event outside that window (an older one) is still viewable.
  if (requestedId && UUID_RE.test(requestedId) && !rows.some((r) => r.id === requestedId)) {
    const { data: one } = await supabase
      .from("events")
      .select("id, name, location, start_time, end_time, status")
      .eq("tenant_id", tenantId)
      .eq("id", requestedId)
      .maybeSingle()
    if (one) rows = [...rows, one as Row]
  }

  const choices: MonitorEventChoice[] = rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    startTime: String(r.start_time),
    status: String(r.status),
  }))

  const endOf = (r: Row): number =>
    r.end_time ? new Date(String(r.end_time)).getTime() : new Date(String(r.start_time)).getTime() + OPEN_ENDED_EVENT_HOURS * HOUR
  const startOf = (r: Row): number => new Date(String(r.start_time)).getTime()

  // Default pick: what is running now, else the next one up, else the most recent one.
  let picked: Row | undefined = requestedId ? rows.find((r) => r.id === requestedId) : undefined
  if (!picked) picked = [...rows].reverse().find((r) => startOf(r) <= now && now <= endOf(r))
  if (!picked) picked = rows.find((r) => startOf(r) > now)
  if (!picked) picked = rows[rows.length - 1]

  const empty: MonitorEvents = {
    choices,
    event: null,
    tiers: [],
    sold: 0,
    capacity: 0,
    admitted: 0,
    failedScans: 0,
    scansLast15Min: 0,
    lastScanAt: null,
    gross: allow.sales ? 0 : null,
    refunded: allow.sales ? 0 : null,
    recentScans: allow.scans ? [] : null,
  }
  if (!picked) return empty

  const id = String(picked.id)
  const fifteenAgo = new Date(now - 15 * 60_000).toISOString()

  const [tiersRes, admittedRes, failedRes, recent15Res, scansRes, orders] = await Promise.all([
    supabase
      .from("event_ticket_types")
      .select("id, name, price, capacity, sold, is_active, sort_order")
      .eq("tenant_id", tenantId)
      .eq("event_id", id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("event_tickets")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("event_id", id)
      .in("status", ["issued", "used"])
      .gt("entries_used", 0),
    supabase.from("event_scans").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("event_id", id).neq("result", "valid"),
    supabase
      .from("event_scans")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("event_id", id)
      .eq("result", "valid")
      .gte("scanned_at", fifteenAgo),
    allow.scans
      ? supabase
          .from("event_scans")
          .select("id, ticket_number, result, gate, scanned_at")
          .eq("tenant_id", tenantId)
          .eq("event_id", id)
          .order("scanned_at", { ascending: false })
          .limit(12)
      : Promise.resolve({ data: null, error: null }),
    allow.sales
      ? fetchAll<{ total: number | string; refunded_total: number | string }>((a, b) =>
          supabase.from("event_orders").select("total, refunded_total").eq("tenant_id", tenantId).eq("event_id", id).order("id").range(a, b),
        )
      : Promise.resolve(null),
  ])
  if (tiersRes.error) throw new Error(tiersRes.error.message)
  if (scansRes.error) throw new Error(scansRes.error.message)

  const tiers = ((tiersRes.data ?? []) as Row[]).map((t) => ({
    id: String(t.id),
    name: String(t.name),
    price: num(t.price),
    capacity: num(t.capacity),
    sold: num(t.sold),
    isActive: t.is_active !== false,
  }))

  const recentScans: MonitorScan[] | null = allow.scans
    ? ((scansRes.data ?? []) as Row[]).map((s) => ({
        id: String(s.id),
        ticketNumber: str(s.ticket_number),
        result: s.result as MonitorScan["result"],
        gate: str(s.gate),
        scannedAt: String(s.scanned_at),
      }))
    : null

  return {
    choices,
    event: {
      id,
      name: String(picked.name),
      location: str(picked.location),
      startTime: String(picked.start_time),
      endTime: str(picked.end_time),
      status: String(picked.status),
    },
    tiers,
    sold: tiers.reduce((n, t) => n + t.sold, 0),
    capacity: tiers.filter((t) => t.isActive).reduce((n, t) => n + t.capacity, 0),
    admitted: admittedRes.count ?? 0,
    failedScans: failedRes.count ?? 0,
    scansLast15Min: recent15Res.count ?? 0,
    lastScanAt: recentScans?.[0]?.scannedAt ?? null,
    gross: orders ? money(orders.reduce((n, o) => n + num(o.total), 0)) : null,
    refunded: orders ? money(orders.reduce((n, o) => n + num(o.refunded_total), 0)) : null,
    recentScans,
  }
}

// ============================================================================
// VVIP (scoped to the selected event)
// ============================================================================

const OPEN_VVIP = ["confirmed", "checked_in", "seated"] as const

async function loadVvip(supabase: ServerClient, tenantId: string, eventId: string | null): Promise<MonitorVvip> {
  const none: MonitorVvip = { tablesTotal: 0, tablesBooked: 0, confirmed: 0, checkedIn: 0, seated: 0, tabOutstanding: 0, rows: [] }
  if (!eventId) return none

  const pkgRes = await supabase
    .from("vvip_packages")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("event_id", eventId)
    .neq("status", "archived")
  if (pkgRes.error) throw new Error(pkgRes.error.message)
  const packages = (pkgRes.data ?? []) as Row[]
  if (packages.length === 0) return none
  const packageIds = packages.map((p) => String(p.id))
  const packageName = new Map(packages.map((p) => [String(p.id), String(p.name)]))

  const [tablesRes, bookingsRes] = await Promise.all([
    supabase.from("vvip_tables").select("id, label").eq("tenant_id", tenantId).in("package_id", packageIds),
    supabase
      .from("vvip_bookings")
      .select("id, package_id, table_id, customer_id, status, tab_balance")
      .eq("tenant_id", tenantId)
      .in("package_id", packageIds)
      .in("status", [...OPEN_VVIP, "completed"])
      .limit(2000),
  ])
  if (tablesRes.error) throw new Error(tablesRes.error.message)
  if (bookingsRes.error) throw new Error(bookingsRes.error.message)

  const tables = (tablesRes.data ?? []) as Row[]
  const tableLabel = new Map(tables.map((t) => [String(t.id), String(t.label)]))
  const bookings = (bookingsRes.data ?? []) as Row[]
  const open = bookings.filter((b) => (OPEN_VVIP as readonly string[]).includes(String(b.status)))

  // Names, for the open bookings only.
  const customerIds = [...new Set(open.map((b) => str(b.customer_id)).filter((v): v is string => !!v))]
  const names = new Map<string, string | null>()
  for (const part of chunks(customerIds)) {
    const { data, error } = await supabase.from("tenant_customers").select("id, full_name").eq("tenant_id", tenantId).in("id", part)
    if (error) throw new Error(error.message)
    for (const c of (data ?? []) as Row[]) names.set(String(c.id), str(c.full_name))
  }

  // A table counts as booked while its booking is neither cancelled nor a no-show (same rule as the VVIP admin).
  const bookedTableIds = new Set(bookings.map((b) => str(b.table_id)).filter((v): v is string => !!v))
  const count = (s: string) => open.filter((b) => b.status === s).length
  const rank = { seated: 0, checked_in: 1, confirmed: 2 } as const

  return {
    tablesTotal: tables.length,
    tablesBooked: bookedTableIds.size,
    confirmed: count("confirmed"),
    checkedIn: count("checked_in"),
    seated: count("seated"),
    tabOutstanding: money(open.reduce((n, b) => n + num(b.tab_balance), 0)),
    rows: open
      .map((b) => ({
        id: String(b.id),
        tableLabel: b.table_id ? (tableLabel.get(String(b.table_id)) ?? null) : null,
        packageName: packageName.get(String(b.package_id)) ?? "Package",
        customerName: b.customer_id ? (names.get(String(b.customer_id)) ?? null) : null,
        status: b.status as MonitorVvip["rows"][number]["status"],
        tabBalance: num(b.tab_balance),
      }))
      .sort((a, b) => rank[a.status] - rank[b.status] || (a.tableLabel ?? "").localeCompare(b.tableLabel ?? "", undefined, { numeric: true }))
      .slice(0, 14),
  }
}

// ============================================================================
// Shisha (venue-wide) - reuses the admin's own snapshot loader
// ============================================================================

async function loadShisha(supabase: ServerClient, tenantId: string): Promise<MonitorShisha> {
  const snap = await loadShishaSnapshot(supabase, tenantId, { includeUsage: false })
  const liveDeviceIds = new Set(snap.sessions.map((s) => s.deviceId).filter((v): v is string => !!v))
  return {
    devicesTotal: snap.devices.length,
    devicesInUse: snap.devices.filter((d) => liveDeviceIds.has(d.id)).length,
    devicesMaintenance: snap.devices.filter((d) => d.status === "maintenance" && !liveDeviceIds.has(d.id)).length,
    requestsWaiting: snap.requests.filter((r) => r.status === "pending").length,
    requestsOpen: snap.requests.length,
    todaySessions: snap.today.sessions,
    todayRevenue: snap.today.revenue,
    refillThresholdMinutes: snap.settings.refillThresholdMinutes,
    sessions: snap.sessions.map((s) => ({
      id: s.id,
      deviceCode: s.deviceCode,
      flavourName: s.flavourName,
      stationName: s.stationName,
      customerName: s.customerName,
      lastRefillTime: s.lastRefillTime,
      remainingSeconds: s.remainingSeconds,
      paused: s.paused,
    })),
  }
}

// ============================================================================
// Orders (venue-wide)
// ============================================================================

/** Open = something staff still have to do or deliver. "pending" (card checkout not paid yet) is not an order yet. */
const OPEN_ORDER_STATUSES = ["awaiting_acceptance", "scheduled", "placed", "preparing", "ready", "out_for_delivery"]
const WAITING_ORDER_STATUSES = new Set(["awaiting_acceptance", "placed"])

async function loadOrders(supabase: ServerClient, tenantId: string, now: number, dayStart: Date, dayEnd: Date): Promise<MonitorOrders> {
  const [openRes, todayRes] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, status, fulfilment, total_amount, customer_name, table_label, created_at, scheduled_for")
      .eq("tenant_id", tenantId)
      .in("status", OPEN_ORDER_STATUSES)
      .order("created_at", { ascending: true })
      .limit(300),
    supabase
      .from("orders")
      .select("status, total_amount")
      .eq("tenant_id", tenantId)
      .gte("created_at", dayStart.toISOString())
      .lt("created_at", dayEnd.toISOString())
      .not("status", "in", "(pending,cancelled)")
      .limit(5000),
  ])
  if (openRes.error) throw new Error(openRes.error.message)
  if (todayRes.error) throw new Error(todayRes.error.message)

  const open = (openRes.data ?? []) as Row[]
  const byStatus: Record<string, number> = {}
  for (const o of open) byStatus[String(o.status)] = (byStatus[String(o.status)] ?? 0) + 1
  const waiting = open.filter((o) => WAITING_ORDER_STATUSES.has(String(o.status)))
  const today = (todayRes.data ?? []) as Row[]

  return {
    byStatus,
    open: open.length,
    oldestWaitingMinutes: waiting.length ? minutesSince(String(waiting[0].created_at), now) : null,
    todayCount: today.length,
    todayValue: money(today.reduce((n, o) => n + num(o.total_amount), 0)),
    rows: open.slice(0, 12).map((o) => ({
      id: String(o.id),
      orderNumber: String(o.order_number ?? ""),
      status: String(o.status),
      fulfilment: String(o.fulfilment ?? "collection"),
      customerName: str(o.customer_name),
      tableLabel: str(o.table_label),
      total: num(o.total_amount),
      createdAt: String(o.created_at),
      scheduledFor: str(o.scheduled_for),
    })),
  }
}

// ============================================================================
// Queue + Appointments (venue-wide)
// ============================================================================

async function loadQueue(
  supabase: ServerClient,
  tenantId: string,
  ctx: Awaited<ReturnType<typeof loadDisplayContext>>,
  now: number,
): Promise<MonitorQueue> {
  const entries = await loadQueueEntries(supabase, tenantId, ctx)
  const live = entries.filter((e) => e.status === "waiting" || e.status === "called")
  const waiting = live.filter((e) => e.status === "waiting")
  return {
    waiting: waiting.length,
    called: live.length - waiting.length,
    doneToday: entries.filter((e) => e.status === "done").length,
    longestWaitMinutes: waiting.length ? Math.max(...waiting.map((e) => minutesSince(e.joinedAt, now))) : null,
    rows: [...live]
      // Called first (they are at the front), then by place in line, falling back to join time.
      .sort((a, b) => (a.status === b.status ? (a.position ?? 1e9) - (b.position ?? 1e9) || a.joinedAt.localeCompare(b.joinedAt) : a.status === "called" ? -1 : 1))
      .slice(0, 12)
      .map((e) => ({
        id: e.id,
        label: e.ticketLabel ?? e.bookingTicketLabel ?? e.bookingReference ?? "—",
        status: e.status as "waiting" | "called",
        customerName: e.customerName,
        serviceName: e.serviceName,
        joinedAt: e.joinedAt,
      })),
  }
}

async function loadBookings(supabase: ServerClient, tenantId: string, now: number, dayStart: Date, dayEnd: Date): Promise<MonitorBooking> {
  const { data, error } = await supabase
    .from("bookings")
    .select(
      `id, start_time, status,
       services!bookings_service_id_fkey ( name ),
       staff ( name ),
       tenant_customers ( full_name )`,
    )
    .eq("tenant_id", tenantId)
    .gte("start_time", dayStart.toISOString())
    .lt("start_time", dayEnd.toISOString())
    .order("start_time", { ascending: true })
    .limit(500)
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as unknown as Array<Row & { services?: Row | Row[] | null; staff?: Row | Row[] | null; tenant_customers?: Row | Row[] | null }>
  const one = (v: Row | Row[] | null | undefined): Row | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
  const kept = rows.filter((b) => b.status !== "cancelled")
  const upcoming = kept.filter((b) => b.status === "confirmed" && new Date(String(b.start_time)).getTime() >= now)

  return {
    total: kept.length,
    upcoming: upcoming.length,
    completed: rows.filter((b) => b.status === "completed").length,
    needsAttention: rows.filter((b) => b.status === "awaiting_payment" || b.status === "pending_approval").length,
    cancelled: rows.length - kept.length,
    rows: upcoming.slice(0, 10).map((b) => ({
      id: String(b.id),
      startTime: String(b.start_time),
      status: String(b.status),
      customerName: str(one(b.tenant_customers)?.full_name),
      serviceName: str(one(b.services)?.name) ?? "Service",
      staffName: str(one(b.staff)?.name) ?? "Unassigned",
    })),
  }
}

// ============================================================================
// Passport wallet (venue-wide)
// ============================================================================

async function loadWallet(supabase: ServerClient, tenantId: string, dayStart: Date, dayEnd: Date): Promise<MonitorWallet> {
  const [walletsRes, todayRes, recentRes] = await Promise.all([
    supabase.from("wallets").select("balance").eq("tenant_id", tenantId).limit(20000),
    supabase
      .from("wallet_ledger")
      .select("direction, entry_type, amount")
      .eq("tenant_id", tenantId)
      .gte("created_at", dayStart.toISOString())
      .lt("created_at", dayEnd.toISOString())
      .limit(20000),
    supabase
      .from("wallet_ledger")
      .select("id, wallet_id, direction, entry_type, amount, description, created_at")
      .eq("tenant_id", tenantId)
      .order("seq", { ascending: false })
      .limit(10),
  ])
  if (walletsRes.error) throw new Error(walletsRes.error.message)
  if (todayRes.error) throw new Error(todayRes.error.message)
  if (recentRes.error) throw new Error(recentRes.error.message)

  // Same definitions as the Passport overview: top-ups are credit/topup, spend is debit/purchase.
  let loaded = 0
  let spent = 0
  for (const r of (todayRes.data ?? []) as Row[]) {
    if (r.entry_type === "topup" && r.direction === "credit") loaded += num(r.amount)
    else if (r.entry_type === "purchase" && r.direction === "debit") spent += num(r.amount)
  }

  const recent = (recentRes.data ?? []) as Row[]
  const walletIds = [...new Set(recent.map((r) => String(r.wallet_id)))]
  const customerByWallet = new Map<string, string>()
  if (walletIds.length) {
    const { data: wRows } = await supabase.from("wallets").select("id, customer_id").eq("tenant_id", tenantId).in("id", walletIds)
    const customerIds = [...new Set(((wRows ?? []) as Row[]).map((w) => String(w.customer_id)))]
    const { data: cRows } = customerIds.length
      ? await supabase.from("tenant_customers").select("id, full_name, phone").eq("tenant_id", tenantId).in("id", customerIds)
      : { data: [] as Row[] }
    const nameById = new Map(((cRows ?? []) as Row[]).map((c) => [String(c.id), str(c.full_name)?.trim() || str(c.phone) || "Customer"]))
    for (const w of (wRows ?? []) as Row[]) customerByWallet.set(String(w.id), nameById.get(String(w.customer_id)) ?? "Customer")
  }

  return {
    loadedToday: money(loaded),
    spentToday: money(spent),
    inWallets: money(((walletsRes.data ?? []) as Row[]).reduce((n, w) => n + num(w.balance), 0)),
    rows: recent.map((r) => ({
      id: String(r.id),
      customerName: customerByWallet.get(String(r.wallet_id)) ?? "Customer",
      direction: r.direction === "debit" ? "debit" : "credit",
      entryType: String(r.entry_type),
      amount: num(r.amount),
      description: str(r.description),
      createdAt: String(r.created_at),
    })),
  }
}
