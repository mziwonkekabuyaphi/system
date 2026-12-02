// app/admin/bank-change-actions.ts
"use server"

/**
 * Manager side of staff bank-detail changes (Payroll tab, payroll.manage).
 *
 * A staff member requests a change from "My work"; nothing is applied until a
 * payroll manager approves it, and the database refuses approval by the person the
 * details belong to (or who requested them). Only the LAST 4 digits of any account
 * number are returned to the browser. Approving goes through bank_change_review(),
 * which applies the change and updates the request in one transaction.
 *
 * requireTenantPermission("payroll.manage") runs before any query, the Payroll product
 * must be on, and every query is filtered by tenant_id.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { last4 } from "@/lib/payroll/staff-details"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface AdminBankChange {
  id: string
  staffName: string
  bankName: string
  accountLast4: string
  branchCode: string | null
  accountType: string
  /** What is on file now (last 4 only), or null if nothing yet. */
  currentBankName: string | null
  currentLast4: string | null
  createdAt: string
}

export async function getBankChangeRequests(): Promise<Result<{ requests: AdminBankChange[] }>> {
  const check = await requireTenantPermission("payroll.manage")
  if (!check.ok) return { ok: false, error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(supabase, tenantId, "payroll"))) return { ok: false, error: "Payroll isn't switched on for this shop." }

  const { data, error } = await supabase
    .from("staff_bank_change_requests")
    .select("id, staff_id, bank_name, bank_account_number, bank_branch_code, bank_account_type, created_at, staff ( name )")
    .eq("tenant_id", tenantId)
    .eq("status", "pending")
    .order("created_at")
    .limit(100)
  if (error) return { ok: false, error: "Couldn't load bank change requests." }

  const ids = (data ?? []).map((r: any) => r.staff_id as string)
  const current = new Map<string, { bank_name: string | null; bank_account_number: string | null }>()
  if (ids.length) {
    const { data: cur } = await supabase
      .from("staff_payroll_details")
      .select("staff_id, bank_name, bank_account_number")
      .eq("tenant_id", tenantId)
      .in("staff_id", ids)
    for (const c of cur ?? []) current.set(c.staff_id as string, c as any)
  }

  return {
    ok: true,
    requests: (data ?? []).map((r: any) => ({
      id: r.id,
      staffName: r.staff?.name ?? "Staff member",
      bankName: r.bank_name,
      accountLast4: last4(r.bank_account_number) ?? "",
      branchCode: r.bank_branch_code ?? null,
      accountType: r.bank_account_type,
      currentBankName: current.get(r.staff_id)?.bank_name ?? null,
      currentLast4: last4(current.get(r.staff_id)?.bank_account_number),
      createdAt: r.created_at,
    })),
  }
}

export async function reviewBankChange(requestId: string, approve: boolean, note?: string): Promise<Result> {
  const check = await requireTenantPermission("payroll.manage")
  if (!check.ok) return { ok: false, error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(supabase, tenantId, "payroll"))) return { ok: false, error: "Payroll isn't switched on for this shop." }
  if (!UUID.test(requestId)) return { ok: false, error: "Request not found." }

  const { error } = await supabase.rpc("bank_change_review", {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_approve: approve,
    p_actor: check.member.userId,
    p_note: note?.trim().slice(0, 300) || null,
  })
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Couldn't save that. Please try again." }

  const { error: logError } = await supabase.from("staff_activity_logs").insert([
    {
      tenant_id: tenantId,
      staff_id: null,
      actor_profile_id: check.member.userId,
      category: "payroll",
      action: approve ? "Approved a staff bank detail change" : "Declined a staff bank detail change",
    },
  ])
  if (logError) console.error(`Failed to log activity (bank change): ${logError.message}`)
  revalidatePath("/admin")
  return { ok: true }
}
