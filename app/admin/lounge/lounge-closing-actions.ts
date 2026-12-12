// app/admin/lounge/lounge-closing-actions.ts
"use server"

/**
 * Closing the lounge for the night. Staff see what is still open (people inside, running sessions, pods that
 * need sanitising, unpaid bills), go through the closing checklist, and close. The server re-checks everything:
 *   - running sessions must be ended first (they hold a pod and a bill),
 *   - anyone still inside must be checked out (explicitly, with "check everyone out"),
 *   - every checklist item must be ticked when the lounge requires it.
 * Unpaid bills and un-sanitised pods are recorded on the closing, not blocked, so a night is never stuck open.
 * Needs lounge.operate and the owner's accepted terms; scoped by tenant_id (service-role client).
 */

import { fail, scopedAccepted, type LoungeActionResult } from "./lounge-scope"
import { INSIDE_WINDOW_HOURS, rowToLoungeSettings, type ClosingInfo } from "./lounge-types"

type S = Extract<Awaited<ReturnType<typeof scopedAccepted>>, { ok: true }>

async function gather(s: S): Promise<ClosingInfo & { insideIds: string[] }> {
  const sinceInside = new Date(Date.now() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
  const sinceBills = new Date(Date.now() - 24 * 3_600_000).toISOString()
  const [inside, active, pods, unpaid, last] = await Promise.all([
    s.supabase.from("lounge_checkins").select("id, party_size").eq("tenant_id", s.tenantId).eq("result", "admitted").is("checked_out_at", null).gte("checked_in_at", sinceInside).limit(1000),
    s.supabase.from("lounge_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "active"),
    s.supabase.from("lounge_pods").select("code").eq("tenant_id", s.tenantId).eq("status", "cleaning").is("archived_at", null).order("code"),
    s.supabase.from("lounge_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "ended").is("settled_at", null).gte("ended_at", sinceBills),
    s.supabase.from("lounge_closings").select("closed_at").eq("tenant_id", s.tenantId).order("closed_at", { ascending: false }).limit(1),
  ])
  const err = [inside, active, pods, unpaid, last].find((r) => r.error)?.error
  if (err) throw new Error(err.message)
  const rows = (inside.data ?? []) as Array<{ id: string; party_size: number }>
  return {
    insideCount: rows.reduce((n, r) => n + r.party_size, 0),
    insideIds: rows.map((r) => r.id),
    activeSessions: active.count ?? 0,
    uncleanPods: ((pods.data ?? []) as Array<{ code: string }>).map((p) => p.code),
    unpaidSessions: unpaid.count ?? 0,
    lastClosedAt: ((last.data ?? []) as Array<{ closed_at: string }>)[0]?.closed_at ?? null,
  }
}

export async function loadClosing(): Promise<{ ok: true; info: ClosingInfo } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  try {
    const { insideIds: _ids, ...info } = await gather(s)
    void _ids
    return { ok: true, info }
  } catch (err) {
    console.error("[lounge] loadClosing failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't load the closing details.")
  }
}

export async function closeLounge(input: { ticked: string[]; note?: string; checkOutEveryone: boolean }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  try {
    const { data } = await s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle()
    const floor = rowToLoungeSettings(data as Record<string, unknown> | null).floor
    const ticked = Array.isArray(input?.ticked) ? input.ticked.filter((t): t is string => typeof t === "string").slice(0, 20) : []
    if (floor.requireAllClosingItems) {
      const missing = floor.closingChecklist.find((c) => !ticked.includes(c))
      if (missing) return fail(`Tick "${missing}" first.`)
    }

    const g = await gather(s)
    if (g.activeSessions > 0) return fail(`End the ${g.activeSessions} running ${g.activeSessions === 1 ? "session" : "sessions"} first.`)
    if (g.insideCount > 0 && input.checkOutEveryone !== true) return fail(`${g.insideCount} ${g.insideCount === 1 ? "person is" : "people are"} still inside. Check everyone out to close.`)

    if (g.insideIds.length > 0) {
      const { error } = await s.supabase
        .from("lounge_checkins")
        .update({ checked_out_at: new Date().toISOString() })
        .eq("tenant_id", s.tenantId)
        .in("id", g.insideIds)
        .is("checked_out_at", null)
      if (error) return fail(error.message)
    }

    const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().replace(/\s+/g, " ").slice(0, 200) : null
    const { error } = await s.supabase.from("lounge_closings").insert([
      {
        tenant_id: s.tenantId,
        closed_by: s.actorId,
        items: ticked.filter((t) => floor.closingChecklist.includes(t)),
        note,
        checked_out: g.insideCount,
        unpaid_sessions: g.unpaidSessions,
        unclean_pods: g.uncleanPods.length,
      },
    ])
    if (error) return fail(error.message)
    return { ok: true }
  } catch (err) {
    console.error("[lounge] closeLounge failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't close the lounge. Please try again.")
  }
}
