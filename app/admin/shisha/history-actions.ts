// app/admin/shisha/history-actions.ts
"use server"

/**
 * Server Actions for Shisha > History & close-out: past sessions (with filters and a CSV export) and the
 * end-of-day report with the cash count.
 *
 * Same guard as ./actions.ts: the signed-in person must hold the permission for THEIR tenant (tenantId
 * comes from the membership, never from the client) and the Shisha module must be on. Reading needs
 * shisha.view; saving the cash count needs shisha.operate. Every query is scoped with .eq("tenant_id", ...)
 * because these run on the service-role client, so that filter is the real guard.
 *
 * "Day" everywhere here means the shop's BUSINESS day: it starts at shisha_settings.business_day_start_hour
 * (shop time), so a session at 1am belongs to the night before. A session belongs to the day it STARTED.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"
import { loadDisplayContext } from "../admin-data"
import { businessDayWindow, currentBusinessDayKey, loadShishaSettings } from "./shisha-data"
import {
  HISTORY_MAX_DAYS,
  HISTORY_MAX_ROWS,
  HISTORY_PAGE_SIZE,
  type DayClose,
  type DayFlavourLine,
  type FlavourProfitLine,
  type FlavourProfitReport,
  type DayPaymentLine,
  type DayReport,
  type DayTipStaffLine,
  type HistoryFilters,
  type HistoryPage,
  type HistoryRow,
  type HistoryStatusFilter,
  type HistoryTotals,
} from "./shisha-history-types"
import { PAYMENT_METHODS, SHISHA_LIVE_STATUSES } from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { supabase: ServerClient; tenantId: string; actorId: string | null }
type Scoped = ({ ok: true } & Ctx) | { ok: false; error: string }
type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function memberUserId(member: unknown): string | null {
  const m = (member ?? {}) as Record<string, unknown>
  for (const key of ["userId", "profileId", "user_id", "profile_id"]) {
    const v = m[key]
    if (typeof v === "string" && UUID_RE.test(v)) return v
  }
  return null
}

async function scoped(permission: PermissionKey): Promise<Scoped> {
  const check = await requireTenantPermission(permission)
  if (!check.ok) return { ok: false, error: check.error }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return { ok: false, error: "Shisha isn't switched on for your business." }
  }
  return { ok: true, supabase, tenantId, actorId: memberUserId(check.member) }
}

const round2 = (n: number): number => Math.round(n * 100) / 100
const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** A real calendar day string, or null. */
function validDay(day: unknown): string | null {
  if (typeof day !== "string" || !DAY_RE.test(day)) return null
  const d = new Date(`${day}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day ? null : day
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** Names for staff user ids (profiles.full_name), or for a Workforce record id (someone who served from a
 *  staff phone and has no login). Best effort: missing names just show as "Unassigned". */
async function staffNames(ctx: Ctx, ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => typeof id === "string" && UUID_RE.test(id)))]
  const names = new Map<string, string>()
  if (unique.length === 0) return names
  const { data } = await ctx.supabase.from("profiles").select("id, full_name").in("id", unique)
  for (const p of (data ?? []) as Array<{ id: string; full_name: string | null }>) {
    const full = p.full_name?.trim()
    if (full) names.set(p.id, full)
  }
  const rest = unique.filter((id) => !names.has(id))
  if (rest.length === 0) return names
  const { data: people } = await ctx.supabase.from("staff").select("id, name").eq("tenant_id", ctx.tenantId).in("id", rest)
  for (const p of (people ?? []) as Array<{ id: string; name: string | null }>) {
    const full = p.name?.trim()
    if (full) names.set(p.id, full)
  }
  return names
}

// ============================================================================
// History
// ============================================================================

const SESSION_COLUMNS =
  "id, customer_id, customer_phone, device_id, product_id, location_id, start_time, ended_at, status, refill_count, refill_total, total_amount, tip_amount, tip_payment_method, tip_staff_id, payment_method"

interface SessionRow {
  id: string
  customer_id: string | null
  customer_phone: string | null
  device_id: string | null
  product_id: string | null
  location_id: string | null
  start_time: string
  ended_at: string | null
  status: string
  refill_count: number | null
  refill_total: number | string | null
  total_amount: number | string | null
  tip_amount: number | string | null
  tip_payment_method: string | null
  tip_staff_id: string | null
  payment_method: string | null
}

/** Cleans the filters from the screen. Anything odd is dropped rather than trusted. */
function cleanFilters(raw: HistoryFilters): Result<{ filters: HistoryFilters }> {
  const fromDay = validDay(raw?.fromDay)
  const toDay = validDay(raw?.toDay)
  if (!fromDay || !toDay) return { ok: false, error: "Pick a valid date range." }
  if (toDay < fromDay) return { ok: false, error: "The end date is before the start date." }
  if (daysBetween(fromDay, toDay) + 1 > HISTORY_MAX_DAYS) {
    return { ok: false, error: `Pick a range of at most ${HISTORY_MAX_DAYS} days.` }
  }
  const methods = new Set<string>([...PAYMENT_METHODS.map((m) => m.value), "tab", "none", ""])
  const status: HistoryStatusFilter = raw.status === "completed" || raw.status === "live" ? raw.status : "all"
  return {
    ok: true,
    filters: {
      fromDay,
      toDay,
      productId: UUID_RE.test(raw.productId ?? "") ? raw.productId : "",
      stationId: UUID_RE.test(raw.stationId ?? "") ? raw.stationId : "",
      paymentMethod: methods.has(raw.paymentMethod ?? "") ? raw.paymentMethod : "",
      status,
      search: typeof raw.search === "string" ? raw.search.trim().slice(0, 60) : "",
    },
  }
}

/**
 * Builds the filtered query. Returns null when a name search matched nobody (so the result is empty and
 * no query is needed). `build` is called fresh each time because a Supabase query is single-use.
 */
async function filteredQuery(
  ctx: Ctx,
  filters: HistoryFilters,
  timezone: string,
  startHour: number,
): Promise<null | ((columns: string, opts?: { count?: boolean }) => any)> {
  const from = businessDayWindow(filters.fromDay, timezone, startHour).startIso
  const to = businessDayWindow(filters.toDay, timezone, startHour).endIso

  // Search: digits = a phone number (part of it); anything else = a customer name.
  let customerIds: string[] | null = null
  let phoneLike: string | null = null
  const term = filters.search
  if (term) {
    const digits = term.replace(/\D/g, "")
    if (digits.length >= 3 && digits.length >= term.replace(/\s/g, "").length - 1) {
      phoneLike = digits
    } else {
      // Strip characters that mean something to LIKE patterns.
      const safe = term.replace(/[%_,()\\]/g, " ").trim()
      const { data } = await ctx.supabase
        .from("tenant_customers")
        .select("id")
        .eq("tenant_id", ctx.tenantId)
        .ilike("full_name", `%${safe}%`)
        .limit(200)
      customerIds = ((data ?? []) as Array<{ id: string }>).map((c) => c.id)
      if (customerIds.length === 0) return null
    }
  }

  return (columns, opts) => {
    let q: any = ctx.supabase
      .from("shisha_sessions")
      .select(columns, opts?.count ? { count: "exact" } : undefined)
      .eq("tenant_id", ctx.tenantId)
      .gte("start_time", from)
      .lt("start_time", to)
    if (filters.productId) q = q.eq("product_id", filters.productId)
    if (filters.stationId) q = q.eq("location_id", filters.stationId)
    if (filters.paymentMethod === "none") q = q.is("payment_method", null)
    else if (filters.paymentMethod) q = q.eq("payment_method", filters.paymentMethod)
    if (filters.status === "completed") q = q.eq("status", "completed")
    else if (filters.status === "live") q = q.in("status", SHISHA_LIVE_STATUSES)
    if (phoneLike) q = q.ilike("customer_phone", `%${phoneLike}%`)
    if (customerIds) q = q.in("customer_id", customerIds)
    return q
  }
}

/** Turns session rows into screen rows (names looked up once for the whole batch). */
async function toHistoryRows(ctx: Ctx, rows: SessionRow[]): Promise<HistoryRow[]> {
  const customerIds = [...new Set(rows.map((r) => r.customer_id).filter((id): id is string => Boolean(id)))]
  const [products, devices, stations, customers, staff] = await Promise.all([
    ctx.supabase.from("shisha_products").select("id, name").eq("tenant_id", ctx.tenantId),
    ctx.supabase.from("shisha_devices").select("id, device_code").eq("tenant_id", ctx.tenantId),
    ctx.supabase.from("shisha_locations").select("id, name").eq("tenant_id", ctx.tenantId),
    customerIds.length > 0
      ? ctx.supabase.from("tenant_customers").select("id, full_name").eq("tenant_id", ctx.tenantId).in("id", customerIds)
      : Promise.resolve({ data: [] as unknown[] }),
    staffNames(ctx, rows.map((r) => r.tip_staff_id)),
  ])
  const productName = new Map(((products.data ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]))
  const deviceCode = new Map(((devices.data ?? []) as Array<{ id: string; device_code: string }>).map((d) => [d.id, d.device_code]))
  const stationName = new Map(((stations.data ?? []) as Array<{ id: string; name: string }>).map((s) => [s.id, s.name]))
  const customerName = new Map(
    ((customers.data ?? []) as Array<{ id: string; full_name: string | null }>).map((c) => [c.id, c.full_name]),
  )

  return rows.map((r) => ({
    id: r.id,
    startedAt: r.start_time,
    endedAt: r.ended_at,
    status: r.status,
    customerName: r.customer_id ? (customerName.get(r.customer_id) ?? null) : null,
    customerPhone: r.customer_phone,
    flavourName: (r.product_id && productName.get(r.product_id)) || "No flavour",
    deviceCode: (r.device_id && deviceCode.get(r.device_id)) || "No device",
    stationName: (r.location_id && stationName.get(r.location_id)) || null,
    refillCount: r.refill_count ?? 0,
    refillTotal: num(r.refill_total),
    total: num(r.total_amount),
    tip: num(r.tip_amount),
    tipMethod: r.tip_payment_method,
    tipStaffName: r.tip_staff_id ? (staff.get(r.tip_staff_id) ?? null) : null,
    paymentMethod: r.payment_method,
  }))
}

export async function loadShishaHistory(rawFilters: HistoryFilters, page: number): Promise<Result<{ data: HistoryPage }>> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s
  const cleaned = cleanFilters(rawFilters)
  if (!cleaned.ok) return cleaned
  const filters = cleaned.filters

  const [{ timezone }, settings, currencyRes] = await Promise.all([
    loadDisplayContext(s.supabase, s.tenantId),
    loadShishaSettings(s.supabase, s.tenantId),
    s.supabase.from("tenant_settings").select("currency").eq("tenant_id", s.tenantId).maybeSingle(),
  ])
  const currency = (currencyRes.data as { currency?: string } | null)?.currency || "ZAR"
  const pageNumber = Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1

  const empty: HistoryPage = {
    rows: [],
    page: 1,
    pageSize: HISTORY_PAGE_SIZE,
    matching: 0,
    totals: { sessions: 0, completed: 0, refills: 0, revenue: 0, tips: 0 },
    totalsTruncated: false,
    timezone,
    currency,
  }

  const build = await filteredQuery(s, filters, timezone, settings.businessDayStartHour)
  if (!build) return { ok: true, data: empty }

  const fromIdx = (pageNumber - 1) * HISTORY_PAGE_SIZE
  const [pageRes, totalsRes] = await Promise.all([
    build(SESSION_COLUMNS, { count: true })
      .order("start_time", { ascending: false })
      .range(fromIdx, fromIdx + HISTORY_PAGE_SIZE - 1),
    build("status, total_amount, tip_amount, refill_count")
      .order("start_time", { ascending: false })
      .limit(HISTORY_MAX_ROWS),
  ])
  if (pageRes.error) return { ok: false, error: "Couldn't load the history. Please try again." }
  if (totalsRes.error) return { ok: false, error: "Couldn't load the history totals. Please try again." }

  const matching: number = pageRes.count ?? 0
  const totalRows = (totalsRes.data ?? []) as Array<{
    status: string
    total_amount: number | string | null
    tip_amount: number | string | null
    refill_count: number | null
  }>
  const totals: HistoryTotals = { sessions: matching, completed: 0, refills: 0, revenue: 0, tips: 0 }
  for (const r of totalRows) {
    totals.refills += r.refill_count ?? 0
    totals.tips += num(r.tip_amount)
    if (r.status === "completed") {
      totals.completed += 1
      totals.revenue += num(r.total_amount)
    }
  }
  totals.revenue = round2(totals.revenue)
  totals.tips = round2(totals.tips)

  const rows = await toHistoryRows(s, (pageRes.data ?? []) as SessionRow[])
  return {
    ok: true,
    data: {
      rows,
      page: pageNumber,
      pageSize: HISTORY_PAGE_SIZE,
      matching,
      totals,
      totalsTruncated: matching > HISTORY_MAX_ROWS,
      timezone,
      currency,
    },
  }
}

// ---- CSV ---------------------------------------------------------------------

/** One CSV cell. Text that starts with = + - @ is prefixed with ' so a spreadsheet never runs it as a formula
 *  (customer names and phone numbers are typed by other people). */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ""
  let text = String(value)
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const money = (n: number): string => n.toFixed(2)

export async function exportShishaHistoryCsv(
  rawFilters: HistoryFilters,
): Promise<Result<{ csv: string; filename: string; rows: number; truncated: boolean }>> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s
  const cleaned = cleanFilters(rawFilters)
  if (!cleaned.ok) return cleaned
  const filters = cleaned.filters

  const [{ timezone }, settings] = await Promise.all([
    loadDisplayContext(s.supabase, s.tenantId),
    loadShishaSettings(s.supabase, s.tenantId),
  ])
  const build = await filteredQuery(s, filters, timezone, settings.businessDayStartHour)
  const sessionRows: SessionRow[] = []
  if (build) {
    const { data, error } = await build(SESSION_COLUMNS)
      .order("start_time", { ascending: true })
      .limit(HISTORY_MAX_ROWS + 1)
    if (error) return { ok: false, error: "Couldn't build the export. Please try again." }
    sessionRows.push(...((data ?? []) as SessionRow[]))
  }
  const truncated = sessionRows.length > HISTORY_MAX_ROWS
  if (truncated) sessionRows.length = HISTORY_MAX_ROWS

  const rows = await toHistoryRows(s, sessionRows)
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: timezone })
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false })

  const header = [
    "Date",
    "Start",
    "End",
    "Status",
    "Customer",
    "Phone",
    "Flavour",
    "Hookah",
    "Station",
    "Refills",
    "Refill total",
    "Session total",
    "Tip",
    "Tip paid by",
    "Tip credited to",
    "Paid by",
  ]
  const lines = [header.map(csvCell).join(",")]
  for (const r of rows) {
    lines.push(
      [
        date(r.startedAt),
        time(r.startedAt),
        r.endedAt ? time(r.endedAt) : "",
        r.status,
        r.customerName,
        r.customerPhone,
        r.flavourName,
        r.deviceCode,
        r.stationName,
        r.refillCount,
        money(r.refillTotal),
        money(r.total),
        money(r.tip),
        r.tip > 0 ? r.tipMethod : "",
        r.tip > 0 ? r.tipStaffName : "",
        r.paymentMethod,
      ]
        .map((v) => csvCell(v))
        .join(","),
    )
  }
  // The BOM makes Excel read the file as UTF-8 (names with accents, emoji in flavour names).
  return {
    ok: true,
    csv: `\uFEFF${lines.join("\r\n")}\r\n`,
    filename: `shisha-sessions-${filters.fromDay}-to-${filters.toDay}.csv`,
    rows: rows.length,
    truncated,
  }
}

// ============================================================================
// End-of-day report
// ============================================================================

interface DayData {
  report: DayReport
}

/** Hour of day (0-23) of an instant on the shop's wall clock. */
function hourInTz(iso: string, timezone: string): number {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)),
  )
  return Number.isFinite(h) ? h % 24 : 0
}

async function computeDay(ctx: Ctx, day: string): Promise<Result<DayData>> {
  const [{ timezone }, settings, currencyRes] = await Promise.all([
    loadDisplayContext(ctx.supabase, ctx.tenantId),
    loadShishaSettings(ctx.supabase, ctx.tenantId),
    ctx.supabase.from("tenant_settings").select("currency").eq("tenant_id", ctx.tenantId).maybeSingle(),
  ])
  const startHour = settings.businessDayStartHour
  const currency = (currencyRes.data as { currency?: string } | null)?.currency || "ZAR"
  const { startIso, endIso } = businessDayWindow(day, timezone, startHour)

  const [sessionsRes, productsRes, coalRes, closeRes] = await Promise.all([
    ctx.supabase
      .from("shisha_sessions")
      .select(SESSION_COLUMNS)
      .eq("tenant_id", ctx.tenantId)
      .gte("start_time", startIso)
      .lt("start_time", endIso)
      .order("start_time", { ascending: true })
      .limit(HISTORY_MAX_ROWS),
    ctx.supabase.from("shisha_products").select("id, name").eq("tenant_id", ctx.tenantId),
    ctx.supabase
      .from("shisha_coal_ledger")
      .select("quantity, kind")
      .eq("tenant_id", ctx.tenantId)
      .in("kind", ["session", "refill"])
      .gte("occurred_at", startIso)
      .lt("occurred_at", endIso)
      .limit(HISTORY_MAX_ROWS),
    ctx.supabase
      .from("shisha_day_closes")
      .select("counted_cash, expected_cash, note, closed_by, closed_at")
      .eq("tenant_id", ctx.tenantId)
      .eq("day", day)
      .maybeSingle(),
  ])
  if (sessionsRes.error) return { ok: false, error: "Couldn't load that day. Please try again." }

  const sessions = (sessionsRes.data ?? []) as SessionRow[]
  const productName = new Map(((productsRes.data ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]))
  const names = await staffNames(ctx, [...sessions.map((r) => r.tip_staff_id), (closeRes.data as { closed_by?: string } | null)?.closed_by])

  const completed = sessions.filter((r) => r.status === "completed")
  const open = sessions.filter((r) => r.status !== "completed" && SHISHA_LIVE_STATUSES.includes(r.status as never))

  // Money by payment method (completed sessions only: a running session hasn't been paid yet).
  const pay = new Map<string, DayPaymentLine>()
  const line = (method: string): DayPaymentLine => {
    let l = pay.get(method)
    if (!l) {
      l = { method, sessions: 0, revenue: 0, tips: 0 }
      pay.set(method, l)
    }
    return l
  }
  let revenue = 0
  let refillRevenue = 0
  let tips = 0
  let refills = 0
  for (const r of completed) {
    const total = num(r.total_amount)
    revenue += total
    refillRevenue += num(r.refill_total)
    refills += r.refill_count ?? 0
    const l = line(r.payment_method ?? "none")
    l.sessions += 1
    l.revenue += total
    const tip = num(r.tip_amount)
    if (tip > 0) {
      tips += tip
      line(r.tip_payment_method ?? r.payment_method ?? "none").tips += tip
    }
  }
  // Running sessions still count their refills toward the "refills" figure for the day.
  for (const r of open) refills += r.refill_count ?? 0

  const byPayment = [...pay.values()]
    .map((l) => ({ ...l, revenue: round2(l.revenue), tips: round2(l.tips) }))
    .sort((a, b) => b.revenue + b.tips - (a.revenue + a.tips))

  const cashLine = pay.get("cash")
  const expectedCash = round2((cashLine?.revenue ?? 0) + (cashLine?.tips ?? 0))
  const noneLine = pay.get("none")
  const unrecordedRevenue = round2((noneLine?.revenue ?? 0) + (noneLine?.tips ?? 0))

  // Tips per staff member.
  const staffMap = new Map<string, DayTipStaffLine>()
  for (const r of completed) {
    const tip = num(r.tip_amount)
    if (tip <= 0) continue
    const key = r.tip_staff_id ?? "unassigned"
    let l = staffMap.get(key)
    if (!l) {
      l = {
        staffId: r.tip_staff_id,
        name: (r.tip_staff_id && names.get(r.tip_staff_id)) || "Unassigned",
        tips: 0,
        sessions: 0,
      }
      staffMap.set(key, l)
    }
    l.tips += tip
    l.sessions += 1
  }
  const tipsByStaff = [...staffMap.values()].map((l) => ({ ...l, tips: round2(l.tips) })).sort((a, b) => b.tips - a.tips)

  // Flavours.
  const flavourMap = new Map<string, DayFlavourLine>()
  for (const r of sessions) {
    const name = (r.product_id && productName.get(r.product_id)) || "No flavour"
    let l = flavourMap.get(name)
    if (!l) {
      l = { name, sessions: 0, revenue: 0 }
      flavourMap.set(name, l)
    }
    l.sessions += 1
    if (r.status === "completed") l.revenue += num(r.total_amount)
  }
  const topFlavours = [...flavourMap.values()]
    .map((l) => ({ ...l, revenue: round2(l.revenue) }))
    .sort((a, b) => b.sessions - a.sessions || b.revenue - a.revenue)
    .slice(0, 8)

  // Sessions started per hour, in business-day order.
  const perHour = new Array<number>(24).fill(0)
  for (const r of sessions) perHour[hourInTz(r.start_time, timezone)] += 1
  const byHour = Array.from({ length: 24 }, (_, i) => {
    const hour = (startHour + i) % 24
    return { hour, sessions: perHour[hour] }
  })

  // Coals (negative ledger quantities are coals used).
  const coalRows = coalRes.error ? [] : ((coalRes.data ?? []) as Array<{ quantity: number | string }>)
  const coalsUsed = coalRows.length > 0 ? Math.abs(coalRows.reduce((sum, r) => sum + Math.min(num(r.quantity), 0), 0)) : null

  const closeRow = closeRes.error
    ? null
    : (closeRes.data as { counted_cash: number | string; expected_cash: number | string; note: string | null; closed_by: string | null; closed_at: string } | null)
  const close: DayClose | null = closeRow
    ? {
        countedCash: num(closeRow.counted_cash),
        expectedCash: num(closeRow.expected_cash),
        note: closeRow.note,
        closedByName: (closeRow.closed_by && names.get(closeRow.closed_by)) || null,
        closedAt: closeRow.closed_at,
      }
    : null

  return {
    ok: true,
    report: {
      day,
      windowStart: startIso,
      windowEnd: endIso,
      timezone,
      currency,
      startHour,
      sessionsStarted: sessions.length,
      sessionsCompleted: completed.length,
      sessionsOpen: open.length,
      refills,
      revenue: round2(revenue),
      refillRevenue: round2(refillRevenue),
      avgSessionValue: completed.length > 0 ? round2(revenue / completed.length) : null,
      tips: round2(tips),
      byPayment,
      tipsByStaff,
      topFlavours,
      byHour,
      coalsUsed,
      expectedCash,
      unrecordedRevenue,
      close,
    },
  }
}

/** The report for one business day (default: the current one). */
export async function loadDayReport(day?: string): Promise<Result<{ report: DayReport; today: string }>> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s

  const [{ timezone }, settings] = await Promise.all([
    loadDisplayContext(s.supabase, s.tenantId),
    loadShishaSettings(s.supabase, s.tenantId),
  ])
  const today = currentBusinessDayKey(new Date(), timezone, settings.businessDayStartHour)
  const wanted = day === undefined ? today : validDay(day)
  if (!wanted) return { ok: false, error: "Pick a valid day." }
  if (wanted > today) return { ok: false, error: "That day hasn't happened yet." }
  // About a year back is plenty; it also stops silly values reaching the database.
  if (daysBetween(wanted, today) > 400) return { ok: false, error: "That day is too far back." }

  const result = await computeDay(s, wanted)
  if (!result.ok) return result
  return { ok: true, report: result.report, today }
}

/**
 * Saves (or re-saves) the cash count for a business day. The expected cash is worked out here from the
 * sessions, never taken from the screen, so the saved difference can't be edited by hand.
 */
export async function saveDayClose(input: {
  day: string
  countedCash: number
  note?: string | null
}): Promise<Result<{ report: DayReport }>> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s

  const day = validDay(input.day)
  if (!day) return { ok: false, error: "Pick a valid day." }
  const counted = input.countedCash
  if (typeof counted !== "number" || !Number.isFinite(counted) || counted < 0 || counted > 10_000_000) {
    return { ok: false, error: "Enter the cash you counted (0 or more)." }
  }
  const note = typeof input.note === "string" ? input.note.trim().replace(/\s+/g, " ").slice(0, 300) : ""

  const [{ timezone }, settings] = await Promise.all([
    loadDisplayContext(s.supabase, s.tenantId),
    loadShishaSettings(s.supabase, s.tenantId),
  ])
  const today = currentBusinessDayKey(new Date(), timezone, settings.businessDayStartHour)
  if (day > today) return { ok: false, error: "That day hasn't happened yet." }

  const computed = await computeDay(s, day)
  if (!computed.ok) return computed

  const { error } = await s.supabase.from("shisha_day_closes").upsert(
    [
      {
        tenant_id: s.tenantId,
        day,
        counted_cash: round2(counted),
        expected_cash: computed.report.expectedCash,
        note: note || null,
        closed_by: s.actorId,
        closed_at: new Date().toISOString(),
      },
    ],
    { onConflict: "tenant_id,day" },
  )
  if (error) return { ok: false, error: "Couldn't save the count. Please try again." }

  const fresh = await computeDay(s, day)
  return fresh.ok ? { ok: true, report: fresh.report } : fresh
}

/**
 * Profit per flavour for a range of business days: what each flavour earned (finished sessions) less the
 * tobacco it used, priced at the cost per gram recorded when the session ran.
 */
export async function loadFlavourProfit(fromDay: string, toDay: string): Promise<Result<{ report: FlavourProfitReport }>> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s
  const from = validDay(fromDay)
  const to = validDay(toDay)
  if (!from || !to) return { ok: false, error: "Pick valid dates." }
  if (from > to) return { ok: false, error: "The start date is after the end date." }
  if (daysBetween(from, to) + 1 > HISTORY_MAX_DAYS) return { ok: false, error: `Pick at most ${HISTORY_MAX_DAYS} days at a time.` }

  const [{ timezone }, settings] = await Promise.all([
    loadDisplayContext(s.supabase, s.tenantId),
    loadShishaSettings(s.supabase, s.tenantId),
  ])
  const startIso = businessDayWindow(from, timezone, settings.businessDayStartHour).startIso
  const endIso = businessDayWindow(to, timezone, settings.businessDayStartHour).endIso

  const [sessionsRes, productsRes, ledgerRes] = await Promise.all([
    s.supabase
      .from("shisha_sessions")
      .select("id, product_id, total_amount, discount_amount")
      .eq("tenant_id", s.tenantId)
      .eq("status", "completed")
      .gte("start_time", startIso)
      .lt("start_time", endIso)
      .limit(HISTORY_MAX_ROWS),
    s.supabase.from("shisha_products").select("id, name, track_stock").eq("tenant_id", s.tenantId),
    s.supabase
      .from("shisha_flavour_stock_ledger")
      .select("product_id, session_id, grams, cost_per_gram")
      .eq("tenant_id", s.tenantId)
      .eq("kind", "session")
      .gte("occurred_at", startIso)
      .lt("occurred_at", endIso)
      .limit(HISTORY_MAX_ROWS * 2),
  ])
  if (sessionsRes.error || productsRes.error || ledgerRes.error) return { ok: false, error: "Couldn't load the profit report. Please try again." }

  const n = (v: unknown): number => {
    const x = Number(v)
    return Number.isFinite(x) ? x : 0
  }
  const round2 = (x: number): number => Math.round(x * 100) / 100

  type Acc = { sessions: number; revenue: number; discounts: number; grams: number; cost: number; costKnown: boolean }
  const acc = new Map<string, Acc>()
  const get = (id: string): Acc => {
    let a = acc.get(id)
    if (!a) acc.set(id, (a = { sessions: 0, revenue: 0, discounts: 0, grams: 0, cost: 0, costKnown: true }))
    return a
  }
  for (const r of (sessionsRes.data ?? []) as unknown as Array<Record<string, unknown>>) {
    if (typeof r.product_id !== "string") continue
    const a = get(r.product_id)
    a.sessions += 1
    a.revenue += n(r.total_amount)
    a.discounts += n(r.discount_amount)
  }
  // Only count ledger rows for sessions in the list above, so grams and revenue describe the same sessions.
  const sessionIds = new Set(((sessionsRes.data ?? []) as unknown as Array<{ id: string }>).map((r) => r.id))
  for (const r of (ledgerRes.data ?? []) as unknown as Array<Record<string, unknown>>) {
    if (typeof r.product_id !== "string") continue
    if (typeof r.session_id === "string" && !sessionIds.has(r.session_id)) continue
    const a = get(r.product_id)
    const grams = Math.abs(n(r.grams))
    a.grams += grams
    if (r.cost_per_gram === null || r.cost_per_gram === undefined) a.costKnown = false
    else a.cost += grams * n(r.cost_per_gram)
  }

  const meta = new Map(((productsRes.data ?? []) as unknown as Array<{ id: string; name: string; track_stock: boolean }>).map((p) => [p.id, p]))
  const lines: FlavourProfitLine[] = []
  for (const [productId, a] of acc) {
    const m = meta.get(productId)
    const tracked = !!m?.track_stock || a.grams > 0
    const costKnown = tracked && a.grams > 0 && a.costKnown
    const revenue = round2(a.revenue)
    const cost = costKnown ? round2(a.cost) : null
    const profit = cost === null ? null : round2(revenue - cost)
    lines.push({
      productId,
      name: m?.name ?? "Removed flavour",
      sessions: a.sessions,
      revenue,
      discounts: round2(a.discounts),
      gramsUsed: tracked ? Math.round(a.grams * 10) / 10 : null,
      tobaccoCost: cost,
      profit,
      marginPercent: profit === null || revenue <= 0 ? null : Math.round((profit / revenue) * 1000) / 10,
    })
  }
  lines.sort((x, y) => (y.profit ?? -Infinity) - (x.profit ?? -Infinity) || y.revenue - x.revenue)

  return {
    ok: true,
    report: {
      fromDay: from,
      toDay: to,
      lines,
      totalRevenue: round2(lines.reduce((t, l) => t + l.revenue, 0)),
      totalDiscounts: round2(lines.reduce((t, l) => t + l.discounts, 0)),
      knownProfit: round2(lines.reduce((t, l) => t + (l.profit ?? 0), 0)),
      knownRevenue: round2(lines.reduce((t, l) => t + (l.profit === null ? 0 : l.revenue), 0)),
    },
  }
}
