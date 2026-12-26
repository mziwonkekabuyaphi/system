// app/admin/lounge/lounge-display-actions.ts
"use server"

/**
 * Admin actions for the Lounge TV settings drawer. Same guard as the other Lounge actions:
 * lounge.manage for THEIR tenant (tenantId comes from the membership, never the client), the Lounge module on,
 * terms accepted. The shop's plan decides which screens can be switched on (getLoungeTvAccess).
 * Kept in its own file because a "use server" file must not export helpers.
 */

import { getLoungeTvAccess, type LoungeTvScreen } from "@/lib/services/lounge-tv"
import { fail, scopedAccepted, type LoungeActionResult } from "./lounge-scope"
import { readLoungeDisplay, validateLoungeDisplay, type LoungeDisplaySettings } from "./lounge-display-types"

export type LoungeDisplayAdminState = {
  settings: LoungeDisplaySettings
  tenantSlug: string
  planName: string
  /** Screens the plan includes. Empty = the plan has no TV (show an upgrade message). */
  screens: LoungeTvScreen[]
}

export async function loadLoungeDisplaySettings(): Promise<({ ok: true } & LoungeDisplayAdminState) | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  try {
    const [settingsRes, tenantRes, access] = await Promise.all([
      s.supabase.from("lounge_display_settings").select("settings").eq("tenant_id", s.tenantId).maybeSingle(),
      s.supabase.from("tenants").select("slug").eq("id", s.tenantId).maybeSingle(),
      getLoungeTvAccess(s.supabase, s.tenantId),
    ])
    if (settingsRes.error) throw new Error(settingsRes.error.message)
    if (tenantRes.error || !tenantRes.data) throw new Error(tenantRes.error?.message ?? "Tenant not found")
    return {
      ok: true,
      settings: readLoungeDisplay((settingsRes.data as { settings?: unknown } | null)?.settings),
      tenantSlug: (tenantRes.data as { slug: string }).slug,
      planName: access.planName,
      screens: access.screens,
    }
  } catch (err) {
    console.error("[lounge] loadLoungeDisplaySettings failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't load the TV settings.")
  }
}

export async function saveLoungeDisplaySettings(input: LoungeDisplaySettings): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  try {
    const access = await getLoungeTvAccess(s.supabase, s.tenantId)
    if (access.screens.length === 0) return fail(`The TV display isn't included in the ${access.planName} plan.`)

    // The input comes from the browser: re-check every field, don't trust the types.
    const problem = validateLoungeDisplay(input, access.screens)
    if (problem) return fail(problem)

    const value = readLoungeDisplay(input)
    const { error } = await s.supabase
      .from("lounge_display_settings")
      .upsert([{ tenant_id: s.tenantId, settings: value, updated_at: new Date().toISOString() }], { onConflict: "tenant_id" })
    if (error) throw new Error(error.message)
    return { ok: true }
  } catch (err) {
    console.error("[lounge] saveLoungeDisplaySettings failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't save the TV settings.")
  }
}
