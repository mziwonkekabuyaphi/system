"use server"

// The tracking token is the credential: it can only add an address to the customer of that one booking.
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { TRACKING_TOKEN_RE } from "@/lib/services/orders/orders.tracking"
import { saveCustomerEmail } from "@/lib/email/customer-email"
import { isEmailAddress } from "@/lib/email/events"

export async function saveTrackingEmail(token: string, email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const fail = (error: string) => ({ ok: false as const, error })
  const value = String(email ?? "").trim()
  if (!isEmailAddress(value)) return fail("Please enter a valid email address.")
  if (!TRACKING_TOKEN_RE.test(String(token))) return fail("This link isn\u2019t valid.")
  try {
    const db = getSupabaseServerClient()
    const limit = { p_key: `track-email:${token}`, p_limit: 5, p_window_seconds: 3600 }
    const limited = await db.rpc("is_rate_limited", limit)
    if (limited.error || limited.data) return fail("Too many tries. Please try again later.")
    await db.rpc("check_rate_limit", limit)

    const { data: booking } = await db.from("bookings").select("tenant_id, customer_id").eq("tracking_token", token).maybeSingle()
    if (!booking?.customer_id) return fail("We couldn\u2019t find that booking.")
    await saveCustomerEmail(String(booking.tenant_id), { id: String(booking.customer_id) }, value)
    return { ok: true }
  } catch (error) {
    console.error("[track] saving email failed", error)
    return fail("Something went wrong. Please try again.")
  }
}
