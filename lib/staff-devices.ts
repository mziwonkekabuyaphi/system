// Server-only: phones linked to one staff member. No Supabase Auth: the httpOnly cookie is the session.
import { cookies } from "next/headers"
import { hashPairingCode, hashToken, newDeviceToken } from "@/lib/clock/device"
import type { getSupabaseServerClient } from "@/lib/supabase/admin"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

const cookieName = (tenantId: string) => `staffdev_${tenantId}`
/** The database doesn't have the migration yet: behave as if no staff phone exists. */
const notMigrated = (code?: string) => ["42P01", "42883", "PGRST202", "PGRST205"].includes(code ?? "")

/** Who is holding this phone, or null. Checked on every request, so unpairing is immediate. */
export async function findStaffDevice(db: ServerClient, tenantId: string): Promise<{ staffId: string; name: string } | null> {
  const token = (await cookies()).get(cookieName(tenantId))?.value
  if (!token || token.length > 100) return null
  const { data, error } = await db
    .from("staff_devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("tenant_id", tenantId)
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .select("staff_id")
    .maybeSingle()
  if (error) {
    if (notMigrated(error.code)) return null
    throw new Error(error.message)
  }
  if (!data) return null
  const staff = await db.from("staff").select("name").eq("id", data.staff_id).eq("tenant_id", tenantId).eq("active", true).maybeSingle()
  if (staff.error) throw new Error(staff.error.message)
  return staff.data ? { staffId: String(data.staff_id), name: String(staff.data.name) } : null
}

/** True when the code was a staff code and this phone is now linked. Callers rate-limit first. */
export async function redeemStaffCode(db: ServerClient, tenantId: string, code: string): Promise<boolean> {
  const token = newDeviceToken()
  const { data, error } = await db.rpc("redeem_staff_pairing", {
    p_tenant: tenantId,
    p_code_hash: hashPairingCode(tenantId, code),
    p_token_hash: hashToken(token),
  })
  if (error) {
    if (notMigrated(error.code)) return false
    throw new Error(error.message)
  }
  if (!data) return false
  ;(await cookies()).set(cookieName(tenantId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  })
  return true
}

/** Record who did something. Best effort: never blocks a guest at the door. */
export async function logStaffAction(db: ServerClient, tenantId: string, staffId: string, screen: string, reference: string) {
  const { error } = await db.from("staff_device_actions").insert([{ tenant_id: tenantId, staff_id: staffId, screen, reference }])
  if (error) console.error("[staff-devices] log failed:", error.message)
}
