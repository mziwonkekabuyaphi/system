// app/admin/shisha/shisha-progress-actions.ts
"use server"

/**
 * Counts for the "Getting started" checklist on the Shisha pages. Read-only.
 * Head-only count queries scoped by tenant_id (service-role client), so no rows are fetched.
 * Needs shisha.manage (the checklist is only shown to the owner / managers) and the Shisha module on.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"

export interface ShishaSetupProgress {
  flavours: number
  hookahs: number
  stations: number
  /** Requests a customer sent from WhatsApp (staff-filed floor POS requests are not counted). */
  whatsappRequests: number
  /** Sessions ever started (live or finished). */
  sessionsStarted: number
  /** Sessions that were ended (completed). */
  sessionsEnded: number
  /** The shop turned online payment on AND has an active Yoco connection. */
  onlinePayment: boolean
}

export async function loadShishaSetupProgress(): Promise<
  { ok: true; progress: ShishaSetupProgress } | { ok: false; error: string }
> {
  const check = await requireTenantPermission("shisha.manage")
  if (!check.ok) return { ok: false, error: check.error }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return { ok: false, error: "Shisha isn't switched on for your business." }
  }

  const count = (table: string, extra?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = supabase.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenantId)
    if (extra) q = extra(q)
    return q
  }

  const [flavours, hookahs, stations, allRequests, floorRequests, started, ended, setting, yoco] = await Promise.all([
    count("shisha_products", (q) => q.is("archived_at", null)),
    count("shisha_devices", (q) => q.is("archived_at", null)),
    count("shisha_locations", (q) => q.is("archived_at", null)),
    count("shisha_requests"),
    count("shisha_requests", (q) => q.eq("request_data->>source", "floor_pos")),
    count("shisha_sessions"),
    count("shisha_sessions", (q) => q.eq("status", "completed")),
    supabase.from("shisha_settings").select("online_payment_enabled").eq("tenant_id", tenantId).maybeSingle(),
    count("tenant_payment_integrations", (q) => q.eq("provider", "yoco").eq("status", "active")),
  ])

  const err = [flavours, hookahs, stations, allRequests, floorRequests, started, ended, setting, yoco].find((r) => r.error)?.error
  if (err) {
    console.error("[shisha] loadShishaSetupProgress failed", { tenantId, error: err.message })
    return { ok: false, error: "Couldn't load the checklist." }
  }

  return {
    ok: true,
    progress: {
      flavours: flavours.count ?? 0,
      hookahs: hookahs.count ?? 0,
      stations: stations.count ?? 0,
      whatsappRequests: Math.max((allRequests.count ?? 0) - (floorRequests.count ?? 0), 0),
      sessionsStarted: started.count ?? 0,
      sessionsEnded: ended.count ?? 0,
      onlinePayment: (setting.data as { online_payment_enabled?: boolean } | null)?.online_payment_enabled === true && (yoco.count ?? 0) > 0,
    },
  }
}
