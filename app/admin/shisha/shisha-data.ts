// app/admin/shisha/shisha-data.ts
//
// Read side of the shisha tab. Plain server module (no "use server"): it is
// only imported by ./actions.ts. Like the rest of /admin it runs on the
// service-role client, so RLS does not protect these reads. EVERY query below
// carries .eq("tenant_id", tenantId) and that filter is the actual guard.

import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { loadDisplayContext } from "../admin-data"
import { addDaysKey, dateKeyInTz, startOfDayUtc } from "../tz"
import { bannerFromRules, loadPriceRules, quoteFromRules } from "@/lib/services/shisha-happy-hour"
import {
  DEFAULT_BUSINESS_DAY_START_HOUR,
  DEFAULT_COAL_DURATION_MINUTES,
  DEFAULT_REFILL_REMINDER_ENABLED,
  DEFAULT_REFILL_THRESHOLD_MINUTES,
  DEFAULT_REQUIRE_STATION,
  DEFAULT_TIPS_ENABLED,
  SHISHA_BILLING_TIMEZONE,
  SHISHA_LIVE_STATUSES,
  type ShishaDevice,
  type ShishaDeviceStatus,
  type ShishaFlavour,
  type ShishaRequest,
  type ShishaRequestStatus,
  type ShishaRequestType,
  type ShishaSession,
  type ShishaSettings,
  type ShishaSnapshot,
  type ShishaStation,
  type ShishaUsageSummary,
} from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

/** Cap on pending requests sent to the browser. */
const REQUEST_LIMIT = 200

interface RequestRow {
  id: string
  status: ShishaRequestStatus
  request_type: ShishaRequestType
  session_id: string | null
  customer_id: string | null
  customer_phone: string | null
  location_name: string | null
  flavour_name: string | null
  device_code: string | null
  amount: number | string | null
  request_data: { issueLabel?: string | null; source?: string; staffName?: string | null; paymentMethod?: string | null } | null
  created_at: string
}

/** One row per tenant; falls back to the column defaults if it doesn't exist yet. */
export async function loadShishaSettings(supabase: ServerClient, tenantId: string): Promise<ShishaSettings> {
  const { data, error } = await supabase
    .from("shisha_settings")
    .select(
      "coal_duration_minutes, refill_threshold_minutes, require_station, tips_enabled, refill_reminder_enabled, business_day_start_hour",
    )
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error) throw new Error(`Failed to load shisha settings: ${error.message}`)

  return {
    coalDurationMinutes: data?.coal_duration_minutes ?? DEFAULT_COAL_DURATION_MINUTES,
    refillThresholdMinutes: data?.refill_threshold_minutes ?? DEFAULT_REFILL_THRESHOLD_MINUTES,
    requireStation: data?.require_station ?? DEFAULT_REQUIRE_STATION,
    tipsEnabled: data?.tips_enabled ?? DEFAULT_TIPS_ENABLED,
    refillReminderEnabled: data?.refill_reminder_enabled ?? DEFAULT_REFILL_REMINDER_ENABLED,
    businessDayStartHour: data?.business_day_start_hour ?? DEFAULT_BUSINESS_DAY_START_HOUR,
  }
}

/** This month's platform fees from the billing ledger. Counted in the platform
 *  billing timezone so it matches shisha_usage_monthly (what gets invoiced).
 *  Never throws: a ledger problem must not take the whole tab down. */
async function loadShishaUsage(supabase: ServerClient, tenantId: string): Promise<ShishaUsageSummary | null> {
  try {
    const todayKey = dateKeyInTz(new Date(), SHISHA_BILLING_TIMEZONE)
    const month = todayKey.slice(0, 7)
    const monthStartKey = `${month}-01`
    // +32 days from the 1st always lands inside the next month.
    const nextMonthStartKey = `${addDaysKey(monthStartKey, 32).slice(0, 7)}-01`

    const { data, error } = await supabase
      .from("shisha_billing_events")
      .select("event_type, fee_amount, currency")
      .eq("tenant_id", tenantId)
      .gte("occurred_at", startOfDayUtc(monthStartKey, SHISHA_BILLING_TIMEZONE).toISOString())
      .lt("occurred_at", startOfDayUtc(nextMonthStartKey, SHISHA_BILLING_TIMEZONE).toISOString())
      .limit(10000)
    if (error) throw new Error(error.message)

    const rows = (data ?? []) as any[]
    return {
      month,
      sessions: rows.filter((r) => r.event_type === "session").length,
      refills: rows.filter((r) => r.event_type === "refill").length,
      amount: rows.reduce((sum, r) => sum + Number(r.fee_amount ?? 0), 0),
      currency: rows[0]?.currency || "ZAR",
    }
  } catch (err) {
    console.error("[shisha] loadShishaUsage failed", { tenantId, error: err })
    return null
  }
}

/** Just the business-day hour (one tiny read), for callers that don't need the other settings. */
export async function loadBusinessDayStartHour(supabase: ServerClient, tenantId: string): Promise<number> {
  const { data } = await supabase
    .from("shisha_settings")
    .select("business_day_start_hour")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  const h = Number((data as { business_day_start_hour?: number } | null)?.business_day_start_hour)
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : DEFAULT_BUSINESS_DAY_START_HOUR
}

/** The business day ("YYYY-MM-DD") an instant belongs to: before the start hour it is still yesterday's. */
export function currentBusinessDayKey(at: Date, timezone: string, startHour: number): string {
  return dateKeyInTz(new Date(at.getTime() - startHour * 3_600_000), timezone)
}

/** UTC start (inclusive) and end (exclusive) of a business day. */
export function businessDayWindow(dayKey: string, timezone: string, startHour: number): { startIso: string; endIso: string } {
  const start = startOfDayUtc(dayKey, timezone).getTime() + startHour * 3_600_000
  const end = startOfDayUtc(addDaysKey(dayKey, 1), timezone).getTime() + startHour * 3_600_000
  return { startIso: new Date(start).toISOString(), endIso: new Date(end).toISOString() }
}

export async function loadShishaSnapshot(
  supabase: ServerClient,
  tenantId: string,
  options: { includeUsage?: boolean } = {},
): Promise<ShishaSnapshot> {
  // The "today" window is the shop's own business day, not UTC: it starts at the shop's
  // "business day starts at" hour (default 06:00), so a session at 1am still counts for the night before.
  // Settings are read first (not inside the big Promise.all below) because the Today window depends on them.
  const [{ timezone }, loadedSettings] = await Promise.all([
    loadDisplayContext(supabase, tenantId),
    loadShishaSettings(supabase, tenantId),
  ])
  const startHour = loadedSettings.businessDayStartHour
  const dayKey = currentBusinessDayKey(new Date(), timezone, startHour)
  const { startIso: dayStart, endIso: dayEnd } = businessDayWindow(dayKey, timezone, startHour)

  const [
    settings,
    usage,
    shopRes,
    currencyRes,
    stationsRes,
    flavoursRes,
    devicesRes,
    liveRes,
    todayRes,
    requestsRes,
    onlineSettingRes,
    yocoRes,
    priceRules,
  ] = await Promise.all([
    Promise.resolve(loadedSettings),
    // Fee ledger: only for callers allowed to see it (shisha.manage).
    options.includeUsage ? loadShishaUsage(supabase, tenantId) : Promise.resolve(null),
    // Receipt header only; a failure here must not break the tab.
    supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    supabase.from("tenant_settings").select("currency").eq("tenant_id", tenantId).maybeSingle(),
    supabase
      .from("shisha_locations")
      .select("id, name, is_active, archived_at")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("shisha_products")
      .select(
        "id, name, price, refill_price, is_available, archived_at, track_stock, stock_grams, grams_per_session, tin_grams, cost_per_tin, low_stock_grams",
      )
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("shisha_devices")
      .select("id, device_code, device_name, location_id, status, archived_at")
      .eq("tenant_id", tenantId)
      .order("device_code", { ascending: true }),
    supabase
      .from("shisha_sessions")
      .select(
        "id, customer_id, customer_phone, device_id, product_id, location_id, start_time, last_refill_time, remaining_time_seconds, total_amount, refill_total, refill_count, paused, payment_method, lounge_session_id",
      )
      .eq("tenant_id", tenantId)
      .in("status", SHISHA_LIVE_STATUSES)
      .order("start_time", { ascending: true }),
    supabase
      .from("shisha_sessions")
      .select("total_amount")
      .eq("tenant_id", tenantId)
      .gte("created_at", dayStart)
      .lt("created_at", dayEnd)
      .limit(5000),
    // Open requests, oldest first (the one waiting longest on top): waiting for staff,
    // waiting for the customer to pay online, or paid and ready to start.
    supabase
      .from("shisha_requests")
      .select(
        "id, status, request_type, session_id, customer_id, customer_phone, location_name, flavour_name, device_code, amount, request_data, created_at",
      )
      .eq("tenant_id", tenantId)
      .in("status", ["pending", "awaiting_payment", "paid"])
      .order("created_at", { ascending: true })
      .limit(REQUEST_LIMIT),
    // Online payment: the shop's switch, and whether an active Yoco connection exists (no secrets read here).
    supabase.from("shisha_settings").select("online_payment_enabled").eq("tenant_id", tenantId).maybeSingle(),
    supabase
      .from("tenant_payment_integrations")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("provider", "yoco")
      .eq("status", "active"),
    // Happy hour rules (never throws: a failed read just means normal prices).
    loadPriceRules(supabase as never, tenantId),
  ])

  if (currencyRes.error) throw new Error(`Failed to load currency: ${currencyRes.error.message}`)
  if (stationsRes.error) throw new Error(`Failed to load stations: ${stationsRes.error.message}`)
  if (flavoursRes.error) throw new Error(`Failed to load flavours: ${flavoursRes.error.message}`)
  if (devicesRes.error) throw new Error(`Failed to load devices: ${devicesRes.error.message}`)
  if (liveRes.error) throw new Error(`Failed to load sessions: ${liveRes.error.message}`)
  if (todayRes.error) throw new Error(`Failed to load today's sessions: ${todayRes.error.message}`)
  if (requestsRes.error) throw new Error(`Failed to load requests: ${requestsRes.error.message}`)

  const stationRows = (stationsRes.data ?? []) as any[]
  const flavourRows = (flavoursRes.data ?? []) as any[]
  const deviceRows = (devicesRes.data ?? []) as any[]
  const liveRows = (liveRes.data ?? []) as any[]
  const requestRows = (requestsRes.data ?? []) as unknown as RequestRow[]

  // Archived rows stay in these lookups: a live session can still point at an
  // archived device / flavour / station and must keep showing its name.
  const stationName = new Map<string, string>(stationRows.map((r) => [r.id, r.name]))
  const flavourName = new Map<string, string>(flavourRows.map((r) => [r.id, r.name]))
  const deviceCode = new Map<string, string>(deviceRows.map((r) => [r.id, r.device_code]))

  // Customer names for linked (non walk-in) sessions and requests only.
  const customerIds = [
    ...new Set(
      [...liveRows.map((r) => r.customer_id), ...requestRows.map((r) => r.customer_id)].filter((id): id is string =>
        Boolean(id),
      ),
    ),
  ]
  const customerName = new Map<string, string | null>()
  if (customerIds.length > 0) {
    const { data, error } = await supabase
      .from("tenant_customers")
      .select("id, full_name")
      .eq("tenant_id", tenantId)
      .in("id", customerIds)
    if (error) throw new Error(`Failed to load customers: ${error.message}`)
    for (const c of (data ?? []) as any[]) customerName.set(c.id, c.full_name ?? null)
  }

  const stations: ShishaStation[] = stationRows
    .filter((r) => r.archived_at === null)
    .map((r) => ({ id: r.id, name: r.name, isActive: r.is_active }))

  const nowDate = new Date()
  const flavours: ShishaFlavour[] = flavourRows
    .filter((r) => r.archived_at === null)
    .map((r) => {
      const quote = quoteFromRules(priceRules, r.id, Number(r.price), nowDate, timezone)
      return {
        id: r.id,
        name: r.name,
        price: Number(r.price),
        currentPrice: quote.price,
        discountPercent: quote.rule ? quote.rule.percentOff : 0,
        refillPrice: Number(r.refill_price ?? 0),
        isAvailable: r.is_available,
        trackStock: Boolean(r.track_stock),
        stockGrams: Number(r.stock_grams ?? 0),
        gramsPerSession: Number(r.grams_per_session ?? 0),
        tinGrams: r.tin_grams === null || r.tin_grams === undefined ? null : Number(r.tin_grams),
        costPerTin: r.cost_per_tin === null || r.cost_per_tin === undefined ? null : Number(r.cost_per_tin),
        lowStockGrams: Number(r.low_stock_grams ?? 0),
      }
    })

  // What one more refill costs, by flavour id. Archived flavours charge nothing
  // (same rule as refillSession in actions.ts).
  const refillPriceById = new Map<string, number>(
    flavourRows.filter((r) => r.archived_at === null).map((r) => [r.id, Number(r.refill_price ?? 0)]),
  )

  const devices: ShishaDevice[] = deviceRows
    .filter((r) => r.archived_at === null)
    .map((r) => ({
      id: r.id,
      deviceCode: r.device_code,
      deviceName: r.device_name ?? null,
      locationId: r.location_id ?? null,
      status: r.status as ShishaDeviceStatus,
    }))

  const podSessionIds = liveRows.map((r) => r.lounge_session_id).filter(Boolean) as string[]
  const podCode = new Map<string, string>()
  if (podSessionIds.length > 0) {
    const { data } = await supabase.from("lounge_sessions").select("id, lounge_pods(code)").eq("tenant_id", tenantId).in("id", podSessionIds)
    for (const r of (data ?? []) as any[]) if (r.lounge_pods?.code) podCode.set(r.id, `Pod ${r.lounge_pods.code}`)
  }

  const sessions: ShishaSession[] = liveRows.map((r) => ({
    id: r.id,
    customerId: r.customer_id ?? null,
    customerName: r.customer_id ? (customerName.get(r.customer_id) ?? null) : null,
    customerPhone: r.customer_phone ?? null,
    deviceId: r.device_id ?? null,
    deviceCode: (r.device_id && deviceCode.get(r.device_id)) || "No device",
    productId: r.product_id ?? null,
    flavourName: (r.product_id && flavourName.get(r.product_id)) || "No flavour",
    locationId: r.location_id ?? null,
    stationName: podCode.get(r.lounge_session_id) ?? ((r.location_id && stationName.get(r.location_id)) || null),
    onPodBill: Boolean(r.lounge_session_id),
    startTime: r.start_time,
    lastRefillTime: r.last_refill_time,
    remainingSeconds: r.remaining_time_seconds,
    totalAmount: Number(r.total_amount),
    refillTotal: Number(r.refill_total ?? 0),
    refillPrice: (r.product_id && refillPriceById.get(r.product_id)) || 0,
    refillCount: r.refill_count,
    paused: r.paused,
    paymentMethod: r.payment_method ?? null,
  }))

  // Pending requests, with what accepting would charge right now.
  const activeFlavourByName = new Map<string, ShishaFlavour>(flavours.map((f) => [f.name, f]))
  const liveSessionById = new Map<string, ShishaSession>(sessions.map((s) => [s.id, s]))
  const requests: ShishaRequest[] = requestRows.map((r) => {
    const live = r.session_id ? (liveSessionById.get(r.session_id) ?? null) : null
    const flavour = r.flavour_name ? (activeFlavourByName.get(r.flavour_name) ?? null) : null
    let currentAmount: number | null = null
    // The happy hour that was on when the customer asked is the one they get (see acceptOrderSession).
    if (r.request_type === "order_session") {
      currentAmount = flavour ? quoteFromRules(priceRules, flavour.id, flavour.price, new Date(r.created_at), timezone).price : null
    }
    else if (r.request_type === "maintenance") currentAmount = live ? live.refillPrice : null
    else if (r.request_type === "end_session") currentAmount = live ? live.totalAmount : null

    return {
      id: r.id,
      status: r.status,
      requestType: r.request_type,
      customerId: r.customer_id,
      customerName: r.customer_id ? (customerName.get(r.customer_id) ?? null) : null,
      customerPhone: r.customer_phone,
      stationName: r.location_name,
      flavourName: r.flavour_name,
      deviceCode: r.device_code,
      quotedAmount: r.amount === null ? null : Number(r.amount),
      currentAmount,
      sessionId: r.session_id,
      sessionLive: live !== null,
      sessionPaused: live?.paused ?? false,
      sessionPaymentMethod: live?.paymentMethod ?? null,
      sessionOnPodBill: live?.onPodBill ?? false,
      flavourIssue:
        r.request_type !== "order_session"
          ? null
          : !flavour
            ? "missing"
            : !flavour.isAvailable
              ? "out_of_stock"
              : null,
      issueLabel: r.request_type === "issue_report" ? (r.request_data?.issueLabel ?? null) : null,
      source: r.request_data?.source === "floor_pos" ? "floor" : r.request_data?.source === "counter_qr" ? "qr" : "whatsapp",
      floorStaff: r.request_data?.source === "floor_pos" ? (r.request_data?.staffName ?? null) : null,
      floorPayment: r.request_data?.source === "floor_pos" ? (r.request_data?.paymentMethod ?? null) : null,
      createdAt: r.created_at,
    }
  })

  const todayRows = (todayRes.data ?? []) as any[]

  return {
    shopName: ((shopRes.data as any)?.name as string | undefined) ?? "",
    settings,
    currency: (currencyRes.data as any)?.currency || "ZAR",
    stations,
    flavours,
    devices,
    sessions,
    requests,
    // A failed lookup counts as "off": the tab keeps working and the server decides at approve time anyway.
    onlinePayment:
      !onlineSettingRes.error &&
      !yocoRes.error &&
      Boolean((onlineSettingRes.data as { online_payment_enabled?: boolean } | null)?.online_payment_enabled) &&
      (yocoRes.count ?? 0) > 0,
    happyHour: bannerFromRules(priceRules, nowDate, timezone),
    today: {
      sessions: todayRows.length,
      revenue: todayRows.reduce((sum, r) => sum + Number(r.total_amount ?? 0), 0),
    },
    usage,
  }
}
