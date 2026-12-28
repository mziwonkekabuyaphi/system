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
import { loadShishaSnapshot } from "./shisha-data"
import * as floorCore from "./shisha-floor-core"
import { SHISHA_LIVE_STATUSES, STOCK_GRAMS_MAX, type ShishaActionResult, type ShishaSnapshot, type ShishaTipInput } from "./shisha-types"
import * as counter from "./shisha-counter-core"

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
      snapshot.floorRecent = await floorCore.loadFloorRecent(s.supabase, s.tenantId)
    }
    return { ok: true, snapshot }
  } catch (err) {
    console.error("[shisha] refreshShisha failed", { tenantId: s.tenantId, error: err })
    return fail("Couldn't load shisha data.")
  }
}


// ============================================================================
// Sessions and requests (shisha.operate): the rules are in ./shisha-counter-core.ts
// ============================================================================

export async function startSession(input: counter.StartInput): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.start(s, input)
}

export async function pauseSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.pause(s, id)
}

export async function resumeSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.resume(s, id)
}

export async function refillSession(id: string): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.refill(s, id)
}

export async function endSession(
  id: string,
  paymentMethod: string | null,
  tip?: ShishaTipInput | null,
): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.end(s, id, paymentMethod, tip)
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
  return counter.acceptRequest(s, input)
}

export async function rejectShishaRequest(requestId: string, reason?: string | null): Promise<ShishaActionResult> {
  const s = await scoped("shisha.operate")
  if (!s.ok) return s
  return counter.rejectRequest(s, requestId, reason)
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

/** First name of the signed-in staff member, shown on the request ("Floor · Thandi"). Best effort. */
async function floorStaffName(ctx: Ctx): Promise<string | null> {
  if (!ctx.actorId) return null
  const { data } = await ctx.supabase.from("profiles").select("full_name").eq("id", ctx.actorId).maybeSingle()
  const full = (data as { full_name: string | null } | null)?.full_name?.trim()
  return full ? full.split(/\s+/)[0].slice(0, 30) : null
}

const floorCtx = (s: Ctx): floorCore.FloorCtx => ({
  supabase: s.supabase,
  tenantId: s.tenantId,
  who: async () => ({ id: s.actorId, name: await floorStaffName(s) }),
})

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
  return floorCore.submitOrder(floorCtx(s), input)
}

export async function submitFloorRefill(sessionId: string, clientRef: string): Promise<ShishaActionResult> {
  const s = await floorScoped()
  if (!s.ok) return s
  return floorCore.submitRefill(floorCtx(s), sessionId, clientRef)
}

export async function submitFloorEnd(
  sessionId: string,
  /** Method taken at the table, or null (the counter collects, or it was already paid). */
  paymentMethod: string | null,
  clientRef: string,
): Promise<ShishaActionResult> {
  const s = await floorScoped()
  if (!s.ok) return s
  return floorCore.submitEnd(floorCtx(s), sessionId, paymentMethod, clientRef)
}
