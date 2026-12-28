// Server-only: the PIN lock for staff phone screens that take money. Typing your own clock-in PIN opens the
// screen; it closes after a few idle minutes, checked here and not only on the phone.
import { cookies } from "next/headers"
import { hashToken, newDeviceToken } from "@/lib/clock/device"
import { pinProblem } from "@/lib/staff-pin"
import type { getSupabaseServerClient } from "@/lib/supabase/admin"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export const IDLE_SECONDS = 180
const cookieName = (tenantId: string) => `staffpin_${tenantId}`
const later = () => new Date(Date.now() + IDLE_SECONDS * 1000).toISOString()

/** Null when unlocked, otherwise what to tell the person. */
export async function unlockStaff(db: ServerClient, tenantId: string, staffId: string, pin: unknown): Promise<string | null> {
  const problem = await pinProblem(db, tenantId, staffId, pin)
  if (problem) return problem
  const token = newDeviceToken()
  const { error } = await db
    .from("staff_unlocks")
    .upsert({ staff_id: staffId, tenant_id: tenantId, token_hash: hashToken(token), expires_at: later() }, { onConflict: "staff_id" })
  if (error) {
    console.error("[staff-unlock] failed:", error.message)
    return "Couldn't unlock. Ask a manager to check the database is up to date."
  }
  ;(await cookies()).set(cookieName(tenantId), token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" })
  return null
}

/** Is this phone still unlocked? `active` = the person just did something, so the idle time starts again. */
export async function isUnlocked(db: ServerClient, tenantId: string, staffId: string, active: boolean): Promise<boolean> {
  const token = (await cookies()).get(cookieName(tenantId))?.value
  if (!token || token.length > 100) return false
  const { data, error } = await db
    .from("staff_unlocks")
    .select("token_hash")
    .eq("staff_id", staffId)
    .eq("tenant_id", tenantId)
    .eq("token_hash", hashToken(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle()
  if (error) {
    console.error("[staff-unlock] check failed:", error.message)
    return false
  }
  if (!data) return false
  if (active) await db.from("staff_unlocks").update({ expires_at: later() }).eq("staff_id", staffId).eq("tenant_id", tenantId)
  return true
}

export async function lockStaff(db: ServerClient, tenantId: string, staffId: string) {
  await db.from("staff_unlocks").delete().eq("staff_id", staffId).eq("tenant_id", tenantId)
  ;(await cookies()).delete(cookieName(tenantId))
}
