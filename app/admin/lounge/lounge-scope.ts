// app/admin/lounge/lounge-scope.ts
//
// Shared guard for the Lounge server actions (not a "use server" file, so it can export helpers).
// requireTenantPermission() proves the signed-in person holds the key for THEIR tenant; the lounge
// module must be on; and (for anything that changes data) the owner must have accepted the terms.
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"

export type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
export type Scoped =
  | { ok: true; supabase: ServerClient; tenantId: string; actorId: string | null }
  | { ok: false; error: string }
export type ScopedOk = Extract<Scoped, { ok: true }>
export type LoungeActionResult = { ok: true } | { ok: false; error: string }

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

function memberUserId(member: unknown): string | null {
  const m = (member ?? {}) as Record<string, unknown>
  for (const key of ["userId", "profileId", "user_id", "profile_id"]) {
    const v = m[key]
    if (typeof v === "string" && UUID_RE.test(v)) return v
  }
  return null
}

export async function scoped(permission: PermissionKey): Promise<Scoped> {
  const check = await requireTenantPermission(permission)
  if (!check.ok) return { ok: false, error: check.error }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.lounge, { defaultOn: false, requirePlan: false }))) {
    return { ok: false, error: "Lounge isn't switched on for your business." }
  }
  return { ok: true, supabase, tenantId, actorId: memberUserId(check.member) }
}

export async function scopedAccepted(permission: PermissionKey): Promise<Scoped> {
  const s = await scoped(permission)
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("lounge_settings")
    .select("terms_accepted_at")
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  if (error) return fail("Couldn't check your lounge setup.")
  if (!(data as { terms_accepted_at?: string | null } | null)?.terms_accepted_at) return fail("Accept the lounge terms first.")
  return s
}
