// lib/services/customer-name-setting.ts
/**
 * booking_settings.require_customer_name (default true).
 * true  = a customer must give a name before booking on WhatsApp (and is asked for one after confirming if it is missing).
 * false = they can book without one.
 *
 * Fails SAFE: a missing row, a missing column (migration not applied yet) or a failed read all mean "ask for the name",
 * which is how the system behaved before this setting existed.
 */
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export async function readRequireCustomerName(tenantId: string): Promise<boolean> {
  try {
    const { data, error } = await getSupabaseServerClient()
      .from("booking_settings")
      .select("require_customer_name")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (error) {
      // 42703 = column doesn't exist yet: keep asking, no noise.
      if ((error as { code?: string }).code !== "42703") {
        console.error("[booking] require_customer_name lookup failed", { tenantId, error: error.message })
      }
      return true
    }
    return data?.require_customer_name !== false
  } catch (error) {
    console.error("[booking] require_customer_name lookup threw", { tenantId, error })
    return true
  }
}
