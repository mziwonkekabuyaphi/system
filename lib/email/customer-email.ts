// lib/email/customer-email.ts
// Keeping a customer's email address on their profile. Server only.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { cleanEmailRules, isEmailAddress, EMAIL_EVENTS } from "./events"

/**
 * For addresses typed into PUBLIC forms (kiosk, website widget, tracking page). Saves only when the customer has
 * none yet: anyone can type someone else's cellphone number, so a public form must never replace an address.
 * The shop can change it under Customers. Never throws.
 */
export async function saveCustomerEmail(tenantId: string, customer: { id: string } | { phone: string }, email: unknown): Promise<void> {
  const value = typeof email === "string" ? email.trim().toLowerCase() : ""
  if (!isEmailAddress(value)) return
  try {
    const update = getSupabaseServerClient().from("tenant_customers").update({ email: value }).eq("tenant_id", tenantId)
    const target = "id" in customer ? update.eq("id", customer.id) : update.eq("phone", customer.phone)
    const { error } = await target.is("email", null)
    if (error) console.error("[email] couldn't save a customer's address", { tenantId, error: error.message })
  } catch (error) {
    console.error("[email] couldn't save a customer's address", { tenantId, error: error instanceof Error ? error.message : String(error) })
  }
}

/** Whether this shop sends customers any booking email, so we only ask for an address when it will be used. */
export async function sendsCustomerBookingEmails(tenantId: string): Promise<boolean> {
  try {
    const { data } = await getSupabaseServerClient()
      .from("tenant_email_settings")
      .select("enabled, rules")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (data?.enabled !== true) return false
    const rules = cleanEmailRules(data.rules)
    return EMAIL_EVENTS.some((e) => e.to === "customer" && e.product === "booking" && rules[e.key])
  } catch {
    return false
  }
}
