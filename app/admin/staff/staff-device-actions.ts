"use server"

// Manager side of staff phones (staff.manage).
import { PAIRING_CODE_TTL_MINUTES, hashPairingCode, newPairingCode } from "@/lib/clock/device"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

type Fail = { ok: false; error: string }
export type StaffPhone = { staffId: string; name: string; paired: boolean; lastSeenAt: string | null }
const FAILED = "Something went wrong. Has the latest database migration been applied?"

async function scope() {
  const check = await requireTenantPermission("staff.manage")
  if (!check.ok) return { ok: false as const, error: check.error ?? "You don't have access to this." }
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(db, tenantId, "staff"))) return { ok: false as const, error: "Staff Management isn't switched on." }
  return { ok: true as const, db, tenantId, userId: check.member.userId }
}

export async function getStaffPhones(): Promise<{ ok: true; staff: StaffPhone[] } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const [staff, devices] = await Promise.all([
    c.db.from("staff").select("id,name").eq("tenant_id", c.tenantId).eq("active", true).order("name"),
    c.db.from("staff_devices").select("staff_id,last_seen_at").eq("tenant_id", c.tenantId).is("revoked_at", null),
  ])
  if (staff.error || devices.error) return { ok: false, error: FAILED }
  const phones = new Map((devices.data ?? []).map((d) => [String(d.staff_id), d.last_seen_at as string | null]))
  return {
    ok: true,
    staff: (staff.data ?? []).map((s) => ({
      staffId: String(s.id),
      name: String(s.name),
      paired: phones.has(String(s.id)),
      lastSeenAt: phones.get(String(s.id)) ?? null,
    })),
  }
}

export async function createStaffPairingCode(staffId: string): Promise<{ ok: true; code: string } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const staff = await c.db.from("staff").select("id").eq("tenant_id", c.tenantId).eq("id", String(staffId)).eq("active", true).maybeSingle()
  if (staff.error || !staff.data) return { ok: false, error: "Staff member not found." }
  await c.db.from("staff_pairing_codes").update({ used_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).eq("staff_id", staff.data.id).is("used_at", null)
  const code = newPairingCode()
  const { error } = await c.db.from("staff_pairing_codes").insert([
    {
      tenant_id: c.tenantId,
      staff_id: staff.data.id,
      code_hash: hashPairingCode(c.tenantId, code),
      created_by: c.userId,
      expires_at: new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60_000).toISOString(),
    },
  ])
  return error ? { ok: false, error: FAILED } : { ok: true, code }
}

export async function unpairStaffPhone(staffId: string): Promise<{ ok: true } | Fail> {
  const c = await scope()
  if (!c.ok) return c
  const { error } = await c.db.from("staff_devices").update({ revoked_at: new Date().toISOString() }).eq("tenant_id", c.tenantId).eq("staff_id", String(staffId)).is("revoked_at", null)
  return error ? { ok: false, error: FAILED } : { ok: true }
}
