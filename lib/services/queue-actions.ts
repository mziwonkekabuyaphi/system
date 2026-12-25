// Server-only: call, done and remove for a queue entry. Shared by the admin queue (app/admin/actions.ts)
// and the staff phone queue (app/staff/[slug]/queue). These functions do NOT check who is asking:
// every caller must do that first and pass a tenantId it worked out on the server.
//
// Each status change is guarded in the UPDATE's own WHERE clause, so two people pressing the same
// button at once can't both succeed. The triggers on queue_entries (notify, billing, commission)
// fire as usual.
import type { SupabaseClient } from "@supabase/supabase-js"
import { getQueueSimulation } from "@/lib/services/queue"

export const QUEUE_ENTRY_CHANGED = "This queue entry was already changed by someone else — the list has been refreshed."

export type QueueResult = { ok: true } | { ok: false; error: string }

/** Who gets the credit (commission is paid on this). overwrite = replace whoever is already recorded. */
export type Credit = { staffId: string | null; overwrite: boolean }

/** Credit someone only if nobody is recorded yet, while the entry is still in `status`. */
async function creditIfUnassigned(db: SupabaseClient, tenantId: string, id: string, staffId: string, status: "waiting" | "called") {
  return db.from("queue_entries").update({ staff_id: staffId }).eq("id", id).eq("tenant_id", tenantId).eq("status", status).is("staff_id", null)
}

export async function callEntry(db: SupabaseClient, tenantId: string, id: string, credit: Credit): Promise<QueueResult> {
  const patch: Record<string, unknown> = { status: "called", called_at: new Date().toISOString() }
  if (credit.staffId && credit.overwrite) patch.staff_id = credit.staffId
  if (credit.staffId && !credit.overwrite) {
    const { error } = await creditIfUnassigned(db, tenantId, id, credit.staffId, "waiting")
    if (error) return { ok: false, error: error.message }
  }

  const { data, error } = await db
    .from("queue_entries")
    .update(patch)
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "waiting") // only a waiting customer can be called
    .select("id")
  if (error) return { ok: false, error: error.message }
  return data?.length ? { ok: true } : { ok: false, error: QUEUE_ENTRY_CHANGED }
}

/** Staff are settled BEFORE the status flips to done, because the commission trigger runs on that flip. */
export async function finishEntry(db: SupabaseClient, tenantId: string, id: string, credit: Credit): Promise<QueueResult> {
  if (credit.staffId) {
    const { error } = credit.overwrite
      ? await db.from("queue_entries").update({ staff_id: credit.staffId }).eq("id", id).eq("tenant_id", tenantId).eq("status", "called")
      : await creditIfUnassigned(db, tenantId, id, credit.staffId, "called")
    if (error) return { ok: false, error: error.message }
  }

  const { data, error } = await db
    .from("queue_entries")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "called") // only a called customer can be marked done
    .select("id")
  if (error) return { ok: false, error: error.message }
  return data?.length ? { ok: true } : { ok: false, error: QUEUE_ENTRY_CHANGED }
}

/** Hard delete, only for entries still in the live queue (never visit history). */
export async function removeEntry(db: SupabaseClient, tenantId: string, id: string): Promise<{ ok: true; wasCalled: boolean } | { ok: false; error: string }> {
  const { data, error } = await db
    .from("queue_entries")
    .delete()
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .in("status", ["waiting", "called"])
    .select("id, status")
  if (error) return { ok: false, error: error.message }
  if (!data?.length) return { ok: false, error: QUEUE_ENTRY_CHANGED }
  return { ok: true, wasCalled: data.some((d: { status: string }) => d.status === "called") }
}

/** queue_settings.auto_call_next. Runs after a slot frees up. If it is on, and fewer people are being
 *  served than there are active staff, calls the next waiting customer (per getQueueSimulation, so it
 *  honours the queue mode). True when someone was called. Never throws. */
export async function autoCallNext(db: SupabaseClient, tenantId: string): Promise<boolean> {
  try {
    const { data: settings, error: settingsError } = await db.from("queue_settings").select("auto_call_next").eq("tenant_id", tenantId).maybeSingle()
    if (settingsError || !settings?.auto_call_next) return false

    const [calledRes, staffRes, waitingRes] = await Promise.all([
      db.from("queue_entries").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "called"),
      db.from("staff").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("active", true),
      db.from("queue_entries").select("id").eq("tenant_id", tenantId).eq("status", "waiting"),
    ])
    if (calledRes.error || staffRes.error || waitingRes.error) return false

    // At least 1, so a shop with no staff records can still use auto-call.
    if ((calledRes.count ?? 0) >= Math.max(1, staffRes.count ?? 0)) return false

    const waitingIds = new Set((waitingRes.data ?? []).map((r: { id: string }) => r.id))
    if (waitingIds.size === 0) return false

    let nextId: string | null = null
    let nextPosition = Number.MAX_SAFE_INTEGER
    for (const [id, entry] of await getQueueSimulation(tenantId)) {
      if (waitingIds.has(id) && entry.position < nextPosition) {
        nextId = id
        nextPosition = entry.position
      }
    }
    if (!nextId) return false

    return (await callEntry(db, tenantId, nextId, { staffId: null, overwrite: false })).ok
  } catch (err) {
    console.error("[queue] autoCallNext failed", { tenantId, err })
    return false
  }
}
