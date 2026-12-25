// app/admin/lounge/lounge-floor-setup-actions.ts
"use server"

/**
 * Floor setup: zones, pods and hire items. lounge.manage only (the same guard as plans). Zones, pods and
 * items are archived, never deleted, so past sessions keep their pod and their prices.
 */

import { fail, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"
import { HIRE_BILLINGS, type HireBilling } from "./lounge-types"

/** null = no rate (zone's rate applies to a pod; none at all means pod time is free). */
function cleanRate(v: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v === null || v === undefined) return { ok: true, value: null }
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100_000) return fail("Hourly rate must be between 0 and 100000, or empty.")
  return { ok: true, value: Math.round(v * 100) / 100 }
}

const name = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "").slice(0, max + 1)

export interface ZoneInput { name: string; smoking: boolean; sessionLimit: number | null; isActive: boolean; hourlyRate: number | null }
export interface PodInput { code: string; zoneId: string | null; seats: number; isActive: boolean; hourlyRate: number | null }
export interface HireItemInput { name: string; price: number; billing: HireBilling; isActive: boolean }

// ---- zones -----------------------------------------------------------------------------

function cleanZone(i: ZoneInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const n = name(i?.name, 30)
  if (!n || n.length > 30) return fail("Zone name is 1 to 30 characters.")
  if (i.sessionLimit !== null && (!Number.isInteger(i.sessionLimit) || i.sessionLimit < 1 || i.sessionLimit > 500)) return fail("Session limit is 1 to 500, or empty for none.")
  const rate = cleanRate(i.hourlyRate)
  if (!rate.ok) return rate
  return { ok: true, row: { name: n, smoking: i.smoking === true, session_limit: i.sessionLimit, is_active: i.isActive === true, hourly_rate: rate.value } }
}

export async function saveZone(id: string | null, input: ZoneInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const c = cleanZone(input)
  if (!c.ok) return c
  if (id === null) {
    const { error } = await s.supabase.from("lounge_zones").insert([{ tenant_id: s.tenantId, ...c.row }])
    return error ? fail(error.message) : { ok: true }
  }
  if (!UUID_RE.test(id)) return fail("That zone wasn't found.")
  const { data, error } = await s.supabase.from("lounge_zones").update(c.row).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That zone wasn't found.")
}

export async function archiveZone(id: string): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(id)) return fail("That zone wasn't found.")
  const { data: pods } = await s.supabase.from("lounge_pods").select("id").eq("tenant_id", s.tenantId).eq("zone_id", id).is("archived_at", null).limit(1)
  if (((pods ?? []) as unknown[]).length > 0) return fail("Move or archive the pods in this zone first.")
  const { data, error } = await s.supabase.from("lounge_zones").update({ archived_at: new Date().toISOString(), is_active: false }).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That zone wasn't found.")
}

// ---- pods ------------------------------------------------------------------------------

async function cleanPod(s: Extract<Awaited<ReturnType<typeof scopedAccepted>>, { ok: true }>, i: PodInput): Promise<{ ok: true; row: Record<string, unknown> } | { ok: false; error: string }> {
  const code = name(i?.code, 12)
  if (!code || code.length > 12) return fail("Pod code is 1 to 12 characters.")
  if (!Number.isInteger(i.seats) || i.seats < 1 || i.seats > 30) return fail("Seats is 1 to 30.")
  if (i.zoneId !== null) {
    if (!UUID_RE.test(i.zoneId)) return fail("Pick a zone from the list.")
    const { data } = await s.supabase.from("lounge_zones").select("id").eq("tenant_id", s.tenantId).eq("id", i.zoneId).is("archived_at", null).maybeSingle()
    if (!data) return fail("That zone wasn't found.")
  }
  const rate = cleanRate(i.hourlyRate)
  if (!rate.ok) return rate
  return { ok: true, row: { code, zone_id: i.zoneId, seats: i.seats, is_active: i.isActive === true, hourly_rate: rate.value } }
}

export async function savePod(id: string | null, input: PodInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const c = await cleanPod(s, input)
  if (!c.ok) return c
  if (id === null) {
    const { error } = await s.supabase.from("lounge_pods").insert([{ tenant_id: s.tenantId, ...c.row }])
    if (error) return error.code === "23505" ? fail("You already have a pod with that code.") : fail(error.message)
    return { ok: true }
  }
  if (!UUID_RE.test(id)) return fail("That pod wasn't found.")
  const { data, error } = await s.supabase.from("lounge_pods").update(c.row).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return error.code === "23505" ? fail("You already have a pod with that code.") : fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That pod wasn't found.")
}

export async function archivePod(id: string): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(id)) return fail("That pod wasn't found.")
  const { data: running } = await s.supabase.from("lounge_sessions").select("id").eq("tenant_id", s.tenantId).eq("pod_id", id).eq("status", "active").limit(1)
  if (((running ?? []) as unknown[]).length > 0) return fail("End the session there first.")
  const { data, error } = await s.supabase.from("lounge_pods").update({ archived_at: new Date().toISOString(), is_active: false }).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That pod wasn't found.")
}

// ---- hire items ------------------------------------------------------------------------

function cleanItem(i: HireItemInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const n = name(i?.name, 40)
  if (!n || n.length > 40) return fail("Item name is 1 to 40 characters.")
  if (typeof i.price !== "number" || !Number.isFinite(i.price) || i.price < 0 || i.price > 100_000) return fail("Price must be between 0 and 100000.")
  if (!HIRE_BILLINGS.includes(i.billing)) return fail("Pick how it is charged.")
  return { ok: true, row: { name: n, price: Math.round(i.price * 100) / 100, billing: i.billing, is_active: i.isActive === true } }
}

export async function saveHireItem(id: string | null, input: HireItemInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const c = cleanItem(input)
  if (!c.ok) return c
  if (id === null) {
    const { error } = await s.supabase.from("lounge_hire_items").insert([{ tenant_id: s.tenantId, ...c.row }])
    return error ? fail(error.message) : { ok: true }
  }
  if (!UUID_RE.test(id)) return fail("That item wasn't found.")
  const { data, error } = await s.supabase.from("lounge_hire_items").update(c.row).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That item wasn't found.")
}

export async function archiveHireItem(id: string): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(id)) return fail("That item wasn't found.")
  const { data, error } = await s.supabase.from("lounge_hire_items").update({ archived_at: new Date().toISOString(), is_active: false }).eq("id", id).eq("tenant_id", s.tenantId).is("archived_at", null).select("id")
  if (error) return fail(error.message)
  return data && data.length > 0 ? { ok: true } : fail("That item wasn't found.")
}
