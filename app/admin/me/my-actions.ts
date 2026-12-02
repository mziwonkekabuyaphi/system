// app/admin/me/my-actions.ts
"use server"

/**
 * Staff self-service ("My work"). The caller is identified by their signed-in
 * profile -> staff.profile_id, never by an id sent from the browser, so a staff
 * member can only ever see and change their own rows. No admin permission is
 * needed (staff roles don't have one); an active tenant membership and the
 * shop's Staff product are.
 *
 * Read: upcoming published rota, leave balances and requests, paid payslips.
 * Write: request leave, cancel a request that is still waiting.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"

import { mapBalances, mapLeaveRows, suggestDaysForTenant } from "@/lib/leave/server"
import {
  BANK_ACCOUNT_TYPES,
  last4,
  normalizeBankAccountNumber,
  normalizeBranchCode,
  normalizeShortText,
} from "@/lib/payroll/staff-details"

import type { LeaveBalance, LeaveRequestRow } from "../leave-types"
import { addDaysKey, dateKeyInTz, safeTimezone } from "../tz"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface MyShift {
  date: string
  startTime: string
  endTime: string
}
export interface MyPayslip {
  id: string
  periodStart: string
  periodEnd: string
  finalPay: number
  paidAt: string | null
}
export interface MyWorkData {
  staffName: string
  shifts: MyShift[]
  balances: LeaveBalance[]
  requests: LeaveRequestRow[]
  payslips: MyPayslip[]
  today: string
}

async function ownContext(): Promise<
  | { error: string }
  | { error?: undefined; supabase: ServerClient; tenantId: string; staffId: string; staffName: string; userId: string; tz: string }
> {
  const { userId, tenantId } = await requireTenantMember()
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "Supabase isn't configured." }
  if (!(await isProductEnabled(supabase, tenantId, "staff"))) return { error: "Staff Management isn't switched on for this shop." }
  const { data: staff } = await supabase
    .from("staff")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("profile_id", userId)
    .eq("active", true)
    .maybeSingle()
  if (!staff) return { error: "Your login isn't linked to a staff record yet. Ask your manager to link it." }
  const { data: ts } = await supabase.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle()
  return { supabase, tenantId, staffId: staff.id as string, staffName: staff.name as string, userId, tz: safeTimezone(ts?.timezone) }
}

export async function getMyWork(): Promise<Result<{ data: MyWorkData }>> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const today = dateKeyInTz(new Date(), c.tz)

  // Only PUBLISHED rotas are visible to staff, same as the RLS policy on scheduled_shifts.
  const { data: published } = await c.supabase
    .from("shift_schedules")
    .select("id")
    .eq("tenant_id", c.tenantId)
    .eq("status", "published")
    .gte("period_end", today)
  const ids = (published ?? []).map((s) => s.id as string)

  const [shiftRes, balRes, reqRes, payRes] = await Promise.all([
    ids.length
      ? c.supabase
          .from("scheduled_shifts")
          .select("shift_date, start_time, end_time")
          .eq("tenant_id", c.tenantId)
          .eq("staff_id", c.staffId)
          .eq("status", "scheduled")
          .in("schedule_id", ids)
          .gte("shift_date", today)
          .lte("shift_date", addDaysKey(today, 30))
          .order("shift_date")
          .order("start_time")
      : Promise.resolve({ data: [], error: null }),
    c.supabase.rpc("leave_balances", { p_tenant_id: c.tenantId, p_staff_id: c.staffId, p_on: today }),
    c.supabase
      .from("leave_requests")
      .select("*")
      .eq("tenant_id", c.tenantId)
      .eq("staff_id", c.staffId)
      .order("start_date", { ascending: false })
      .limit(20),
    // Staff only see a payslip once it has been paid.
    c.supabase
      .from("staff_payroll")
      .select("id, period_start, period_end, final_pay, paid_at")
      .eq("tenant_id", c.tenantId)
      .eq("staff_id", c.staffId)
      .eq("payment_status", "paid")
      .order("period_end", { ascending: false })
      .limit(24),
  ])
  for (const r of [shiftRes, balRes, reqRes, payRes]) if (r.error) return { ok: false, error: "Couldn't load your details." }

  return {
    ok: true,
    data: {
      staffName: c.staffName,
      today,
      shifts: (shiftRes.data ?? []).map((s: any) => ({
        date: s.shift_date,
        startTime: String(s.start_time).slice(0, 5),
        endTime: String(s.end_time).slice(0, 5),
      })),
      balances: mapBalances(balRes.data as any[]),
      requests: mapLeaveRows(reqRes.data ?? [], new Map([[c.staffId, c.staffName]])),
      payslips: (payRes.data ?? []).map((p: any) => ({
        id: p.id,
        periodStart: p.period_start,
        periodEnd: p.period_end,
        finalPay: Number(p.final_pay),
        paidAt: p.paid_at ?? null,
      })),
    },
  }
}

export async function getMyLeaveDaySuggestion(start: string, end: string): Promise<Result<{ days: number }>> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  return { ok: true, days: await suggestDaysForTenant(c.supabase, c.tenantId, start, end) }
}

export async function submitMyLeave(input: {
  type: "annual" | "sick" | "family" | "unpaid"
  startDate: string
  endDate: string
  days: number
  reason?: string
}): Promise<Result> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!ISO_DATE.test(input.startDate) || !ISO_DATE.test(input.endDate)) return { ok: false, error: "Choose the dates." }
  if (input.startDate < addDaysKey(dateKeyInTz(new Date(), c.tz), -7) && input.type !== "sick") {
    return { ok: false, error: "That start date is too far in the past. Ask your manager to record it." }
  }
  const { error } = await c.supabase.rpc("leave_submit", {
    p_tenant_id: c.tenantId,
    p_staff_id: c.staffId,
    p_leave_type: input.type,
    p_start: input.startDate,
    p_end: input.endDate,
    p_days: input.days,
    p_reason: input.reason?.trim().slice(0, 300) || null,
    p_actor: c.userId,
    p_source: "staff",
  })
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Couldn't send your request. Please try again." }
  revalidatePath("/admin/me")
  return { ok: true }
}

export async function cancelMyLeave(requestId: string): Promise<Result> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!UUID.test(requestId)) return { ok: false, error: "Request not found." }
  const { error } = await c.supabase.rpc("leave_cancel", {
    p_tenant_id: c.tenantId,
    p_request_id: requestId,
    p_staff_id: c.staffId,
    p_actor: c.userId,
  })
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Couldn't cancel that." }
  revalidatePath("/admin/me")
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Own bank details. A staff member can only REQUEST a change: it takes effect when a
// payroll manager (someone else) approves it, so a hijacked login can't redirect pay.
// The full account number is never sent back to the browser, only the last 4 digits.
// ---------------------------------------------------------------------------
export interface MyBankData {
  current: { bankName: string | null; accountLast4: string | null; accountType: string | null } | null
  pending: { bankName: string; accountLast4: string; accountType: string; createdAt: string } | null
  lastDecision: { status: "approved" | "rejected"; note: string | null; at: string | null } | null
}

export async function getMyBank(): Promise<Result<{ bank: MyBankData }>> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const [curRes, pendRes, lastRes] = await Promise.all([
    c.supabase
      .from("staff_payroll_details")
      .select("bank_name, bank_account_number, bank_account_type")
      .eq("tenant_id", c.tenantId)
      .eq("staff_id", c.staffId)
      .maybeSingle(),
    c.supabase
      .from("staff_bank_change_requests")
      .select("bank_name, bank_account_number, bank_account_type, created_at")
      .eq("tenant_id", c.tenantId)
      .eq("staff_id", c.staffId)
      .eq("status", "pending")
      .maybeSingle(),
    c.supabase
      .from("staff_bank_change_requests")
      .select("status, review_note, reviewed_at")
      .eq("tenant_id", c.tenantId)
      .eq("staff_id", c.staffId)
      .in("status", ["approved", "rejected"])
      .order("reviewed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (curRes.error || pendRes.error || lastRes.error) return { ok: false, error: "Couldn't load your bank details." }
  const cur = curRes.data
  const pend = pendRes.data
  const last = lastRes.data
  return {
    ok: true,
    bank: {
      current:
        cur && cur.bank_account_number
          ? { bankName: cur.bank_name ?? null, accountLast4: last4(cur.bank_account_number), accountType: cur.bank_account_type ?? null }
          : null,
      pending: pend
        ? {
            bankName: pend.bank_name as string,
            accountLast4: last4(pend.bank_account_number as string) ?? "",
            accountType: pend.bank_account_type as string,
            createdAt: pend.created_at as string,
          }
        : null,
      lastDecision: last ? { status: last.status as "approved" | "rejected", note: last.review_note ?? null, at: last.reviewed_at ?? null } : null,
    },
  }
}

export async function submitMyBankChange(input: {
  bankName: string
  accountNumber: string
  confirmAccountNumber: string
  branchCode: string
  accountType: string
}): Promise<Result> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }

  const bank = normalizeShortText(input.bankName, "Bank name", 60)
  if (!bank.ok) return { ok: false, error: bank.error }
  if (!bank.value || bank.value.length < 2) return { ok: false, error: "Enter the name of your bank." }
  const account = normalizeBankAccountNumber(input.accountNumber)
  if (!account.ok) return { ok: false, error: account.error }
  if (!account.value) return { ok: false, error: "Enter your account number." }
  const again = normalizeBankAccountNumber(input.confirmAccountNumber)
  if (!again.ok || again.value !== account.value) return { ok: false, error: "The two account numbers don't match." }
  const branch = normalizeBranchCode(input.branchCode)
  if (!branch.ok) return { ok: false, error: branch.error }
  if (!(BANK_ACCOUNT_TYPES as string[]).includes(input.accountType)) return { ok: false, error: "Choose the account type." }

  const { error } = await c.supabase.rpc("bank_change_submit", {
    p_tenant_id: c.tenantId,
    p_staff_id: c.staffId,
    p_bank_name: bank.value,
    p_account: account.value,
    p_branch: branch.value,
    p_type: input.accountType,
    p_actor: c.userId,
  })
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Couldn't send your request. Please try again." }

  // Audit trail for managers. Never includes any account digits.
  const { error: logError } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: c.staffId, actor_profile_id: c.userId, category: "payroll", action: "Requested a bank detail change" },
  ])
  if (logError) console.error(`Failed to log activity (bank change): ${logError.message}`)
  revalidatePath("/admin/me")
  return { ok: true }
}

export async function cancelMyBankChange(): Promise<Result> {
  const c = await ownContext()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const { data: pend } = await c.supabase
    .from("staff_bank_change_requests")
    .select("id")
    .eq("tenant_id", c.tenantId)
    .eq("staff_id", c.staffId)
    .eq("status", "pending")
    .maybeSingle()
  if (!pend) return { ok: false, error: "There is nothing waiting to cancel." }
  const { error } = await c.supabase.rpc("bank_change_cancel", { p_tenant_id: c.tenantId, p_request_id: pend.id, p_staff_id: c.staffId })
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Couldn't cancel that." }
  revalidatePath("/admin/me")
  return { ok: true }
}
