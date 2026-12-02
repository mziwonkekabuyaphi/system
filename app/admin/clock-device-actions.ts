// app/admin/clock-device-actions.ts
"use server"

/**
 * Manager side of registered clock-in tablets (Staff > Timesheets, staff.manage).
 *
 * requireTenantPermission("staff.manage") runs BEFORE any query, the Staff product must be on,
 * and every query is filtered by tenant_id. Pairing codes are returned once, never stored in
 * plain text. Turning enforcement on is refused while no tablet is paired, so a shop can't lock
 * everyone out of clocking in; the last paired tablet can't be removed while enforcement is on.
 */

import { revalidatePath } from "next/cache"

import { PAIRING_CODE_TTL_MINUTES, hashPairingCode, newPairingCode } from "@/lib/clock/device"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { error?: undefined; supabase: ServerClient; tenantId: string; userId: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface AdminClockDevice {
  id: string
  name: string
  createdAt: string
  lastSeenAt: string | null
}
export interface AdminClockDevices {
  devices: AdminClockDevice[]
  requireRegisteredDevice: boolean
}

async function ctx(): Promise<Ctx | { error: string }> {
  const check = await requireTenantPermission("staff.manage")
  if (!check.ok) return { error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "Supabase isn't configured." }
  if (!(await isProductEnabled(supabase, check.member.tenantId, "staff"))) {
    return { error: "Staff Management isn't switched on for this shop." }
  }
  return { supabase, tenantId: check.member.tenantId, userId: check.member.userId }
}

async function logClock(c: Ctx, action: string) {
  const { error } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: null, actor_profile_id: c.userId, category: "clock", action },
  ])
  if (error) console.error(`Failed to log activity (clock): ${error.message}`)
}

export async function getClockDevices(): Promise<Result<{ data: AdminClockDevices }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const [devRes, setRes] = await Promise.all([
    c.supabase
      .from("clock_devices")
      .select("id, name, created_at, last_seen_at")
      .eq("tenant_id", c.tenantId)
      .is("revoked_at", null)
      .order("created_at"),
    c.supabase.from("timesheet_settings").select("require_registered_device").eq("tenant_id", c.tenantId).maybeSingle(),
  ])
  if (devRes.error) return { ok: false, error: devRes.error.message }
  if (setRes.error) return { ok: false, error: setRes.error.message }
  return {
    ok: true,
    data: {
      devices: (devRes.data ?? []).map((d) => ({
        id: d.id as string,
        name: d.name as string,
        createdAt: d.created_at as string,
        lastSeenAt: (d.last_seen_at as string | null) ?? null,
      })),
      requireRegisteredDevice: setRes.data?.require_registered_device === true,
    },
  }
}

/** Makes a one-time code that pairs ONE tablet. The code is shown once; only its hash is stored. */
export async function createPairingCode(name: string): Promise<Result<{ code: string; expiresAt: string }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const label = name.trim().slice(0, 60)
  if (!label) return { ok: false, error: "Give the tablet a name, for example “Front counter”." }

  const { count } = await c.supabase
    .from("clock_devices")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", c.tenantId)
    .is("revoked_at", null)
  if ((count ?? 0) >= 10) return { ok: false, error: "You can pair up to 10 tablets. Remove one first." }

  // Any earlier unused codes are void once a new one is made.
  await c.supabase
    .from("clock_pairing_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("tenant_id", c.tenantId)
    .is("used_at", null)

  const code = newPairingCode()
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60_000).toISOString()
  const { error } = await c.supabase.from("clock_pairing_codes").insert([
    {
      tenant_id: c.tenantId,
      code_hash: hashPairingCode(c.tenantId, code),
      device_name: label,
      expires_at: expiresAt,
      created_by: c.userId,
    },
  ])
  if (error) return { ok: false, error: "Couldn't make a code. Please try again." }
  await logClock(c, `Made a pairing code for the tablet "${label}"`)
  return { ok: true, code, expiresAt }
}

export async function revokeClockDevice(id: string): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!UUID.test(id)) return { ok: false, error: "Tablet not found." }

  const [{ data: rule }, { count }] = await Promise.all([
    c.supabase.from("timesheet_settings").select("require_registered_device").eq("tenant_id", c.tenantId).maybeSingle(),
    c.supabase.from("clock_devices").select("id", { count: "exact", head: true }).eq("tenant_id", c.tenantId).is("revoked_at", null),
  ])
  if (rule?.require_registered_device === true && (count ?? 0) <= 1) {
    return { ok: false, error: "This is your only paired tablet. Turn off “Only paired tablets can clock in” first, or nobody could clock in." }
  }

  const { data, error } = await c.supabase
    .from("clock_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", c.tenantId)
    .is("revoked_at", null)
    .select("name")
    .maybeSingle()
  if (error) return { ok: false, error: "Couldn't remove the tablet." }
  if (!data) return { ok: false, error: "Tablet not found." }
  await logClock(c, `Removed the clock-in tablet "${data.name}"`)
  revalidatePath("/admin")
  return { ok: true }
}

export async function setRequireRegisteredDevice(enabled: boolean): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (enabled) {
    const { count } = await c.supabase
      .from("clock_devices")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", c.tenantId)
      .is("revoked_at", null)
    if ((count ?? 0) === 0) {
      return { ok: false, error: "Pair the shop's tablet first. Otherwise nobody could clock in." }
    }
  }
  const { error } = await c.supabase.from("timesheet_settings").upsert({
    tenant_id: c.tenantId,
    require_registered_device: enabled,
    updated_by: c.userId,
  })
  if (error) return { ok: false, error: "Couldn't save that." }
  await logClock(c, enabled ? "Only paired tablets can now clock in" : "Any device can clock in again")
  revalidatePath("/admin")
  return { ok: true }
}
