// app/admin/shisha/actions.ts
"use server"

/**
 * Server Actions for the Shisha tab.
 * -----------------------------------
 * Same two layers as app/admin/actions.ts, plus a third for module access:
 *   1. requireTenantPermission() proves the signed-in user holds the key
 *      (shisha.view / shisha.operate / shisha.manage) for THEIR tenant. The
 *      tenantId is taken from the membership, never from the client.
 *   2. isTenantModuleEnabled() proves the shisha module is switched on for the
 *      tenant (tenant_modules, opt-in). Shisha has its own usage billing and is
 *      NOT part of any zozoQ plan, so the plan check is skipped (requirePlan:
 *      false). A switch-off shuts the actions off even if the UI is stale.
 *   3. Every query below is scoped with .eq("tenant_id", tenantId): these run
 *      on the service-role client, so RLS is not protecting them.
 *
 * Deliberately NOT here (yet):
 *   - revalidatePath("/admin"): ShishaManager loads and polls its own data via
 *     refreshShisha(), so mutations don't need to re-run the whole admin page.
 *   - staff_activity_logs entries: that table's category CHECK and the
 *     AdminActivityCategory type don't have 'shisha' yet.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"
import { isModuleEnabled } from "@/lib/tenant/modules"
import * as messages from "@/lib/services/messages/shisha"
import { notifyShishaCustomer } from "@/lib/services/shisha-notify"
import { getCardOption } from "@/lib/payments/card"
import { startShishaCardCheckout } from "@/lib/payments/shisha-checkout"
import { quoteFlavourPrice } from "@/lib/services/shisha-happy-hour"
import { loadShishaSettings, loadShishaSnapshot } from "./shisha-data"
import {
  PAYMENT_METHODS,
  SHISHA_LIVE_STATUSES,
  STOCK_GRAMS_MAX,
  TIP_MAX,
  liveRemainingSeconds,
  type ShishaActionResult,
  type ShishaFloorRecent,
  type ShishaSnapshot,
  type ShishaTipInput,
} from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Scoped =
  | { ok: true; supabase: ServerClient; tenantId: string; actorId: string | null }
  | { ok: false; error: string }
/** What the shared helpers need from a successful scoped() call. */
type Ctx = { supabase: ServerClient; tenantId: string; actorId: string | null }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The signed-in staff member's user id, for "handled by". Reads the first uuid-shaped
 *  id the membership exposes; null if it has none (the request is still handled, just
 *  without a name on it). */
function memberUserId(member: unknown): string | null {
  const m = (member ?? {}) as Record<string, unknown>
  for (const key of ["userId", "profileId", "user_id", "profile_id"]) {
    const v = m[key]
    if (typeof v === "string" && UUID_RE.test(v)) return v
  }
  return null
}

const round2 = (n: number): number => Math.round(n * 100) / 100

const UNIQUE_VIOLATION = "23505"

async function scoped(permission: PermissionKey): Promise<Scoped> {
  const check = await requireTenantPermission(permission)
  if (!check.ok) return { ok: false, error: check.error }

  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }

  const tenantId = check.member.tenantId
  // Tenant has shisha switched on (tenant_modules row with enabled = true;
  // opt-in, so no row = off). Not plan-gated: billed separately per session
  // and refill. Fails closed on any error.
  if (
    !(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))
  ) {
    return { ok: false, error: "Shisha isn't switched on for your business." }
  }

  return { ok: true, supabase, tenantId, actorId: memberUserId(check.member) }
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

// ---- input cleaning ---------------------------------------------------------

function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim().replace(/\s+/g, " ")
  return v.length > 0 && v.length <= max ? v : null
}

function cleanPrice(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 100_000) return null
  return Math.round(raw * 100) / 100
}

function cleanInt(raw: unknown, min: number, max: number): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null
}

/** A station id from the client must belong to this tenant. */
async function stationBelongsToTenant(supabase: ServerClient, tenantId: string, id: string): Promise<boolean> {
  const { data } = await supabase
    .from("shisha_locations")
    .select("id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .is("archived_at", null)
    .maybeSingle()
  return Boolean(data)
}

async function deviceHasLiveSession(supabase: ServerClient, tenantId: string, deviceId: string): Promise<boolean> {
  const { count } = await supabase
    .from("shisha_sessions")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("device_id", deviceId)
    .in("status", SHISHA_LIVE_STATUSES)
  return (count ?? 0) > 0
}

// ============================================================================
// Read
// ============================================================================

/** Full snapshot for the Shisha tab: first load and the periodic refresh.
 *  Read-only; deliberately no revalidatePath (same reasoning as refreshQueue). */
export async function refreshShisha(): Promise<
  { ok: true; snapshot: ShishaSnapshot } | { ok: false; error: string }
> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s
  try {
    // The fee ledger is only shown to shisha.manage (service-role client, so
    // this check is the guard, not RLS).
    const canSeeUsage = (await requireTenantPermission("shisha.manage")).ok
    const snapshot = await loadShishaSnapshot(s.supabase, s.tenantId, { includeUsage: canSeeUsage })
    // Mobile POS add-on only: what happened to the requests floor staff filed lately.
    if (await isModuleEnabled(s.tenantId, "shisha_pos")) {
      snapshot.floorRecent = await loadFloorRecent(s.supabase, s.tenantId)
    }
    return { ok: true, snapshot }
  } catch (err) {
    console.error("[shisha] refreshShisha failed", { tenantId: s.tenantId, error: err })
    return fail("Couldn't load shisha data.")
  }
}

/** Requests floor staff filed in the last 30 minutes, newest first. Best effort: the floor POS works
 *  without it, so a failed read just returns nothing. */
async function loadFloorRecent(supabase: ServerClient, tenantId: string): Promise<ShishaFloorRecent[]> {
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

// ============================================================================
// Sessions (shisha.operate)
//
// Timer model: remaining_time_seconds is the time left AT last_refill_time,
// which is the timer anchor (set on start, refill and resume). While running,
// live remaining = remaining_time_seconds - (now - last_refill_time). Pausing
// freezes that value into remaining_time_seconds; resuming re-anchors to now.
// Every state change is a conditional UPDATE ... .select("id") so two staff
// acting on the same session can't both win.
// ============================================================================

const STALE = "That session changed — refreshing."

interface StartInput {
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
  if (settings.requireStation && activeStations.size > 0 && !locationId) {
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

export async function startSession(input: StartInput): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  const result = await startSessionCore(s, input)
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

export async function pauseSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s

  const { row, error } = await loadLiveSession(s.supabase, s.tenantId, id)
  if (error) return fail(error)
  if (!row) return fail("That session has already ended.")
  if (row.paused) return fail("That session is already paused.")

  const remaining = liveRemainingSeconds(
    { paused: false, remainingSeconds: row.remaining_time_seconds, lastRefillTime: row.last_refill_time },
    Date.now(),
  )

  const { data, error: updateError } = await s.supabase
    .from("shisha_sessions")
    .update({ status: "paused", remaining_time_seconds: remaining })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .eq("paused", false)
    .in("status", SHISHA_LIVE_STATUSES)
    .select("id")
  if (updateError) return fail(updateError.message)
  if (!data || data.length === 0) return fail(STALE)
  return { ok: true }
}

export async function resumeSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s

  const { data, error } = await s.supabase
    .from("shisha_sessions")
    .update({ status: "active", last_refill_time: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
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

export async function refillSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  const result = await refillSessionCore(s, id)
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
    update.tip_staff_id = tipStaffId !== undefined ? tipStaffId : ctx.actorId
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

export async function endSession(
  id: string,
  paymentMethod: string | null,
  tip?: ShishaTipInput | null,
): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  const result = await endSessionCore(s, id, paymentMethod, tip)
  return result.ok ? { ok: true } : result
}

// ============================================================================
// Flavours (shisha.manage)
// ============================================================================

/** Stock settings sent with a flavour. Every field is optional so older callers keep working. */
export interface FlavourStockInput {
  trackStock?: boolean
  /** Tobacco one session uses. */
  gramsPerSession?: number
  /** Size of one tin (g) and what it costs: both are needed for profit figures. null = not set. */
  tinGrams?: number | null
  costPerTin?: number | null
  lowStockGrams?: number
  /** Add only: how much is on the shelf now. */
  startingGrams?: number
}

type CleanStock = { ok: true; columns: Record<string, unknown>; startingGrams: number } | { ok: false; error: string }

function gramsValue(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min || raw > max) return null
  return Math.round(raw * 10) / 10
}

/** Checks the stock part of the flavour form and turns it into column values (only the fields that were sent). */
function cleanStock(input: FlavourStockInput | undefined): CleanStock {
  const columns: Record<string, unknown> = {}
  let startingGrams = 0
  if (!input) return { ok: true, columns, startingGrams }

  if (input.trackStock !== undefined) {
    if (typeof input.trackStock !== "boolean") return fail("Stock tracking must be on or off.")
    columns.track_stock = input.trackStock
  }
  if (input.gramsPerSession !== undefined) {
    const g = gramsValue(input.gramsPerSession, 0, 1000)
    if (g === null) return fail("Grams per session must be between 0 and 1000.")
    columns.grams_per_session = g
  }
  if (input.tinGrams !== undefined) {
    if (input.tinGrams === null) columns.tin_grams = null
    else {
      const g = gramsValue(input.tinGrams, 0.1, 100_000)
      if (g === null) return fail("Tin size must be more than 0 grams.")
      columns.tin_grams = g
    }
  }
  if (input.costPerTin !== undefined) {
    if (input.costPerTin === null) columns.cost_per_tin = null
    else {
      const c = cleanPrice(input.costPerTin)
      if (c === null) return fail("Tin cost must be 0 or more.")
      columns.cost_per_tin = c
    }
  }
  if (input.lowStockGrams !== undefined) {
    const g = gramsValue(input.lowStockGrams, 0, STOCK_GRAMS_MAX)
    if (g === null) return fail("The low-stock warning must be 0 grams or more.")
    columns.low_stock_grams = g
  }
  if (input.startingGrams !== undefined) {
    const g = gramsValue(input.startingGrams, 0, STOCK_GRAMS_MAX)
    if (g === null) return fail("Stock on hand must be 0 grams or more.")
    startingGrams = g
  }
  return { ok: true, columns, startingGrams }
}

export async function addFlavour(input: {
  name: string
  price: number
  /** What each refill costs. Omitted = 0 (free refills). */
  refillPrice?: number
  stock?: FlavourStockInput
}): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const name = cleanText(input.name, 80)
  if (!name) return fail("Flavour name is required (80 characters max).")
  const price = cleanPrice(input.price)
  if (price === null) return fail("Price must be 0 or more.")
  const refillPrice = cleanPrice(input.refillPrice ?? 0)
  if (refillPrice === null) return fail("Refill price must be 0 or more.")
  const stock = cleanStock(input.stock)
  if (!stock.ok) return stock

  const { data: inserted, error } = await s.supabase
    .from("shisha_products")
    .insert([{ tenant_id: s.tenantId, name, price, refill_price: refillPrice, ...stock.columns }])
    .select("id")
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `"${name}" already exists.` : error.message)

  // Opening stock goes through the same function as a restock, so the ledger shows where the number came from.
  const newId = (inserted as Array<{ id: string }> | null)?.[0]?.id
  if (newId && stock.startingGrams > 0) {
    const { error: stockError } = await s.supabase.rpc("shisha_adjust_flavour_stock", {
      p_tenant: s.tenantId,
      p_product: newId,
      p_mode: "restock",
      p_grams: stock.startingGrams,
      p_cost_per_tin: null,
      p_note: "Opening stock",
      p_by: s.actorId,
    })
    if (stockError) return { ok: true, warning: "The flavour was added, but its opening stock couldn't be saved. Use Restock to add it." }
  }
  return { ok: true }
}

export async function updateFlavour(
  id: string,
  input: { name: string; price: number; /** Omitted = leave the stored refill price alone. */ refillPrice?: number; stock?: FlavourStockInput },
): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const name = cleanText(input.name, 80)
  if (!name) return fail("Flavour name is required (80 characters max).")
  const price = cleanPrice(input.price)
  if (price === null) return fail("Price must be 0 or more.")
  const changes: Record<string, unknown> = { name, price }
  if (input.refillPrice !== undefined) {
    const refillPrice = cleanPrice(input.refillPrice)
    if (refillPrice === null) return fail("Refill price must be 0 or more.")
    changes.refill_price = refillPrice
  }
  const stock = cleanStock(input.stock)
  if (!stock.ok) return stock
  Object.assign(changes, stock.columns)

  const { data, error } = await s.supabase
    .from("shisha_products")
    .update(changes)
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `"${name}" already exists.` : error.message)
  if (!data || data.length === 0) return fail("Flavour not found.")
  return { ok: true }
}

/**
 * Adds tobacco to a flavour's stock, or corrects the count.
 *   mode "restock": `grams` is ADDED (the screen turns "3 tins" into grams). `costPerTin` (optional) becomes the flavour's
 *                   tin price from now on.
 *   mode "count":   `grams` is the NEW total on the shelf; the difference is recorded as a correction.
 * A restock that lifts a sold-out flavour above zero puts it back on sale.
 */
export async function restockFlavour(input: {
  id: string
  mode: "restock" | "count"
  grams: number
  costPerTin?: number | null
  note?: string | null
}): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (typeof input.id !== "string" || !UUID_RE.test(input.id)) return fail("Flavour not found.")
  if (input.mode !== "restock" && input.mode !== "count") return fail("Something went wrong. Please try again.")
  const grams = gramsValue(input.grams, input.mode === "restock" ? 0.1 : 0, STOCK_GRAMS_MAX)
  if (grams === null) {
    return fail(input.mode === "restock" ? "Enter how much you are adding (more than 0 grams)." : "Enter the grams on the shelf (0 or more).")
  }
  let costPerTin: number | null = null
  if (input.mode === "restock" && input.costPerTin !== undefined && input.costPerTin !== null) {
    costPerTin = cleanPrice(input.costPerTin)
    if (costPerTin === null) return fail("Tin cost must be 0 or more.")
  }
  const note = cleanText(input.note, 200)

  const { error } = await s.supabase.rpc("shisha_adjust_flavour_stock", {
    p_tenant: s.tenantId,
    p_product: input.id,
    p_mode: input.mode === "restock" ? "restock" : "adjustment",
    p_grams: grams,
    p_cost_per_tin: costPerTin,
    p_note: note,
    p_by: s.actorId,
  })
  if (error) {
    return fail(/flavour not found/i.test(error.message) ? "Flavour not found." : "Couldn't update the stock. Please try again.")
  }
  return { ok: true }
}

export async function setFlavourAvailable(id: string, available: boolean): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("shisha_products")
    .update({ is_available: available })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Flavour not found.")
  return { ok: true }
}

/** Soft delete: sessions keep pointing at it, so history and analytics survive. */
export async function archiveFlavour(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("shisha_products")
    .update({ archived_at: new Date().toISOString(), is_available: false })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Flavour not found.")
  return { ok: true }
}

// ============================================================================
// Devices (shisha.manage)
// ============================================================================

interface DeviceInput {
  deviceCode: string
  deviceName: string
  locationId: string | null
}

export async function addDevice(input: DeviceInput): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const code = cleanText(input.deviceCode, 30)?.toUpperCase()
  if (!code) return fail("Hookah code is required (30 characters max).")
  const name = input.deviceName.trim() === "" ? null : cleanText(input.deviceName, 80)
  if (input.deviceName.trim() !== "" && !name) return fail("Hookah name is too long (80 characters max).")
  if (input.locationId && !(await stationBelongsToTenant(s.supabase, s.tenantId, input.locationId))) {
    return fail("Station not found.")
  }

  const { error } = await s.supabase.from("shisha_devices").insert([
    { tenant_id: s.tenantId, device_code: code, device_name: name, location_id: input.locationId },
  ])
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `Hookah "${code}" already exists.` : error.message)
  return { ok: true }
}

export async function updateDevice(id: string, input: DeviceInput): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const code = cleanText(input.deviceCode, 30)?.toUpperCase()
  if (!code) return fail("Hookah code is required (30 characters max).")
  const name = input.deviceName.trim() === "" ? null : cleanText(input.deviceName, 80)
  if (input.deviceName.trim() !== "" && !name) return fail("Hookah name is too long (80 characters max).")
  if (input.locationId && !(await stationBelongsToTenant(s.supabase, s.tenantId, input.locationId))) {
    return fail("Station not found.")
  }

  const { data, error } = await s.supabase
    .from("shisha_devices")
    .update({ device_code: code, device_name: name, location_id: input.locationId })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `Hookah "${code}" already exists.` : error.message)
  if (!data || data.length === 0) return fail("Hookah not found.")
  return { ok: true }
}

export async function setDeviceMaintenance(id: string, inMaintenance: boolean): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (inMaintenance && (await deviceHasLiveSession(s.supabase, s.tenantId, id))) {
    return fail("End the live session on this hookah first.")
  }
  const { data, error } = await s.supabase
    .from("shisha_devices")
    .update({ status: inMaintenance ? "maintenance" : "available" })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Hookah not found.")
  return { ok: true }
}

export async function archiveDevice(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (await deviceHasLiveSession(s.supabase, s.tenantId, id)) return fail("End the live session on this hookah first.")
  const { data, error } = await s.supabase
    .from("shisha_devices")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Hookah not found.")
  return { ok: true }
}

// ============================================================================
// Stations (shisha.manage)
// ============================================================================

export async function addStation(input: { name: string }): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const name = cleanText(input.name, 80)
  if (!name) return fail("Station name is required (80 characters max).")
  const { error } = await s.supabase.from("shisha_locations").insert([{ tenant_id: s.tenantId, name }])
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `"${name}" already exists.` : error.message)
  return { ok: true }
}

export async function updateStation(id: string, input: { name: string }): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const name = cleanText(input.name, 80)
  if (!name) return fail("Station name is required (80 characters max).")
  const { data, error } = await s.supabase
    .from("shisha_locations")
    .update({ name })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.code === UNIQUE_VIOLATION ? `"${name}" already exists.` : error.message)
  if (!data || data.length === 0) return fail("Station not found.")
  return { ok: true }
}

export async function setStationActive(id: string, active: boolean): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("shisha_locations")
    .update({ is_active: active })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Station not found.")
  return { ok: true }
}

/** Soft delete. Devices at the station are detached (location cleared) so
 *  nothing active points at an archived station; past sessions keep it. */
export async function archiveStation(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s

  const { error: detachError } = await s.supabase
    .from("shisha_devices")
    .update({ location_id: null })
    .eq("tenant_id", s.tenantId)
    .eq("location_id", id)
  if (detachError) return fail(detachError.message)

  const { data, error } = await s.supabase
    .from("shisha_locations")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Station not found.")
  return { ok: true }
}

// ============================================================================
// Settings (shisha.manage)
// ============================================================================

export async function updateShishaSettings(input: {
  coalDurationMinutes: number
  refillThresholdMinutes: number
  /** Optional so older callers keep working; when omitted the stored value is left alone. */
  requireStation?: boolean
  tipsEnabled?: boolean
  refillReminderEnabled?: boolean
  businessDayStartHour?: number
}): Promise<ShishaActionResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const duration = cleanInt(input.coalDurationMinutes, 5, 480)
  if (duration === null) return fail("Session length must be a whole number between 5 and 480 minutes.")
  const threshold = cleanInt(input.refillThresholdMinutes, 1, 120)
  if (threshold === null) return fail("Refill warning must be a whole number between 1 and 120 minutes.")
  if (threshold >= duration) return fail("The refill warning must be shorter than the session length.")

  if (input.requireStation !== undefined && typeof input.requireStation !== "boolean") {
    return fail("Station requirement must be on or off.")
  }

  for (const flag of [input.tipsEnabled, input.refillReminderEnabled]) {
    if (flag !== undefined && typeof flag !== "boolean") return fail("Those options must be on or off.")
  }
  if (input.businessDayStartHour !== undefined && cleanInt(input.businessDayStartHour, 0, 23) === null) {
    return fail("The business day must start at a whole hour between 0 and 23.")
  }

  // Upsert writes only the columns present, so an omitted require_station keeps
  // its stored value (or the column default for a brand-new row).
  const row: Record<string, unknown> = {
    tenant_id: s.tenantId,
    coal_duration_minutes: duration,
    refill_threshold_minutes: threshold,
  }
  if (input.requireStation !== undefined) row.require_station = input.requireStation
  if (input.tipsEnabled !== undefined) row.tips_enabled = input.tipsEnabled
  if (input.refillReminderEnabled !== undefined) row.refill_reminder_enabled = input.refillReminderEnabled
  if (input.businessDayStartHour !== undefined) row.business_day_start_hour = input.businessDayStartHour

  const { error } = await s.supabase.from("shisha_settings").upsert([row], { onConflict: "tenant_id" })
  if (error) return fail(error.message)
  return { ok: true }
}

// ============================================================================
// Requests from WhatsApp (shisha.operate)
//
// A customer's request sits in shisha_requests as 'pending'. Staff accept or reject it
// here. Race safety: a request leaves 'pending' exactly once, through a conditional
// UPDATE (... .eq("status", "pending").select("id")): if two staff click at once, one
// UPDATE returns a row and the other returns nothing ("already handled"). The work
// itself (create session / refill / end) reuses the SAME helpers the counter uses, so it
// has the same guards: one live session per device (partial unique index), refill_count
// compare-and-set, status-guarded end.
//
// Order of operations on accept:
//   1. read + validate what we can WITHOUT changing anything (flavour, target session...)
//   2. claim the request (pending -> approved)
//   3. do the work through the shared helper
//   4. if the work fails, put the request back to 'pending' so staff can retry or reject
//      (it never stays "approved" with nothing done)
//   5. message the customer; a failed send only produces a warning, never an undo.
// Fee events are written by the database triggers off steps 3's INSERT / refill_count
// change, so exactly one fee per accepted request and none for reject / issue / end.
//
// ONLINE PAYMENT (order_session only): when the shop has shisha_settings.online_payment_enabled
// AND an active Yoco connection, accepting does NOT pick a hookah or start a session. It moves the
// request pending -> awaiting_payment (same compare-and-set guard, so a double tap runs once),
// creates the Yoco link and WhatsApps it to the customer. The webhook marks it 'paid' later
// (Phase 3) and staff then pick the hookah. If the link can't be made, the request goes back to
// 'pending'. With the switch off, no Yoco, or an amount under Yoco's minimum, accepting works
// exactly as before.
// ============================================================================

const REQUEST_STALE = "That request was already handled. Refreshing."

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

export async function acceptShishaRequest(input: {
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
  const s = await scoped("shisha.operate")
  if (!s.ok) return s

  const loaded = await loadPendingRequest(s, input.requestId, { allowPaid: true })
  if ("error" in loaded) return fail(loaded.error)
  const req = loaded.row

  switch (req.request_type) {
    case "order_session":
      return acceptOrderSession(s, req, input)
    case "maintenance":
      return acceptRefillRequest(s, req)
    case "end_session":
      // undefined = the screen didn't say: fall back to what floor staff collected at the table.
      // null = the screen said "already paid", which must not be overwritten.
      return acceptEndRequest(
        s,
        req,
        input.paymentMethod !== undefined ? input.paymentMethod : floorInfo(req).paymentMethod,
        input.tip ?? null,
      )
    case "issue_report":
      return acceptIssueReport(s, req)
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
  const tipStaffId = typeof floorStaffId === "string" && UUID_RE.test(floorStaffId) ? floorStaffId : ctx.actorId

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

export async function rejectShishaRequest(requestId: string, reason?: string | null): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s

  const trimmed = typeof reason === "string" ? reason.trim() : ""
  const cleanedReason = trimmed ? cleanText(trimmed, 200) : null
  if (trimmed && !cleanedReason) return fail("The reason is too long (200 characters max).")

  const loaded = await loadPendingRequest(s, requestId)
  if ("error" in loaded) return fail(loaded.error)
  const req = loaded.row

  const { data, error } = await s.supabase
    .from("shisha_requests")
    .update({
      status: "rejected",
      responded_at: new Date().toISOString(),
      handled_by: s.actorId,
      rejection_reason: cleanedReason,
    })
    .eq("id", req.id)
    .eq("tenant_id", s.tenantId)
    .eq("status", "pending")
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail(REQUEST_STALE)

  const warning = await notifyRequest(s, req, messages.requestRejected(cleanedReason))
  return { ok: true, message: "Request rejected.", ...(warning ? { warning } : {}) }
}

// ============================================================================
// Floor POS: floor staff file requests; the counter approves them
// ============================================================================
// Staff walking the floor never start or change a session themselves. Each tap files the same kind of
// shisha_requests row a WhatsApp customer would (tagged request_data.source = "floor_pos"), and the counter
// accepts it with the normal Accept flow, so one person still signs off everything. Needs shisha.operate AND the
// "Shisha mobile POS" add-on (platform admin > Modules); both are re-checked on every call.

async function floorScoped(): Promise<Scoped> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  if (!(await isModuleEnabled(s.tenantId, "shisha_pos"))) {
    return { ok: false, error: "The Shisha mobile POS isn't switched on for your business." }
  }
  return s
}

/** A per-tap id the screen makes up, so a retry after a dropped connection can't file the order twice. */
const CLIENT_REF_RE = /^[A-Za-z0-9-]{8,64}$/
const FLOOR_SENT = "Sent to the counter."

/** First name of the signed-in staff member, shown on the request ("Floor · Thandi"). Best effort. */
async function floorStaffName(ctx: Ctx): Promise<string | null> {
  if (!ctx.actorId) return null
  const { data } = await ctx.supabase.from("profiles").select("full_name").eq("id", ctx.actorId).maybeSingle()
  const full = (data as { full_name: string | null } | null)?.full_name?.trim()
  return full ? full.split(/\s+/)[0].slice(0, 30) : null
}

/** Has a request with this client reference already been filed? (a retry). */
async function floorAlreadyFiled(ctx: Ctx, clientRef: string): Promise<{ filed: boolean } | { error: string }> {
  const { data, error } = await ctx.supabase
    .from("shisha_requests")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .eq("request_data->>clientRef", clientRef)
    .limit(1)
  if (error) return { error: "Couldn't send that. Please try again." }
  return { filed: (data ?? []).length > 0 }
}

async function fileFloorRequest(ctx: Ctx, row: Record<string, unknown>, data: Record<string, unknown>): Promise<ShishaActionResult> {
  const { error } = await ctx.supabase.from("shisha_requests").insert({
    tenant_id: ctx.tenantId,
    status: "pending",
    ...row,
    request_data: { source: "floor_pos", staffId: ctx.actorId, staffName: await floorStaffName(ctx), ...data },
  })
  if (error) return fail("Couldn't send that to the counter. Please try again.")
  return { ok: true, message: FLOOR_SENT }
}

export async function submitFloorOrder(input: {
  productId: string
  /** "" = no station */
  locationId: string
  customerPhone: string
  /** Method taken at the table, or "" when the counter will collect. */
  paymentMethod: string
  clientRef: string
}): Promise<ShishaActionResult> {
  const s = await floorScoped()
  if (!s.ok) return s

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
async function floorSessionFacts(ctx: Ctx, sessionId: string): Promise<FloorSessionFacts | { error: string }> {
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
async function floorOpenRequestExists(ctx: Ctx, sessionId: string, type: "maintenance" | "end_session"): Promise<boolean | null> {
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

export async function submitFloorRefill(sessionId: string, clientRef: string): Promise<ShishaActionResult> {
  const s = await floorScoped()
  if (!s.ok) return s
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

export async function submitFloorEnd(
  sessionId: string,
  /** Method taken at the table, or null (the counter collects, or it was already paid). */
  paymentMethod: string | null,
  clientRef: string,
): Promise<ShishaActionResult> {
  const s = await floorScoped()
  if (!s.ok) return s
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
