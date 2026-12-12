// app/admin/lounge/lounge-progress-actions.ts
"use server"

/**
 * Counts for the "Getting started" checklist on the Lounge page. Read-only; lounge.view is enough.
 * Head-only count queries scoped by tenant_id (service-role client), so no rows are fetched.
 */

import { fail, scoped } from "./lounge-scope"
import type { SetupProgress } from "./lounge-types"

export async function loadSetupProgress(): Promise<{ ok: true; progress: SetupProgress } | { ok: false; error: string }> {
  const s = await scoped("lounge.view")
  if (!s.ok) return s
  const count = (table: string, extra?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = s.supabase.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId)
    if (extra) q = extra(q)
    return q
  }
  const [pods, members, checkins, sessions] = await Promise.all([
    count("lounge_pods", (q) => q.is("archived_at", null)),
    count("lounge_members"),
    count("lounge_checkins", (q) => q.eq("result", "admitted")),
    count("lounge_sessions"),
  ])
  const err = [pods, members, checkins, sessions].find((r) => r.error)?.error
  if (err) {
    console.error("[lounge] loadSetupProgress failed", { tenantId: s.tenantId, error: err.message })
    return fail("Couldn't load the checklist.")
  }
  return { ok: true, progress: { pods: pods.count ?? 0, members: members.count ?? 0, checkins: checkins.count ?? 0, sessions: sessions.count ?? 0 } }
}
