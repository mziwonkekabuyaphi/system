// File: lib/services/booking.tracking.ts
// ============================================================================
// The live-tracking LINK for a booking: https://<app>/track/<token> (the same page as order and queue tracking).
// Best effort by design: if the link can't be built (app URL not configured, the tracking_token migration not
// run yet, a read error) the WhatsApp message simply goes out without it. A booking confirmation must never
// fail because of this, which is also why the token is read separately and not in createBooking()'s insert.
// ============================================================================

import type { SupabaseClient } from "@supabase/supabase-js"
import { buildTrackingLink } from "@/lib/services/orders/orders.tracking"

export async function getBookingTrackingLink(db: SupabaseClient, tenantId: string, bookingId: string): Promise<string | null> {
  try {
    const { data, error } = await db.from("bookings").select("tracking_token").eq("tenant_id", tenantId).eq("id", bookingId).maybeSingle()
    if (error) throw new Error(error.message)
    return buildTrackingLink((data as { tracking_token?: string | null } | null)?.tracking_token)
  } catch (e) {
    console.error("[booking] tracking link unavailable", { tenantId, error: e instanceof Error ? e.message : String(e) })
    return null
  }
}

/** The lines added to a booking confirmation. Empty when there is no link. */
export async function bookingTrackingNote(db: SupabaseClient, tenantId: string, bookingId: string): Promise<string> {
  const link = await getBookingTrackingLink(db, tenantId, bookingId)
  return link ? `\n\n📍 Your booking page (change, directions, status):\n${link}` : ""
}
