"use server"

// Manager side of the booking check-in scanner (bookings.manage).
import { PAIRING_CODE_TTL_MINUTES, hashPairingCode, newPairingCode } from "@/lib/clock/device"
import { cleanCheckIn, type CheckInSettings } from "@/lib/booking-checkin/settings"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

export type CheckInAdmin = {
  settings: CheckInSettings
  path: string
  devices: { id: string; name: string; lastSeenAt: string | null }[]
}
type Fail = { ok: false; error: string }
const FAILED = "Something went wrong. Has the latest database migration been applied?"

async function scope() {
  const check = await requireTenantPermission("bookings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(db, tenantId, "booking"))) return { ok: false as const, error: "Booking isn't switched on for this shop." }
  return { ok: true as const, db, tenantId, userId: check.member.userId }
}

export async function getCheckInAdmin(): Promise<{ ok: true; data: CheckInAdmin } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const [settings, devices, tenant] = await Promise.all([
    c.db.from("tenant_booking_scanner_settings").select("settings").eq("tenant_id", c.tenantId).maybeSingle(),
    c.db.from("booking_scanner_devices").select("id,name,last_seen_at").eq("tenant_id", c.tenantId).is("revoked_at", null).order("created_at"),
    c.db.from("tenants").select("slug").eq("id", c.tenantId).maybeSingle(),
  ])
  if (settings.error || devices.error || !tenant.data) return { ok: false, error: FAILED }
  return {
    ok: true,
    data: {
      settings: cleanCheckIn(settings.data?.settings),
      path: `/checkin/${tenant.data.slug}`,
      devices: (devices.data ?? []).map((d: any) => ({ id: d.id, name: d.name, lastSeenAt: d.last_seen_at })),
    },
  }
}

export async function saveCheckInSettings(input: CheckInSettings): Promise<{ ok: true } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const { error } = await c.db
    .from("tenant_booking_scanner_settings")
    .upsert({ tenant_id: c.tenantId, settings: cleanCheckIn(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
  return error ? { ok: false, error: FAILED } : { ok: true }
}

export async function createCheckInCode(name: string): Promise<{ ok: true; code: string } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  if (await isProductEnabled(c.db, c.tenantId, "staff")) return { ok: false, error: "Pair phones per staff member now: Workforce > Staff phones." }
  const label = String(name ?? "").trim().slice(0, 60)
  if (!label) return { ok: false, error: "Give the phone a name." }
  await c.db.from("booking_scanner_pairing_codes").update({ used_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).is("used_at", null)
  const code = newPairingCode()
  const { error } = await c.db.from("booking_scanner_pairing_codes").insert([
    { tenant_id: c.tenantId, code_hash: hashPairingCode(c.tenantId, code), device_name: label, created_by: c.userId,
      expires_at: new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60_000).toISOString() },
  ])
  return error ? { ok: false, error: FAILED } : { ok: true, code }
}

export async function removeCheckInPhone(id: string): Promise<{ ok: true } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const { error } = await c.db.from("booking_scanner_devices").update({ revoked_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).eq("id", String(id))
  return error ? { ok: false, error: FAILED } : { ok: true }
}
