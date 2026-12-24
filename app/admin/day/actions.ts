"use server"

import { revalidatePath } from "next/cache"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isProductEnabled } from "@/lib/services/plans"

/** Give a waiting or called walk-in to a staff member (empty = anyone). */
export async function assignWalkIn(formData: FormData): Promise<void> {
  const check = await requireTenantPermission("queue.manage")
  const db = getSupabaseServerClient()
  if (!check.ok || !db) return
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(db, tenantId, "queue"))) return

  const entryId = String(formData.get("entry") ?? "")
  const staffId = String(formData.get("staff") ?? "") || null
  if (staffId) {
    // The staff member must belong to this shop.
    const { data } = await db.from("staff").select("id").eq("tenant_id", tenantId).eq("id", staffId).maybeSingle()
    if (!data) return
  }
  const { error } = await db
    .from("queue_entries")
    .update({ staff_id: staffId })
    .eq("tenant_id", tenantId)
    .eq("id", entryId)
    .in("status", ["waiting", "called"])
  if (error) console.error("[day-view] assign failed:", error.message)
  revalidatePath("/admin/day")
}
