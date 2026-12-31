// lib/email/booking-hooks.ts
// The two things the database can't work out by itself. Server only. Neither ever throws.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { cleanEmailRules, isEmailAddress } from "./events"
import { sendEmail } from "./send"

/** Call right after the SHOP cancels, declines or approves, so the customer (not the owner) is told. */
export async function markBookingChangeByShop(tenantId: string, bookingId: string): Promise<void> {
  try {
    await getSupabaseServerClient()
      .from("email_booking_events")
      .update({ by_shop: true })
      .eq("tenant_id", tenantId)
      .eq("booking_id", bookingId)
      .is("processed_at", null)
  } catch (error) {
    console.error("[email] couldn't mark a shop change", { tenantId, bookingId, error: error instanceof Error ? error.message : String(error) })
  }
}

/** A payment that arrived too late: no booking exists, so it is sent directly. */
export async function emailPaymentRefund(tenantId: string, customerId: string | undefined, refunded: boolean): Promise<void> {
  try {
    if (!customerId) return
    const db = getSupabaseServerClient()
    const { data: settings } = await db.from("tenant_email_settings").select("enabled, rules").eq("tenant_id", tenantId).maybeSingle()
    if (settings?.enabled !== true || !cleanEmailRules(settings.rules).booking_payment) return
    const { data: customer } = await db.from("tenant_customers").select("email").eq("tenant_id", tenantId).eq("id", customerId).maybeSingle()
    const to = customer?.email as string | null | undefined
    if (!isEmailAddress(to)) return
    await sendEmail({
      tenantId,
      to,
      subject: "About your payment",
      heading: "Your booking wasn't confirmed",
      lines: ["Your payment arrived too late, so the booking wasn't confirmed.", refunded ? "It has been refunded in full." : "You will be refunded in full."],
      event: "booking_payment",
    })
  } catch (error) {
    console.error("[email] refund email failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
  }
}
