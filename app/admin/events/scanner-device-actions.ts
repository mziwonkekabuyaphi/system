// app/admin/events/scanner-device-actions.ts
"use server"

/**
 * Manager side of paired gate-scanner phones (Settings > Event settings, events.manage).
 * Permission and module are checked before any query and every query is filtered by tenant_id.
 * A shop can't switch "only paired phones" on with none paired, or remove the last one while it's on.
 */

import { PAIRING_CODE_TTL_MINUTES, hashPairingCode, newPairingCode } from "@/lib/clock/device"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { gateLimitReason, getCurrentLicence } from "@/lib/services/event-licence"
import { isProductEnabled } from "@/lib/services/plans"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

const MAX_DEVICES = 20
const GENERIC = "Something went wrong. Please try again."
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ScannerDevices {
  devices: Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }>
  requirePaired: boolean
}

async function ctx(): Promise<Result<{ db: ServerClient; tenantId: string; userId: string }>> {
  const check = await requireTenantPermission("events.manage")
  if (!check.ok) return { ok: false, error: check.error }
  const db = getSupabaseServerClient()
  if (!db) return { ok: false, error: "Supabase isn't configured." }
  if (!(await isModuleEnabled(check.member.tenantId, "events"))) return { ok: false, error: "Events isn't switched on for your business." }
  return { ok: true, db, tenantId: check.member.tenantId, userId: check.member.userId }
}

const activeDevices = (db: ServerClient, tenantId: string) =>
  db.from("scanner_devices").select("id, name, created_at, last_seen_at").eq("tenant_id", tenantId).is("revoked_at", null).order("created_at")

const staffPhones = async (db: ServerClient, tenantId: string) =>
  (await db.from("staff_devices").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).is("revoked_at", null)).count ?? 0

const requireRule = (db: ServerClient, tenantId: string) =>
  db.from("tenant_event_scanner_settings").select("require_paired_device").eq("tenant_id", tenantId).maybeSingle()

export async function getScannerDevices(): Promise<Result<{ data: ScannerDevices }>> {
  const c = await ctx()
  if (!c.ok) return c
  const [dev, rule] = await Promise.all([activeDevices(c.db, c.tenantId), requireRule(c.db, c.tenantId)])
  if (dev.error || rule.error) return { ok: false, error: "Couldn't load paired phones. Has the latest database migration been applied?" }
  return {
    ok: true,
    data: {
      devices: (dev.data ?? []).map((d) => ({
        id: d.id as string,
        name: d.name as string,
        createdAt: d.created_at as string,
        lastSeenAt: (d.last_seen_at as string | null) ?? null,
      })),
      requirePaired: rule.data?.require_paired_device === true || !!(await getCurrentLicence(c.db, c.tenantId)),
    },
  }
}

/** A one-time code that pairs ONE phone. Shown once; only its hash is stored. */
export async function createScannerPairingCode(name: string): Promise<Result<{ code: string }>> {
  const c = await ctx()
  if (!c.ok) return c
  if (await isProductEnabled(c.db, c.tenantId, "staff")) return { ok: false, error: "Pair phones per staff member now: Workforce > Staff phones." }
  const label = String(name ?? "").trim().slice(0, 60)
  if (!label) return { ok: false, error: "Give the phone a name, for example “Main gate”." }

  const { data: existing, error: countError } = await activeDevices(c.db, c.tenantId)
  if (countError) return { ok: false, error: GENERIC }
  if ((existing?.length ?? 0) >= MAX_DEVICES) return { ok: false, error: `You can pair up to ${MAX_DEVICES} phones. Remove one first.` }

  const overLimit = await gateLimitReason(c.db, c.tenantId)
  if (overLimit) return { ok: false, error: overLimit }

  // Any earlier unused codes are void once a new one is made.
  await c.db.from("scanner_pairing_codes").update({ used_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).is("used_at", null)

  const code = newPairingCode()
  const { error } = await c.db.from("scanner_pairing_codes").insert([
    {
      tenant_id: c.tenantId,
      code_hash: hashPairingCode(c.tenantId, code),
      device_name: label,
      expires_at: new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60_000).toISOString(),
      created_by: c.userId,
    },
  ])
  if (error) return { ok: false, error: "Couldn't make a code. Please try again." }
  return { ok: true, code }
}

export async function removeScannerDevice(id: string): Promise<Result> {
  const c = await ctx()
  if (!c.ok) return c
  if (!UUID.test(id)) return { ok: false, error: "Phone not found." }
  const [dev, rule] = await Promise.all([activeDevices(c.db, c.tenantId), requireRule(c.db, c.tenantId)])
  if (dev.error || rule.error) return { ok: false, error: GENERIC }
  if ((rule.data?.require_paired_device === true || (await getCurrentLicence(c.db, c.tenantId))) && (dev.data?.length ?? 0) <= 1 && (await staffPhones(c.db, c.tenantId)) === 0) {
    return { ok: false, error: "This is your only paired phone. Turn off “Only paired phones can scan” first." }
  }
  const { error } = await c.db.from("scanner_devices").update({ revoked_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).eq("id", id)
  return error ? { ok: false, error: GENERIC } : { ok: true }
}

export async function setRequirePairedScanner(enabled: boolean): Promise<Result> {
  const c = await ctx()
  if (!c.ok) return c
  if (enabled !== true && (await getCurrentLicence(c.db, c.tenantId))) return { ok: false, error: "Your licence counts gate devices, so phones must be paired." }
  if (enabled === true) {
    const { data, error } = await activeDevices(c.db, c.tenantId)
    if (error) return { ok: false, error: GENERIC }
    if (!data?.length && (await staffPhones(c.db, c.tenantId)) === 0) return { ok: false, error: "Pair at least one phone first, or nobody could scan." }
  }
  const { error } = await c.db
    .from("tenant_event_scanner_settings")
    .upsert({ tenant_id: c.tenantId, require_paired_device: enabled === true, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
  return error ? { ok: false, error: GENERIC } : { ok: true }
}
