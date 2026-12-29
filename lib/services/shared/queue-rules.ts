// lib/services/shared/queue-rules.ts
// "What customers can do" switches from Queue rules. A failed read keeps the default (allowed).
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export interface QueueCustomerRules {
  allowLeave: boolean
  allowPositionCheck: boolean
  showWait: boolean
}

export async function getQueueCustomerRules(tenantId: string): Promise<QueueCustomerRules> {
  const supabase = getSupabaseServerClient()
  const result = supabase
    ? await supabase
        .from("queue_settings")
        .select("allow_customers_leave, allow_position_check, show_estimated_wait")
        .eq("tenant_id", tenantId)
        .maybeSingle()
    : null
  if (result?.error) console.error("[queue-rules] read failed, using defaults", { tenantId, error: result.error.message })
  const row = result?.data
  return {
    allowLeave: row?.allow_customers_leave !== false,
    allowPositionCheck: row?.allow_position_check !== false,
    showWait: row?.show_estimated_wait !== false,
  }
}
