// app/admin/shisha/coal-actions.ts
"use server"

/**
 * Admin actions for coal tracking (stock, usage, cost). Same guard as
 * ./display-actions.ts: shisha.manage for THEIR tenant (tenantId comes from the
 * membership, never the client) + the shisha module switched on. Usage rows are
 * written by the database (shisha_record_coal_usage trigger), so this file only
 * reads usage, edits settings and records stock movements.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"
import {
  COAL_NOTE_MAX,
  COAL_RESTOCK_MAX,
  COAL_SETTINGS_SELECT,
  EMPTY_COAL_SUMMARY,
  rowToCoalSettings,
  type CoalEntry,
  type CoalEntryKind,
  type CoalSettings,
  type CoalSummary,
} from "./coal-types"
import type { ShishaActionResult } from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Scoped = { ok: true; supabase: ServerClient; tenantId: string; actorId: string | null } | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function memberUserId(member: unknown): string | null {
  const m = (member ?? {}) as Record<string, unknown>
  for (const key of ["userId", "profileId", "user_id", "profile_id"]) {
    const v = m[key]
    if (typeof v === "string" && UUID_RE.test(v)) return v
  }
  return null
}

async function scopedManage(): Promise<Scoped> {
  const check = await requireTenantPermission("shisha.manage")
  if (!check.ok) return { ok: false, error: check.error }

  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }

  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return { ok: false, error: "Shisha isn't switched on for your business." }
  }
  return { ok: true, supabase, tenantId, actorId: memberUserId(check.member) }
}

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

async function readSummary(s: { supabase: ServerClient; tenantId: string }): Promise<CoalSummary> {
  const { data, error } = await s.supabase.rpc("shisha_coal_summary", { p_tenant: s.tenantId })
  if (error) throw new Error(error.message)
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined
  if (!row) return { ...EMPTY_COAL_SUMMARY }
  return {
    stock: num(row.stock),
    usedToday: num(row.used_today),
    used7d: num(row.used_7d),
    used30d: num(row.used_30d),
    costToday: num(row.cost_today),
    cost7d: num(row.cost_7d),
    cost30d: num(row.cost_30d),
    sessions30d: num(row.sessions_30d),
    refills30d: num(row.refills_30d),
  }
}

async function readSettings(s: { supabase: ServerClient; tenantId: string }): Promise<CoalSettings> {
  const { data, error } = await s.supabase
    .from("shisha_settings")
    .select(COAL_SETTINGS_SELECT)
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return rowToCoalSettings(data as unknown as Record<string, unknown> | null)
}

export type CoalState = {
  settings: CoalSettings
  summary: CoalSummary
  entries: CoalEntry[]
  currency: string
}

export async function loadCoal(): Promise<({ ok: true } & CoalState) | { ok: false; error: string }> {
  const s = await scopedManage()
  if (!s.ok) return s
  try {
    const [settings, summary, entriesRes, currencyRes] = await Promise.all([
      readSettings(s),
      readSummary(s),
      s.supabase
        .from("shisha_coal_ledger")
        .select("id, kind, quantity, unit_cost, note, occurred_at")
        .eq("tenant_id", s.tenantId)
        .order("occurred_at", { ascending: false })
        .limit(40),
      s.supabase.from("tenant_settings").select("currency").eq("tenant_id", s.tenantId).maybeSingle(),
    ])
    if (entriesRes.error) throw new Error(entriesRes.error.message)

    const entries = ((entriesRes.data ?? []) as unknown as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      kind: r.kind as CoalEntryKind,
      quantity: num(r.quantity),
      unitCost: r.unit_cost === null || r.unit_cost === undefined ? null : num(r.unit_cost),
      note: typeof r.note === "string" ? r.note : null,
      occurredAt: String(r.occurred_at),
    }))
    return {
      ok: true,
      settings,
      summary,
      entries,
      currency: (currencyRes.data as { currency?: string } | null)?.currency || "ZAR",
    }
  } catch (err) {
    console.error("[shisha] loadCoal failed", { tenantId: s.tenantId, error: err })
    return { ok: false, error: "Couldn't load the coal numbers." }
  }
}

/** Light check for the badge on the Coal button. Fails quietly (no badge). */
export async function loadCoalStockStatus(): Promise<{ ok: true; stock: number; threshold: number; enabled: boolean } | { ok: false }> {
  const s = await scopedManage()
  if (!s.ok) return { ok: false }
  try {
    const [settings, summary] = await Promise.all([readSettings(s), readSummary(s)])
    return { ok: true, stock: summary.stock, threshold: settings.lowStockThreshold, enabled: settings.trackingEnabled }
  } catch {
    return { ok: false }
  }
}

export async function saveCoalSettings(input: CoalSettings): Promise<ShishaActionResult> {
  const s = await scopedManage()
  if (!s.ok) return s
  if (!input || typeof input !== "object") return { ok: false, error: "Invalid settings." }
  if (typeof input.trackingEnabled !== "boolean") return { ok: false, error: "Invalid settings." }

  const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null)
  const perSession = int(input.coalsPerSession, 0, 50)
  const perRefill = int(input.coalsPerRefill, 0, 50)
  const threshold = int(input.lowStockThreshold, 0, 100_000)
  if (perSession === null) return { ok: false, error: "Coals per session must be a whole number from 0 to 50." }
  if (perRefill === null) return { ok: false, error: "Coals per refill must be a whole number from 0 to 50." }
  if (threshold === null) return { ok: false, error: "The low-stock level must be a whole number from 0 to 100000." }

  let unitCost: number | null = null
  if (input.unitCost !== null) {
    if (typeof input.unitCost !== "number" || !Number.isFinite(input.unitCost) || input.unitCost < 0 || input.unitCost > 10_000) {
      return { ok: false, error: "Cost per coal must be between 0 and 10000." }
    }
    unitCost = Math.round(input.unitCost * 100) / 100
  }

  const { error } = await s.supabase.from("shisha_settings").upsert(
    [
      {
        tenant_id: s.tenantId,
        coal_tracking_enabled: input.trackingEnabled,
        coals_per_session: perSession,
        coals_per_refill: perRefill,
        coal_unit_cost: unitCost,
        coal_low_stock_threshold: threshold,
      },
    ],
    { onConflict: "tenant_id" },
  )
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

function cleanNote(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim().replace(/\s+/g, " ")
  return v ? v.slice(0, COAL_NOTE_MAX) : null
}

/** Coals bought / delivered: adds to stock. */
export async function addCoalStock(input: { quantity: number; note?: string | null }): Promise<ShishaActionResult> {
  const s = await scopedManage()
  if (!s.ok) return s
  const q = input?.quantity
  if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > COAL_RESTOCK_MAX) {
    return { ok: false, error: `Enter a whole number of coals from 1 to ${COAL_RESTOCK_MAX}.` }
  }
  const { error } = await s.supabase.from("shisha_coal_ledger").insert([
    { tenant_id: s.tenantId, kind: "restock", quantity: q, note: cleanNote(input.note), created_by: s.actorId },
  ])
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

/** "I counted N coals": records the difference so the stock matches the shelf. */
export async function setCoalStockCount(input: { counted: number; note?: string | null }): Promise<ShishaActionResult> {
  const s = await scopedManage()
  if (!s.ok) return s
  const counted = input?.counted
  if (typeof counted !== "number" || !Number.isInteger(counted) || counted < 0 || counted > 1_000_000) {
    return { ok: false, error: "Enter the number of coals you counted (0 or more)." }
  }
  try {
    const { stock } = await readSummary(s)
    const delta = counted - stock
    if (delta === 0) return { ok: true }
    const { error } = await s.supabase.from("shisha_coal_ledger").insert([
      {
        tenant_id: s.tenantId,
        kind: "adjustment",
        quantity: delta,
        note: cleanNote(input.note) ?? `Counted ${counted}`,
        created_by: s.actorId,
      },
    ])
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch (err) {
    console.error("[shisha] setCoalStockCount failed", { tenantId: s.tenantId, error: err })
    return { ok: false, error: "Couldn't update the stock." }
  }
}
