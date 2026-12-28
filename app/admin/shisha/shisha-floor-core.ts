// app/admin/shisha/shisha-floor-core.ts
//
// What the floor POS does, shared by the admin screen (./actions.ts) and the staff phone screen
// (app/staff/[slug]/floor). Deliberately NOT "use server": these functions trust the tenantId they are
// given, so only call them after checking who is asking. Every query filters by tenant_id (service role).
import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { quoteFlavourPrice } from "@/lib/services/shisha-happy-hour"
import { loadShishaSettings } from "./shisha-data"
import { PAYMENT_METHODS, SHISHA_LIVE_STATUSES, type ShishaActionResult, type ShishaFloorRecent } from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export type FloorCtx = {
  supabase: ServerClient
  tenantId: string
  /** Shown on the request. `id` also decides who a tip belongs to when the counter closes the table. */
  who: () => Promise<{ id: string | null; name: string | null }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const round2 = (n: number): number => Math.round(n * 100) / 100
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** Requests floor staff filed in the last 30 minutes, newest first. Best effort: the floor POS works
 *  without it, so a failed read just returns nothing. */
export async function loadFloorRecent(supabase: ServerClient, tenantId: string): Promise<ShishaFloorRecent[]> {
  const since = new Date(Date.now() - 30 * 60_000).toISOString()
  const { data, error } = await supabase
    .from("shisha_requests")
    .select("id, session_id, request_type, status, location_name, flavour_name, device_code, request_data, rejection_reason, created_at, responded_at")
    .eq("tenant_id", tenantId)
    .eq("request_data->>source", "floor_pos")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(40)
  if (error) {
    console.error("[shisha] couldn't load recent floor requests", { tenantId, error: error.message })
    return []
  }
  return ((data ?? []) as Array<{
    id: string
    session_id: string | null
    request_type: ShishaFloorRecent["requestType"]
    status: ShishaFloorRecent["status"]
    location_name: string | null
    flavour_name: string | null
    device_code: string | null
    request_data: { staffName?: string | null } | null
    rejection_reason: string | null
    created_at: string
    responded_at: string | null
  }>).map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    requestType: r.request_type,
    status: r.status,
    stationName: r.location_name,
    flavourName: r.flavour_name,
    deviceCode: r.device_code,
    staffName: r.request_data?.staffName ?? null,
    rejectionReason: r.rejection_reason,
    createdAt: r.created_at,
    respondedAt: r.responded_at,
  }))
}
/** A per-tap id the screen makes up, so a retry after a dropped connection can't file the order twice. */
const CLIENT_REF_RE = /^[A-Za-z0-9-]{8,64}$/
const FLOOR_SENT = "Sent to the counter."

/** Has a request with this client reference already been filed? (a retry). */
async function floorAlreadyFiled(ctx: FloorCtx, clientRef: string): Promise<{ filed: boolean } | { error: string }> {
  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .eq("request_data->>clientRef", clientRef)
    .limit(1)
  if (error) return { error: "Couldn't send that. Please try again." }
  return { filed: (data ?? []).length > 0 }
}

async function fileFloorRequest(ctx: FloorCtx, row: Record<string, unknown>, data: Record<string, unknown>): Promise<ShishaActionResult> {
  const who = await ctx.who()
  const { error } = await ctx.supabase.from("shisha_requests").insert({
    tenant_id: ctx.tenantId,
    status: "pending",
    ...row,
    request_data: { source: "floor_pos", staffId: who.id, staffName: who.name, ...data },
  })
  if (error) return fail("Couldn't send that to the counter. Please try again.")
  return { ok: true, message: FLOOR_SENT }
}

export async function submitOrder(s: FloorCtx, input: {
  productId: string
  /** "" = no station */
  locationId: string
  customerPhone: string
  /** Method taken at the table, or "" when the counter will collect. */
  paymentMethod: string
  clientRef: string
}): Promise<ShishaActionResult> {
  if (typeof input.clientRef !== "string" || !CLIENT_REF_RE.test(input.clientRef)) {
    return fail("Something went wrong. Please try again.")
  }
  if (typeof input.productId !== "string" || !UUID_RE.test(input.productId)) return fail("Pick a flavour.")
  const method = input.paymentMethod ? (PAYMENT_METHODS.find((m) => m.value === input.paymentMethod)?.value ?? null) : null
  if (input.paymentMethod && !method) return fail("Pick a valid payment method.")
  const phone = typeof input.customerPhone === "string" ? input.customerPhone.replace(/\s+/g, "").slice(0, 20) : ""

  const filed = await floorAlreadyFiled(s, input.clientRef)
  if ("error" in filed) return fail(filed.error)
  if (filed.filed) return { ok: true, message: FLOOR_SENT }

  const [productRes, stationRes] = await Promise.all([
    s.supabase
      .from("shisha_products")
      .select("id, name, price, is_available")
      .eq("id", input.productId)
      .eq("tenant_id", s.tenantId)
      .is("archived_at", null)
      .maybeSingle(),
    s.supabase
      .from("shisha_locations")
      .select("id, name")
      .eq("tenant_id", s.tenantId)
      .eq("is_active", true)
      .is("archived_at", null),
  ])
  if (productRes.error) return fail(productRes.error.message)
  if (stationRes.error) return fail(stationRes.error.message)
  const product = productRes.data as { id: string; name: string; price: number | string; is_available: boolean } | null
  if (!product || !product.is_available) return fail("That flavour isn't available.")

  const stations = new Map(((stationRes.data ?? []) as Array<{ id: string; name: string }>).map((r) => [r.id, r.name]))
  let stationName: string | null = null
  if (input.locationId) {
    stationName = stations.get(input.locationId) ?? null
    if (!stationName) return fail("That table isn't available.")
  } else {
    let settings
    try {
      settings = await loadShishaSettings(s.supabase, s.tenantId)
    } catch {
      return fail("Couldn't load shisha settings.")
    }
    if (settings.requireStation && stations.size > 0) return fail("Pick a table for this order.")
  }

  // Same rule as starting a session: link to an existing customer by (tenant, phone), else a walk-in.
  let customerId: string | null = null
  if (phone) {
    const { data } = await s.supabase
      .from("tenant_customers")
      .select("id")
      .eq("tenant_id", s.tenantId)
      .eq("phone", phone)
      .maybeSingle()
    customerId = (data as { id: string } | null)?.id ?? null
  }

  return fileFloorRequest(
    s,
    {
      request_type: "order_session",
      customer_id: customerId,
      customer_phone: phone || null,
      location_name: stationName,
      flavour_name: product.name,
      amount: (await quoteFlavourPrice(s.supabase, s.tenantId, product.id, Number(product.price))).price,
    },
    { paymentMethod: method, clientRef: input.clientRef },
  )
}

type FloorSessionFacts = {
  row: {
    id: string
    customer_id: string | null
    customer_phone: string | null
    device_id: string | null
    product_id: string | null
    location_id: string | null
    paused: boolean
    total_amount: number | string
  }
  deviceCode: string | null
  flavourName: string | null
  refillPrice: number | string | null
  stationName: string | null
}

/** Looks up what a request about a live session needs to carry. */
async function floorSessionFacts(ctx: FloorCtx, sessionId: string): Promise<FloorSessionFacts | { error: string }> {
  if (typeof sessionId !== "string" || !UUID_RE.test(sessionId)) return { error: "Session not found." }
  const { data, error } = await ctx.supabase
    .from("shisha_sessions")
    .select("id, customer_id, customer_phone, device_id, product_id, location_id, paused, total_amount")
    .eq("id", sessionId)
    .eq("tenant_id", ctx.tenantId)
    .in("status", SHISHA_LIVE_STATUSES)
    .maybeSingle()
  if (error) return { error: error.message }
  const row = data as {
    id: string
    customer_id: string | null
    customer_phone: string | null
    device_id: string | null
    product_id: string | null
    location_id: string | null
    paused: boolean
    total_amount: number | string
  } | null
  if (!row) return { error: "That session has already ended." }

  const [device, product, station] = await Promise.all([
    row.device_id
      ? ctx.supabase.from("shisha_devices").select("device_code").eq("id", row.device_id).eq("tenant_id", ctx.tenantId).maybeSingle()
      : Promise.resolve({ data: null }),
    row.product_id
      ? ctx.supabase.from("shisha_products").select("name, refill_price").eq("id", row.product_id).eq("tenant_id", ctx.tenantId).maybeSingle()
      : Promise.resolve({ data: null }),
    row.location_id
      ? ctx.supabase.from("shisha_locations").select("name").eq("id", row.location_id).eq("tenant_id", ctx.tenantId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  return {
    row,
    deviceCode: (device.data as { device_code: string } | null)?.device_code ?? null,
    flavourName: (product.data as { name: string } | null)?.name ?? null,
    refillPrice: (product.data as { refill_price: number | string | null } | null)?.refill_price ?? null,
    stationName: (station.data as { name: string } | null)?.name ?? null,
  }
}

/** One open request of a kind per session: a second tap says so instead of filing a duplicate. */
async function floorOpenRequestExists(ctx: FloorCtx, sessionId: string, type: "maintenance" | "end_session"): Promise<boolean | null> {
  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .eq("session_id", sessionId)
    .eq("request_type", type)
    .eq("status", "pending")
    .limit(1)
  if (error) return null
  return (data ?? []).length > 0
}

export async function submitRefill(s: FloorCtx, sessionId: string, clientRef: string): Promise<ShishaActionResult> {
  if (typeof clientRef !== "string" || !CLIENT_REF_RE.test(clientRef)) return fail("Something went wrong. Please try again.")

  const filed = await floorAlreadyFiled(s, clientRef)
  if ("error" in filed) return fail(filed.error)
  if (filed.filed) return { ok: true, message: FLOOR_SENT }

  const facts = await floorSessionFacts(s, sessionId)
  if ("error" in facts) return fail(facts.error)
  if (facts.row.paused) return fail("That session is paused. Ask the counter to resume it first.")

  const open = await floorOpenRequestExists(s, sessionId, "maintenance")
  if (open === null) return fail("Couldn't send that. Please try again.")
  if (open) return fail("A refill for this table is already waiting at the counter.")

  return fileFloorRequest(
    s,
    {
      request_type: "maintenance",
      session_id: sessionId,
      customer_id: facts.row.customer_id,
      customer_phone: facts.row.customer_phone,
      location_name: facts.stationName,
      flavour_name: facts.flavourName,
      device_code: facts.deviceCode,
      amount: facts.refillPrice === null ? null : round2(Number(facts.refillPrice)),
    },
    { clientRef },
  )
}

export async function submitEnd(
  s: FloorCtx,
  sessionId: string,
  /** Method taken at the table, or null (the counter collects, or it was already paid). */
  paymentMethod: string | null,
  clientRef: string,
): Promise<ShishaActionResult> {
  if (typeof clientRef !== "string" || !CLIENT_REF_RE.test(clientRef)) return fail("Something went wrong. Please try again.")
  const method = paymentMethod ? (PAYMENT_METHODS.find((m) => m.value === paymentMethod)?.value ?? null) : null
  if (paymentMethod && !method) return fail("Pick a valid payment method.")

  const filed = await floorAlreadyFiled(s, clientRef)
  if ("error" in filed) return fail(filed.error)
  if (filed.filed) return { ok: true, message: FLOOR_SENT }

  const facts = await floorSessionFacts(s, sessionId)
  if ("error" in facts) return fail(facts.error)

  const open = await floorOpenRequestExists(s, sessionId, "end_session")
  if (open === null) return fail("Couldn't send that. Please try again.")
  if (open) return fail("This table is already waiting to be closed at the counter.")

  return fileFloorRequest(
    s,
    {
      request_type: "end_session",
      session_id: sessionId,
      customer_id: facts.row.customer_id,
      customer_phone: facts.row.customer_phone,
      location_name: facts.stationName,
      flavour_name: facts.flavourName,
      device_code: facts.deviceCode,
      amount: round2(Number(facts.row.total_amount)),
    },
    { paymentMethod: method, clientRef },
  )
}
