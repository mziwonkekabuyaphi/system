// app/admin/shisha/shisha-counter-core.ts
//
// What the counter does (start, pause, resume, refill, end, accept and reject requests), shared by the admin
// screen (./actions.ts) and the staff phone counter (app/staff/[slug]/counter). Deliberately NOT "use server":
// these functions trust the tenantId they are given, so only call them after checking who is asking.
// Every query filters by tenant_id (service role).

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import * as messages from "@/lib/services/messages/shisha"
import { notifyShishaCustomer } from "@/lib/services/shisha-notify"
import { getCardOption } from "@/lib/payments/card"
import { startShishaCardCheckout } from "@/lib/payments/shisha-checkout"
import { quoteFlavourPrice } from "@/lib/services/shisha-happy-hour"
import { loadShishaSettings } from "./shisha-data"
import { PAYMENT_METHODS, SHISHA_LIVE_STATUSES, TIP_MAX, liveRemainingSeconds, type ShishaActionResult, type ShishaTipInput } from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export type Ctx = {
  supabase: ServerClient
  tenantId: string
  /** A login (profiles) id, or null: it goes into shisha_requests.handled_by. */
  actorId: string | null
  /** Who a tip taken at close belongs to, when that isn't actorId (staff phone without a login). */
  tipId?: string | null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const round2 = (n: number): number => Math.round(n * 100) / 100

const UNIQUE_VIOLATION = "23505"

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim().replace(/\s+/g, " ")
  return v.length > 0 && v.length <= max ? v : null
}

function cleanPrice(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 100_000) return null
  return Math.round(raw * 100) / 100
}

const STALE = "That session changed — refreshing."

export interface StartInput {
  deviceId: string
  productId: string
  customerPhone?: string
  /** Where the customer is sitting (a station). Chosen by staff per session;
   *  when omitted the device's usual station, if it has one, is used. If the
   *  shop requires stations and neither exists, the start is refused. */
  locationId?: string | null
  /** Taken at the counter when the customer pays up front. Optional: the
   *  Sessions panel still records it when the session ends instead. */
  paymentMethod?: string | null
  /** The moment the price is worked out for (happy hour). Default: now. A customer's request uses the time they asked. */
  pricingAt?: Date
}

type StartCore =
  | { ok: true; sessionId: string | null; totalAmount: number; deviceCode: string; stationName: string | null }
  | { ok: false; error: string }

/**
 * Creates a session. Used by the counter's Start AND by accepting an order_session
 * request, so both go through exactly the same rules. `customerIdOverride`: the request
 * path already knows the customer, so it links them directly (undefined = look up by phone).
 * total_amount is the flavour's CURRENT price.
 */
async function startSessionCore(
  ctx: Ctx,
  input: StartInput & { customerIdOverride?: string | null },
  /** Set only by server code that has already checked the pod session belongs to this tenant. */
  loungeSessionId: string | null = null,
): Promise<StartCore> {
  const paymentMethod = PAYMENT_METHODS.find((m) => m.value === input.paymentMethod)?.value ?? null
  if (input.paymentMethod && !paymentMethod) return fail("Pick a valid payment method.")

  const [deviceRes, productRes] = await Promise.all([
    ctx.supabase
      .from("shisha_devices")
      .select("id, device_code, status, location_id")
      .eq("id", input.deviceId)
      .eq("tenant_id", ctx.tenantId)
      .is("archived_at", null)
      .maybeSingle(),
    ctx.supabase
      .from("shisha_products")
      .select("id, price, is_available")
      .eq("id", input.productId)
      .eq("tenant_id", ctx.tenantId)
      .is("archived_at", null)
      .maybeSingle(),
  ])
  if (deviceRes.error) return fail(deviceRes.error.message)
  if (productRes.error) return fail(productRes.error.message)

  const device = deviceRes.data as { id: string; device_code: string; status: string; location_id: string | null } | null
  const product = productRes.data as { id: string; price: number | string; is_available: boolean } | null
  if (!device) return fail("Hookah not found.")
  if (device.status === "maintenance") return fail("That hookah is under maintenance.")
  if (!product || !product.is_available) return fail("That flavour isn't available.")

  // Happy hour: the price is the flavour's normal price less any discount running at the pricing moment.
  const quote = await quoteFlavourPrice(ctx.supabase, ctx.tenantId, product.id, Number(product.price), input.pricingAt ?? new Date())

  let settings
  try {
    settings = await loadShishaSettings(ctx.supabase, ctx.tenantId)
  } catch {
    return fail("Couldn't load shisha settings.")
  }

  // Station: explicit choice, else the device's usual station, else none.
  // Only active, non-archived stations of THIS tenant count, and that is the
  // same list the start screens offer, so UI and server always agree.
  const { data: stationRows, error: stationError } = await ctx.supabase
    .from("shisha_locations")
    .select("id, name")
    .eq("tenant_id", ctx.tenantId)
    .eq("is_active", true)
    .is("archived_at", null)
  if (stationError) return fail(stationError.message)
  const activeStations = new Map(((stationRows ?? []) as Array<{ id: string; name: string }>).map((r) => [r.id, r.name]))

  let locationId: string | null = null
  if (input.locationId) {
    if (!activeStations.has(input.locationId)) return fail("That station isn't available.")
    locationId = input.locationId
  } else if (device.location_id && activeStations.has(device.location_id)) {
    locationId = device.location_id
  }

  // Required only when the shop can actually offer a station; otherwise
  // nobody could start a session.
  // A hookah on a lounge pod is found by its pod code, so it needs no station.
  if (settings.requireStation && activeStations.size > 0 && !locationId && !loungeSessionId) {
    return fail("Pick a station for this session.")
  }

  // Link to an existing customer by (tenant_id, phone) — never phone alone,
  // numbers repeat across tenants. No match = walk-in (customer_id null).
  const phone = (input.customerPhone ?? "").replace(/\s+/g, "")
  let customerId: string | null = null
  if (input.customerIdOverride !== undefined) {
    customerId = input.customerIdOverride
  } else if (phone) {
    const { data } = await ctx.supabase
      .from("tenant_customers")
      .select("id")
      .eq("tenant_id", ctx.tenantId)
      .eq("phone", phone)
      .maybeSingle()
    customerId = (data as { id: string } | null)?.id ?? null
  }

  const { data: inserted, error: insertError } = await ctx.supabase
    .from("shisha_sessions")
    .insert([
      {
        tenant_id: ctx.tenantId,
        customer_id: customerId,
        customer_phone: phone || null,
        device_id: device.id,
        product_id: product.id,
        location_id: locationId,
        ...(loungeSessionId ? { lounge_session_id: loungeSessionId } : {}),
        remaining_time_seconds: settings.coalDurationMinutes * 60,
        total_amount: quote.price,
        discount_amount: quote.discount,
        price_rule_name: quote.rule ? quote.rule.name : null,
        status: "active",
        payment_method: paymentMethod,
      },
    ])
    .select("id")
  if (insertError) {
    // The partial unique index: one live session per device.
    if (insertError.code === UNIQUE_VIOLATION) return fail("That hookah already has a live session.")
    return fail(insertError.message)
  }

  // shisha_devices.status is kept in sync by a database trigger, and the session fee
  // event is written by the shisha_sessions_bill_start trigger. Nothing to do here.

  return {
    ok: true,
    sessionId: (inserted as Array<{ id: string }> | null)?.[0]?.id ?? null,
    totalAmount: quote.price,
    deviceCode: device.device_code,
    stationName: locationId ? (activeStations.get(locationId) ?? null) : null,
  }
}

export async function start(ctx: Ctx, input: StartInput): Promise<ShishaActionResult> {
  // customerIdOverride is for server callers only: never take it from the browser.
  const result = await startSessionCore(ctx, { ...input, customerIdOverride: undefined })
  return result.ok ? { ok: true } : result
}

/** A hookah for an occupied lounge pod, linked to that pod session and its member. */
export async function startForPod(
  ctx: Ctx,
  input: StartInput & { customerIdOverride: string | null },
  loungeSessionId: string,
): Promise<ShishaActionResult> {
  const result = await startSessionCore(ctx, input, loungeSessionId)
  return result.ok ? { ok: true } : result
}

interface LiveSessionRow {
  id: string
  device_id: string | null
  product_id: string | null
  remaining_time_seconds: number
  last_refill_time: string
  paused: boolean
  refill_count: number
  total_amount: number | string
  refill_total: number | string
  payment_method: string | null
}

async function loadLiveSession(supabase: ServerClient, tenantId: string, id: string) {
  const { data, error } = await supabase
    .from("shisha_sessions")
    .select("id, device_id, product_id, remaining_time_seconds, last_refill_time, paused, refill_count, total_amount, refill_total, payment_method")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .in("status", SHISHA_LIVE_STATUSES)
    .maybeSingle()
  return {
    error: error?.message ?? null,
    row: data as LiveSessionRow | null,
  }
}

export async function pause(ctx: Ctx, id: string): Promise<ShishaActionResult> {

  const { row, error } = await loadLiveSession(ctx.supabase, ctx.tenantId, id)
  if (error) return fail(error)
  if (!row) return fail("That session has already ended.")
  if (row.paused) return fail("That session is already paused.")

  const remaining = liveRemainingSeconds(
    { paused: false, remainingSeconds: row.remaining_time_seconds, lastRefillTime: row.last_refill_time },
    Date.now(),
  )

  const { data, error: updateError } = await ctx.supabase
    .from("shisha_sessions")
    .update({ status: "paused", remaining_time_seconds: remaining })
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .eq("paused", false)
    .in("status", SHISHA_LIVE_STATUSES)
    .select("id")
  if (updateError) return fail(updateError.message)
  if (!data || data.length === 0) return fail(STALE)
  return { ok: true }
}

export async function resume(ctx: Ctx, id: string): Promise<ShishaActionResult> {

  const { data, error } = await ctx.supabase
    .from("shisha_sessions")
    .update({ status: "active", last_refill_time: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .eq("paused", true)
    .in("status", SHISHA_LIVE_STATUSES)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail(STALE)
  return { ok: true }
}

type RefillCore =
  | { ok: true; charged: number; priceMissing: boolean }
  | { ok: false; error: string }

/**
 * Resets the timer to a full coal duration AND charges the flavour's CURRENT refill
 * price (shisha_products.refill_price; 0 = free) onto the session: total_amount and
 * refill_total both go up by it, in the same conditional UPDATE that bumps refill_count.
 * That UPDATE is guarded by .eq("refill_count", ...), so two staff refilling at once
 * can't both win (one charge, one refill, one fee: the fee event itself is written by
 * the shisha_sessions_bill_refill trigger from the refill_count increase).
 * If the session's flavour was archived or removed, the refill is free and priceMissing is set.
 * Used by the counter's Refill button AND by accepting a refill request.
 */
async function refillSessionCore(ctx: Ctx, id: string): Promise<RefillCore> {
  const { row, error } = await loadLiveSession(ctx.supabase, ctx.tenantId, id)
  if (error) return fail(error)
  if (!row) return fail("That session has already ended.")
  if (row.paused) return fail("Resume the session before refilling it.")

  let settings
  try {
    settings = await loadShishaSettings(ctx.supabase, ctx.tenantId)
  } catch {
    return fail("Couldn't load shisha settings.")
  }

  let charge = 0
  let priceMissing = true
  if (row.product_id) {
    const { data: productData, error: productError } = await ctx.supabase
      .from("shisha_products")
      .select("refill_price, archived_at")
      .eq("id", row.product_id)
      .eq("tenant_id", ctx.tenantId)
      .maybeSingle()
    if (productError) return fail(productError.message)
    const product = productData as { refill_price: number | string | null; archived_at: string | null } | null
    if (product && product.archived_at === null) {
      charge = round2(Number(product.refill_price ?? 0))
      priceMissing = false
    }
  }

  const { data, error: updateError } = await ctx.supabase
    .from("shisha_sessions")
    .update({
      remaining_time_seconds: settings.coalDurationMinutes * 60,
      last_refill_time: new Date().toISOString(),
      refill_count: row.refill_count + 1,
      total_amount: round2(Number(row.total_amount) + charge),
      refill_total: round2(Number(row.refill_total) + charge),
      status: "active",
      // A fresh coal round gets its own "coal almost done" reminder.
      reminder_sent_at: null,
      reminder_status: null,
    })
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .eq("paused", false)
    .eq("refill_count", row.refill_count)
    .in("status", SHISHA_LIVE_STATUSES)
    .select("id")
  if (updateError) return fail(updateError.message)
  if (!data || data.length === 0) return fail(STALE)
  return { ok: true, charged: charge, priceMissing }
}

const REFILL_PRICE_MISSING_WARNING =
  "That flavour was removed from the menu, so this refill was not charged. Add the amount at the counter if needed."

export async function refill(ctx: Ctx, id: string): Promise<ShishaActionResult> {
  const result = await refillSessionCore(ctx, id)
  if (!result.ok) return result
  return {
    ok: true,
    charged: result.charged,
    ...(result.priceMissing ? { warning: REFILL_PRICE_MISSING_WARNING } : {}),
  }
}

type EndCore = { ok: true; totalAmount: number; tipAmount: number } | { ok: false; error: string }

/** Checks a tip from the screen and works out how it is stored. Returns null for "no tip".
 *  The tip's payment method defaults to how the session itself was paid. */
async function resolveTip(
  ctx: Ctx,
  tip: ShishaTipInput | null | undefined,
  sessionMethod: string | null,
): Promise<{ ok: true; tip: { amount: number; method: string | null } | null } | { ok: false; error: string }> {
  if (!tip) return { ok: true, tip: null }
  const amount = cleanPrice(tip.amount)
  if (amount === null || amount > TIP_MAX) return fail("Enter a valid tip amount.")
  if (amount === 0) return { ok: true, tip: null }

  let settings
  try {
    settings = await loadShishaSettings(ctx.supabase, ctx.tenantId)
  } catch {
    return fail("Couldn't load shisha settings.")
  }
  if (!settings.tipsEnabled) return fail("Tips are switched off for this shop.")

  const chosen = tip.method ? PAYMENT_METHODS.find((m) => m.value === tip.method)?.value : undefined
  if (tip.method && !chosen) return fail("Pick a valid payment method for the tip.")
  return { ok: true, tip: { amount, method: chosen ?? sessionMethod } }
}

/** Closes a live session (the device is freed by the shisha_sessions_sync_device trigger).
 *  Used by the counter's End AND by accepting an end_session request.
 *  `tip`: optional tip taken at close, credited to `tipStaffId` (default: whoever is closing it). */
async function endSessionCore(
  ctx: Ctx,
  id: string,
  paymentMethod: string | null,
  tip?: ShishaTipInput | null,
  tipStaffId?: string | null,
): Promise<EndCore> {
  const method = PAYMENT_METHODS.find((m) => m.value === paymentMethod)?.value ?? null
  if (paymentMethod && !method) return fail("Pick a valid payment method.")

  const { row, error } = await loadLiveSession(ctx.supabase, ctx.tenantId, id)
  if (error) return fail(error)
  if (!row) return fail("That session has already ended.")

  // The method the money was taken with: the one chosen now, else the one recorded earlier at the counter.
  const resolved = await resolveTip(ctx, tip, method ?? row.payment_method)
  if (!resolved.ok) return resolved

  // Only write payment_method when one was chosen: "Not recorded" must not
  // wipe a payment already taken at the counter when the session started.
  const update: Record<string, unknown> = { status: "completed", ended_at: new Date().toISOString() }
  if (method) update.payment_method = method
  if (resolved.tip) {
    update.tip_amount = resolved.tip.amount
    update.tip_payment_method = resolved.tip.method
    update.tip_staff_id = tipStaffId !== undefined ? tipStaffId : (ctx.tipId ?? ctx.actorId)
  }

  const { data, error: updateError } = await ctx.supabase
    .from("shisha_sessions")
    .update(update)
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .in("status", SHISHA_LIVE_STATUSES)
    .select("id")
  if (updateError) return fail(updateError.message)
  if (!data || data.length === 0) return fail(STALE)

  return { ok: true, totalAmount: Number(row.total_amount), tipAmount: resolved.tip?.amount ?? 0 }
}

export async function end(
  ctx: Ctx,
  id: string,
  paymentMethod: string | null,
  tip?: ShishaTipInput | null,
): Promise<ShishaActionResult> {
  const result = await endSessionCore(ctx, id, paymentMethod, tip)
  return result.ok ? { ok: true } : result
}

interface RequestRow {
  id: string
  request_type: "order_session" | "maintenance" | "end_session" | "issue_report"
  status: string
  session_id: string | null
  customer_id: string | null
  customer_phone: string | null
  location_name: string | null
  flavour_name: string | null
  device_code: string | null
  amount: number | string | null
  request_data: Record<string, unknown> | null
  created_at: string
}

const REQUEST_STALE = "That request was already handled. Refreshing."

/** Requests filed by floor staff (the mobile POS) carry request_data.source = "floor_pos", and the payment
 *  method staff already took at the table, if any. Everything else is a WhatsApp customer request. */
function floorInfo(req: RequestRow): { isFloor: boolean; paymentMethod: string | null } {
  const data = req.request_data ?? {}
  const method = typeof data.paymentMethod === "string" ? data.paymentMethod : null
  return {
    isFloor: data.source === "floor_pos",
    paymentMethod: PAYMENT_METHODS.find((m) => m.value === method)?.value ?? null,
  }
}

/** Messages the customer about their request. A floor order usually has no phone number (a walk-in at the
 *  table), so there is nobody to message and nothing to warn staff about. */
async function notifyRequest(ctx: Ctx, req: RequestRow, text: string): Promise<string | null> {
  if (!req.customer_phone && floorInfo(req).isFloor) return null
  return notifyShishaCustomer(ctx.tenantId, req.customer_phone, text)
}

/** Loads a request staff may act on. Normally only 'pending'. With `allowPaid`, an order_session that the
 *  customer has already paid online ('paid') is allowed too (that is the "start the session" step). */
async function loadPendingRequest(
  ctx: Ctx,
  id: string,
  opts: { allowPaid?: boolean } = {},
): Promise<{ row: RequestRow } | { error: string }> {
  if (typeof id !== "string" || !UUID_RE.test(id)) return { error: "Request not found." }
  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .select("id, request_type, status, session_id, customer_id, customer_phone, location_name, flavour_name, device_code, amount, request_data, created_at")
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .maybeSingle()
  if (error) return { error: error.message }
  const row = data as RequestRow | null
  if (!row) return { error: "Request not found." }
  if (row.status === "pending") return { row }
  if (row.status === "paid" && row.request_type === "order_session") {
    return opts.allowPaid ? { row } : { error: "This request is already paid. Start the session from the Requests tab." }
  }
  if (row.status === "awaiting_payment") return { error: "This request is waiting for the customer to pay." }
  return { error: REQUEST_STALE }
}

/** pending -> approved, once (or paid -> approved when staff start a paid session).
 *  Returns an error message, or null when this call won. */
async function claimRequest(ctx: Ctx, id: string, from: "pending" | "paid" = "pending"): Promise<string | null> {
  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .update({ status: "approved", responded_at: new Date().toISOString(), handled_by: ctx.actorId })
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .eq("status", from)
    .select("id")
  if (error) return error.message
  if (!data || data.length === 0) return REQUEST_STALE
  return null
}

/** Undo a claim whose work failed, so the request is pending again (and the customer isn't stuck).
 *  `fromStatus`: the status the claim moved it to ('approved', or 'awaiting_payment' for online payment). */
async function releaseRequest(
  ctx: Ctx,
  id: string,
  fromStatus: "approved" | "awaiting_payment" = "approved",
  /** 'paid' when a paid session failed to start: the customer's money is in, so it must go back to paid. */
  backTo: "pending" | "paid" = "pending",
): Promise<void> {
  const { error } = await ctx.supabase
    .from("shisha_requests")
    .update({ status: backTo, responded_at: null, handled_by: null })
    .eq("id", id)
    .eq("tenant_id", ctx.tenantId)
    .eq("status", fromStatus)
  if (error) console.error("[shisha] couldn't release a request after a failed accept", { id, error: error.message })
}

const joinWarnings = (...parts: Array<string | null | undefined>): string | undefined => {
  const text = parts.filter((p): p is string => Boolean(p)).join(" ")
  return text || undefined
}

/**
 * The live session a maintenance / end_session request is about: the one it points at,
 * else (it ended, or the request had none) the SAME customer's single live session.
 * Never another customer's: the fallback matches only this request's customer id / phone.
 */
async function findTargetSession(
  ctx: Ctx,
  req: RequestRow,
): Promise<{ error: string | null; row: LiveSessionRow | null }> {
  if (req.session_id) {
    const direct = await loadLiveSession(ctx.supabase, ctx.tenantId, req.session_id)
    if (direct.error) return { error: direct.error, row: null }
    if (direct.row) return direct
  }

  const phone = (req.customer_phone ?? "").replace(/[^0-9+]/g, "")
  const filters: string[] = []
  if (phone) filters.push(`customer_phone.eq.${phone}`)
  if (req.customer_id && UUID_RE.test(req.customer_id)) filters.push(`customer_id.eq.${req.customer_id}`)
  if (filters.length === 0) return { error: null, row: null }

  const { data, error } = await ctx.supabase
    .from("shisha_sessions")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .in("status", SHISHA_LIVE_STATUSES)
    .or(filters.join(","))
    .limit(2)
  if (error) return { error: error.message, row: null }
  const ids = (data ?? []) as Array<{ id: string }>
  // Zero = nothing live. Two or more = we can't tell which one they mean, so don't guess.
  if (ids.length !== 1) return { error: null, row: null }
  return loadLiveSession(ctx.supabase, ctx.tenantId, ids[0].id)
}

/** Records the session a request ended up acting on. Best-effort: the work is already done. */
async function linkRequestToSession(ctx: Ctx, requestId: string, sessionId: string | null): Promise<void> {
  if (!sessionId) return
  const { error } = await ctx.supabase
    .from("shisha_requests")
    .update({ session_id: sessionId })
    .eq("id", requestId)
    .eq("tenant_id", ctx.tenantId)
  if (error) console.error("[shisha] couldn't link a request to its session", { requestId, error: error.message })
}

export async function acceptRequest(ctx: Ctx, input: {
  requestId: string
  /** order_session: the device staff picked. */
  deviceId?: string | null
  /** order_session: the station staff picked ("" / null = the request's own, then the device's usual). */
  locationId?: string | null
  /** order_session / end_session: how the customer paid, if known. */
  paymentMethod?: string | null
  /** end_session: a tip taken at the table / counter. Credited to the floor staff who filed the close, else the person accepting. */
  tip?: ShishaTipInput | null
}): Promise<ShishaActionResult> {

  const loaded = await loadPendingRequest(ctx, input.requestId, { allowPaid: true })
  if ("error" in loaded) return fail(loaded.error)
  const req = loaded.row

  switch (req.request_type) {
    case "order_session":
      return acceptOrderSession(ctx, req, input)
    case "maintenance":
      return acceptRefillRequest(ctx, req)
    case "end_session":
      // undefined = the screen didn't say: fall back to what floor staff collected at the table.
      // null = the screen said "already paid", which must not be overwritten.
      return acceptEndRequest(
        ctx,
        req,
        input.paymentMethod !== undefined ? input.paymentMethod : floorInfo(req).paymentMethod,
        input.tip ?? null,
      )
    case "issue_report":
      return acceptIssueReport(ctx, req)
    default:
      return fail("Unknown request type.")
  }
}

/** Does this shop take shisha payments online? ready = switch on AND a card provider connected
 *  (the same check the checkout itself uses, so the two can never disagree).
 *  `minAmount` = the smallest amount that provider accepts. A missing shisha_settings row counts as off. */
async function onlinePaymentReady(ctx: Ctx): Promise<{ ready: false } | { ready: true; minAmount: number } | { error: string }> {
  const { data, error } = await ctx.supabase
    .from("shisha_settings")
    .select("online_payment_enabled")
    .eq("tenant_id", ctx.tenantId)
    .maybeSingle()
  if (error) return { error: "Couldn't check the online payment setting. Please try again." }
  if (!(data as { online_payment_enabled: boolean } | null)?.online_payment_enabled) return { ready: false }
  try {
    const option = await getCardOption(ctx.supabase, ctx.tenantId)
    return option ? { ready: true, minAmount: option.minAmount } : { ready: false }
  } catch (err) {
    console.error("[shisha] card connection check failed", { tenantId: ctx.tenantId, error: err instanceof Error ? err.message : String(err) })
    return { error: "Couldn't check the card payment connection. Please try again." }
  }
}

/**
 * Online-payment branch of accepting an order_session request.
 * Returns null when this request should NOT be paid online (caller continues with the normal flow),
 * otherwise the final result for staff.
 */
async function tryApproveForPayment(ctx: Ctx, req: RequestRow): Promise<ShishaActionResult | null> {
  const online = await onlinePaymentReady(ctx)
  if ("error" in online) return fail(online.error)
  if (!online.ready) return null
  if (!req.flavour_name) return null // the normal flow explains this to staff

  // The flavour and its price as they are NOW: the customer pays today's price, not the quoted one.
  const { data: productData, error: productError } = await ctx.supabase
    .from("shisha_products")
    .select("id, name, price, is_available")
    .eq("tenant_id", ctx.tenantId)
    .eq("name", req.flavour_name)
    .is("archived_at", null)
    .limit(1)
    .maybeSingle()
  if (productError) return fail(productError.message)
  const product = productData as { id: string; name: string; price: number | string; is_available: boolean } | null
  if (!product) {
    return fail(`"${req.flavour_name}" is no longer on the menu. Reject this request, or start a session at the counter.`)
  }
  if (!product.is_available) return fail(`"${product.name}" is out of stock. Mark it in stock, or reject this request.`)

  // Happy hour: the discount running when the customer asked is the one they get.
  const price = (await quoteFlavourPrice(ctx.supabase, ctx.tenantId, product.id, Number(product.price), new Date(req.created_at))).price
  // Under the card provider's minimum (or free): no card link is possible, so use the normal counter flow.
  if (!(price >= online.minAmount)) return null

  // Claim: pending -> awaiting_payment, once. Also records the price the customer is being asked to pay.
  const { data: claimed, error: claimError } = await ctx.supabase
    .from("shisha_requests")
    .update({ status: "awaiting_payment", responded_at: new Date().toISOString(), handled_by: ctx.actorId, amount: price })
    .eq("id", req.id)
    .eq("tenant_id", ctx.tenantId)
    .eq("status", "pending")
    .select("id")
  if (claimError) return fail(claimError.message)
  if (!claimed || claimed.length === 0) return fail(REQUEST_STALE)

  const checkout = await startShishaCardCheckout({
    supabase: ctx.supabase,
    tenantId: ctx.tenantId,
    requestId: req.id,
    customerId: req.customer_id,
    amount: price,
    flavourName: product.name,
  })
  if (!checkout.ok) {
    // No link exists, so nobody can pay: put it back so staff can retry or reject.
    await releaseRequest(ctx, req.id, "awaiting_payment")
    return fail(checkout.message)
  }

  const notifyWarning = await notifyRequest(
    ctx,
    req,
    messages.requestApprovedPleasePay({
      station: req.location_name,
      flavour: product.name,
      price,
      url: checkout.url,
      testMode: checkout.mode === "test",
    }),
  )
  // The customer could not be messaged: give staff the link so they can pass it on.
  const warning = notifyWarning ? `${notifyWarning} Payment link: ${checkout.url}` : null
  return {
    ok: true,
    message: `Payment link sent (${messages.formatRands(price)}). The session can start once it's paid.`,
    ...(warning ? { warning } : {}),
  }
}

async function acceptOrderSession(
  ctx: Ctx,
  req: RequestRow,
  input: { deviceId?: string | null; locationId?: string | null; paymentMethod?: string | null },
): Promise<ShishaActionResult> {
  // A request the customer already paid online: staff only pick the hookah (and station) here.
  const alreadyPaid = req.status === "paid"

  // Online payment first: it needs no hookah yet. null = not applicable, carry on as before.
  // Floor orders are handled by staff at the table (paid there, or paid at the counter), so they never get a link.
  const floor = floorInfo(req)
  if (!alreadyPaid && !floor.isFloor) {
    const paying = await tryApproveForPayment(ctx, req)
    if (paying) return paying
  }

  if (!input.deviceId) return fail("Pick a hookah for this session.")
  // Paid online = paid by card, whatever the screen sent.
  const paymentMethod = alreadyPaid
    ? "card"
    : (PAYMENT_METHODS.find((m) => m.value === (input.paymentMethod ?? floor.paymentMethod))?.value ?? null)
  if (!alreadyPaid && input.paymentMethod && !paymentMethod) return fail("Pick a valid payment method.")
  if (!req.flavour_name) return fail("This request has no flavour. Reject it, or start the session at the counter.")

  // The flavour as it is NOW (the customer is charged today's price, not the quoted one).
  const { data: productData, error: productError } = await ctx.supabase
    .from("shisha_products")
    .select("id, name, is_available")
    .eq("tenant_id", ctx.tenantId)
    .eq("name", req.flavour_name)
    .is("archived_at", null)
    .limit(1)
    .maybeSingle()
  if (productError) return fail(productError.message)
  const product = productData as { id: string; name: string; is_available: boolean } | null
  // A paid request can't simply be rejected (the customer's money is in), so don't suggest it.
  if (!product) {
    return fail(
      alreadyPaid
        ? `"${req.flavour_name}" is no longer on the menu, but this request is already paid. Put it back on the menu to start the session.`
        : `"${req.flavour_name}" is no longer on the menu. Reject this request, or start a session at the counter.`,
    )
  }
  if (!product.is_available) {
    return fail(
      alreadyPaid
        ? `"${product.name}" is out of stock, but this request is already paid. Mark it in stock to start the session.`
        : `"${product.name}" is out of stock. Mark it in stock, or reject this request.`,
    )
  }

  // Station: what staff picked, else the one the customer asked for (by name, if it's still active).
  let locationId = input.locationId || null
  if (!locationId && req.location_name) {
    const { data: stationData, error: stationError } = await ctx.supabase
      .from("shisha_locations")
      .select("id")
      .eq("tenant_id", ctx.tenantId)
      .eq("name", req.location_name)
      .eq("is_active", true)
      .is("archived_at", null)
      .limit(1)
      .maybeSingle()
    if (stationError) return fail(stationError.message)
    locationId = (stationData as { id: string } | null)?.id ?? null
  }

  const claimError = await claimRequest(ctx, req.id, alreadyPaid ? "paid" : "pending")
  if (claimError) return fail(claimError)

  const started = await startSessionCore(ctx, {
    deviceId: input.deviceId,
    productId: product.id,
    customerPhone: req.customer_phone ?? "",
    customerIdOverride: req.customer_id,
    locationId,
    paymentMethod,
    pricingAt: new Date(req.created_at),
  })
  if (!started.ok) {
    await releaseRequest(ctx, req.id, "approved", alreadyPaid ? "paid" : "pending")
    return started
  }

  await linkRequestToSession(ctx, req.id, started.sessionId)
  const warning = await notifyRequest(
    ctx,
    req,
    messages.requestAcceptedSession({
      station: started.stationName,
      flavour: product.name,
      deviceCode: started.deviceCode,
      price: started.totalAmount,
    }),
  )
  return { ok: true, message: `Session started on ${started.deviceCode}.`, ...(warning ? { warning } : {}) }
}

async function acceptRefillRequest(ctx: Ctx, req: RequestRow): Promise<ShishaActionResult> {
  const target = await findTargetSession(ctx, req)
  if (target.error) return fail(target.error)
  if (!target.row) return fail("This customer has no live session any more. Reject the request.")
  if (target.row.paused) return fail("That session is paused. Resume it first, then accept the refill.")

  const claimError = await claimRequest(ctx, req.id)
  if (claimError) return fail(claimError)

  const refilled = await refillSessionCore(ctx, target.row.id)
  if (!refilled.ok) {
    await releaseRequest(ctx, req.id)
    return refilled
  }

  await linkRequestToSession(ctx, req.id, target.row.id)
  const notifyWarning = await notifyRequest(
    ctx,
    req,
    messages.requestAcceptedRefill(refilled.charged),
  )
  const warning = joinWarnings(refilled.priceMissing ? REFILL_PRICE_MISSING_WARNING : null, notifyWarning)
  return {
    ok: true,
    charged: refilled.charged,
    message:
      refilled.charged > 0
        ? `Refill added · ${messages.formatRands(refilled.charged)} charged.`
        : "Refill added (no charge).",
    ...(warning ? { warning } : {}),
  }
}

async function acceptEndRequest(
  ctx: Ctx,
  req: RequestRow,
  paymentMethod: string | null,
  tip: ShishaTipInput | null,
): Promise<ShishaActionResult> {
  const target = await findTargetSession(ctx, req)
  if (target.error) return fail(target.error)
  if (!target.row) return fail("That session has already ended. Reject the request to clear it.")

  const claimError = await claimRequest(ctx, req.id)
  if (claimError) return fail(claimError)

  // A tip belongs to the floor staff member who served the table, when the close was filed from the mobile POS.
  const floorStaffId = floorInfo(req).isFloor ? (req.request_data?.staffId ?? null) : null
  const tipStaffId = typeof floorStaffId === "string" && UUID_RE.test(floorStaffId) ? floorStaffId : (ctx.tipId ?? ctx.actorId)

  const ended = await endSessionCore(ctx, target.row.id, paymentMethod, tip, tipStaffId)
  if (!ended.ok) {
    await releaseRequest(ctx, req.id)
    return ended
  }

  await linkRequestToSession(ctx, req.id, target.row.id)
  const warning = await notifyRequest(ctx, req, messages.requestAcceptedEnd(ended.totalAmount, ended.tipAmount))
  return { ok: true, message: "Session ended.", ...(warning ? { warning } : {}) }
}

async function acceptIssueReport(ctx: Ctx, req: RequestRow): Promise<ShishaActionResult> {
  const claimError = await claimRequest(ctx, req.id)
  if (claimError) return fail(claimError)
  const warning = await notifyShishaCustomer(ctx.tenantId, req.customer_phone, messages.REQUEST_ACCEPTED_ISSUE)
  return { ok: true, message: "Issue marked as handled.", ...(warning ? { warning } : {}) }
}

export async function rejectRequest(ctx: Ctx, requestId: string, reason?: string | null): Promise<ShishaActionResult> {

  const trimmed = typeof reason === "string" ? reason.trim() : ""
  const cleanedReason = trimmed ? cleanText(trimmed, 200) : null
  if (trimmed && !cleanedReason) return fail("The reason is too long (200 characters max).")

  const loaded = await loadPendingRequest(ctx, requestId)
  if ("error" in loaded) return fail(loaded.error)
  const req = loaded.row

  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .update({
      status: "rejected",
      responded_at: new Date().toISOString(),
      handled_by: ctx.actorId,
      rejection_reason: cleanedReason,
    })
    .eq("id", req.id)
    .eq("tenant_id", ctx.tenantId)
    .eq("status", "pending")
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail(REQUEST_STALE)

  const warning = await notifyRequest(ctx, req, messages.requestRejected(cleanedReason))
  return { ok: true, message: "Request rejected.", ...(warning ? { warning } : {}) }
}

