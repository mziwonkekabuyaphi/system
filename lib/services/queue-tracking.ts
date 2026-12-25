// File: lib/services/queue-tracking.ts
// ============================================================================
// The live-tracking LINK for a queue entry: https://<app>/track/<token> (the same page as order tracking).
// Best effort by design: if the link can't be built (app URL not configured, the tracking_token migration not
// run yet, a read error) the WhatsApp reply simply goes out without it. Joining the queue must never fail
// because of this, which is also why the token is read separately and not in joinQueue()'s insert.
// ============================================================================

import type { SupabaseClient } from "@supabase/supabase-js"
import { buildTrackingLink } from "@/lib/services/orders/orders.tracking"

export async function getQueueTrackingLink(db: SupabaseClient, tenantId: string, queueEntryId: string): Promise<string | null> {
  try {
    const { data, error } = await db
      .from("queue_entries")
      .select("tracking_token")
      .eq("tenant_id", tenantId)
      .eq("id", queueEntryId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return buildTrackingLink((data as { tracking_token?: string | null } | null)?.tracking_token)
  } catch (e) {
    console.error("[queue] tracking link unavailable", { tenantId, error: e instanceof Error ? e.message : String(e) })
    return null
  }
}

/** The lines added to the "you're in the queue" reply. Empty when there is no link. */
export async function queueTrackingNote(db: SupabaseClient, tenantId: string, queueEntryId: string): Promise<string> {
  const link = await getQueueTrackingLink(db, tenantId, queueEntryId)
  return link ? `\n\n📍 Follow your place in line live:\n${link}` : ""
}
