// lib/services/customer-name-setting.ts
/**
 * booking_settings.require_customer_name / queue_settings.require_customer_name (default true).
 * true  = a customer must give a name before booking / joining the queue on WhatsApp
 *         (bookings also ask after confirming if it is still missing).
 * false = they can go ahead without one.
 *
 * Fails SAFE: a missing row, a missing column (migration not applied yet) or a failed read all mean "ask for the name",
 * which is how the system behaved before this setting existed.
 */
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export async function readRequireCustomerName(tenantId: string, entry: "book" | "queue" = "book"): Promise<boolean> {
  const table = entry === "queue" ? "queue_settings" : "booking_settings"
  try {
    const { data, error } = await getSupabaseServerClient()
      .from(table)
      .select("require_customer_name")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (error) {
      // 42703 = column doesn't exist yet: keep asking, no noise.
      if ((error as { code?: string }).code !== "42703") {
        console.error("[name-gate] require_customer_name lookup failed", { tenantId, table, error: error.message })
      }
      return true
    }
    return data?.require_customer_name !== false
  } catch (error) {
    console.error("[name-gate] require_customer_name lookup threw", { tenantId, table, error })
    return true
  }
}
