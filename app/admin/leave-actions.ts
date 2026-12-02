// app/admin/leave-actions.ts
"use server"

/**
 * Manager side of leave (Staff > Leave): approve or reject requests, record leave
 * on someone's behalf, adjust balances, set the policy.
 *
 * requireTenantPermission("staff.manage") runs BEFORE any query, the Staff product
 * must be on, every query is filtered by tenant_id. Changes go through the
 * leave_* database functions (service role only) so the rules hold in one place:
 * no overlapping requests, no more days than the balance, approve/cancel states.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { DEFAULT_LEAVE_POLICIES, type LeaveType, type PolicyLeaveType } from "@/lib/leave/policy"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

import { mapBalances, mapLeaveRows, suggestDaysForTenant } from "@/lib/leave/server"

import type { AdminLeaveData, LeaveInput } from "./leave-types"
import { dateKeyInTz, safeTimezone } from "./tz"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { error?: undefined; supabase: ServerClient; tenantId: string; userId: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES: LeaveType[] = ["annual", "sick", "family", "unpaid"]
const POLICY_TYPES: PolicyLeaveType[] = ["annual", "sick", "family"]

async function ctx(): Promise<Ctx | { error: string }> {
  const check = await requireTenantPermission("staff.manage")
  if (!check.ok) return { error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "Supabase isn't configured." }
  if (!(await isProductEnabled(supabase, check.member.tenantId, "staff"))) {
    return { error: "Staff Management isn't switched on for this shop." }
  }
  return { supabase, tenantId: check.member.tenantId, userId: check.member.userId }
}

async function logLeave(c: Ctx, action: string, staffId?: string | null) {
  const { error } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: staffId ?? null, actor_profile_id: c.userId, category: "staff", action },
  ])
  if (error) console.error(`Failed to log activity (leave): ${error.message}`)
}

/** Database errors raised on purpose (errcode P0001) are written for the user; anything else is not shown raw. */
function friendly(error: { code?: string; message: string }): string {
  return error.code === "P0001" ? error.message : "Couldn't save that. Please try again."
}

export async function getLeaveDaySuggestion(start: string, end: string): Promise<Result<{ days: number }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  return { ok: true, days: await suggestDaysForTenant(c.supabase, c.tenantId, start, end) }
}

export async function getLeaveData(): Promise<Result<{ data: AdminLeaveData }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }

  const { data: tsRow } = await c.supabase.from("tenant_settings").select("timezone").eq("tenant_id", c.tenantId).maybeSingle()
  const today = dateKeyInTz(new Date(), safeTimezone(tsRow?.timezone))

  const [staffRes, pendingRes, upcomingRes, recentRes, policyRes] = await Promise.all([
    c.supabase.from("staff").select("id, name").eq("tenant_id", c.tenantId).eq("active", true).order("name"),
    c.supabase.from("leave_requests").select("*").eq("tenant_id", c.tenantId).eq("status", "pending").order("start_date").limit(200),
    c.supabase
      .from("leave_requests")
      .select("*")
      .eq("tenant_id", c.tenantId)
      .eq("status", "approved")
      .gte("end_date", today)
      .order("start_date")
      .limit(200),
    c.supabase
      .from("leave_requests")
      .select("*")
      .eq("tenant_id", c.tenantId)
      .in("status", ["approved", "rejected", "cancelled"])
      .lt("end_date", today)
      .order("start_date", { ascending: false })
      .limit(30),
    c.supabase.from("leave_policies").select("leave_type, days_per_cycle, cycle_years").eq("tenant_id", c.tenantId),
  ])
  for (const r of [staffRes, pendingRes, upcomingRes, recentRes, policyRes]) if (r.error) return { ok: false, error: r.error.message }

  const staff = (staffRes.data ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))
  const names = new Map(staff.map((s) => [s.id, s.name]))

  const policies = { ...DEFAULT_LEAVE_POLICIES }
  for (const p of policyRes.data ?? []) {
    policies[p.leave_type as PolicyLeaveType] = { daysPerCycle: Number(p.days_per_cycle), cycleYears: Number(p.cycle_years) }
  }

  const balances = await Promise.all(
    staff.map(async (s) => {
      const { data } = await c.supabase.rpc("leave_balances", { p_tenant_id: c.tenantId, p_staff_id: s.id, p_on: today })
      return { staffId: s.id, staffName: s.name, balances: mapBalances(data as any[]) }
    }),
  )

  return {
    ok: true,
    data: {
      pending: mapLeaveRows(pendingRes.data ?? [], names),
      upcoming: mapLeaveRows(upcomingRes.data ?? [], names),
      recent: mapLeaveRows(recentRes.data ?? [], names),
      balances,
      policies,
      staff,
    },
  }
}

export async function reviewLeave(requestId: string, approve: boolean, note?: string): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!UUID.test(requestId)) return { ok: false, error: "Request not found." }
  const { error } = await c.supabase.rpc("leave_review", {
    p_tenant_id: c.tenantId,
    p_request_id: requestId,
    p_approve: approve,
    p_actor: c.userId,
    p_note: note?.trim().slice(0, 300) || null,
  })
  if (error) return { ok: false, error: friendly(error) }
  await logLeave(c, approve ? "Approved a leave request" : "Declined a leave request")
  revalidatePath("/admin")
  return { ok: true }
}

export async function recordLeave(input: LeaveInput): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!input.staffId || !UUID.test(input.staffId)) return { ok: false, error: "Choose a staff member." }
  if (!TYPES.includes(input.type)) return { ok: false, error: "Choose a leave type." }
  if (!ISO_DATE.test(input.startDate) || !ISO_DATE.test(input.endDate)) return { ok: false, error: "Choose the dates." }
  const { error } = await c.supabase.rpc("leave_submit", {
    p_tenant_id: c.tenantId,
    p_staff_id: input.staffId,
    p_leave_type: input.type,
    p_start: input.startDate,
    p_end: input.endDate,
    p_days: input.days,
    p_reason: input.reason?.trim().slice(0, 300) || null,
    p_actor: c.userId,
    p_source: "manager",
  })
  if (error) return { ok: false, error: friendly(error) }
  await logLeave(c, "Recorded leave for a staff member", input.staffId)
  revalidatePath("/admin")
  return { ok: true }
}

export async function cancelLeaveAsManager(requestId: string): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!UUID.test(requestId)) return { ok: false, error: "Request not found." }
  const { error } = await c.supabase.rpc("leave_cancel", {
    p_tenant_id: c.tenantId,
    p_request_id: requestId,
    p_staff_id: null,
    p_actor: c.userId,
  })
  if (error) return { ok: false, error: friendly(error) }
  await logLeave(c, "Cancelled a leave request")
  revalidatePath("/admin")
  return { ok: true }
}

export async function adjustLeaveBalance(input: {
  staffId: string
  type: PolicyLeaveType
  days: number
  reason: string
}): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!UUID.test(input.staffId)) return { ok: false, error: "Choose a staff member." }
  if (!POLICY_TYPES.includes(input.type)) return { ok: false, error: "Choose a leave type." }
  if (!Number.isFinite(input.days) || input.days === 0 || Math.abs(input.days) > 365 || input.days * 2 !== Math.round(input.days * 2)) {
    return { ok: false, error: "Enter the days to add (or a negative number to take off), in halves." }
  }
  const reason = input.reason.trim()
  if (reason.length < 3) return { ok: false, error: "Give a reason for the adjustment." }

  const { data: staff } = await c.supabase.from("staff").select("id").eq("id", input.staffId).eq("tenant_id", c.tenantId).maybeSingle()
  if (!staff) return { ok: false, error: "Staff member not found." }

  const { error } = await c.supabase.from("leave_adjustments").insert({
    tenant_id: c.tenantId,
    staff_id: input.staffId,
    leave_type: input.type,
    days: input.days,
    reason: reason.slice(0, 300),
    created_by: c.userId,
  })
  if (error) return { ok: false, error: "Couldn't save the adjustment." }
  await logLeave(c, `Adjusted a leave balance by ${input.days} days`, input.staffId)
  revalidatePath("/admin")
  return { ok: true }
}

export async function saveLeavePolicies(
  policies: Record<PolicyLeaveType, { daysPerCycle: number; cycleYears: number }>,
): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  const rows = []
  for (const t of POLICY_TYPES) {
    const p = policies[t]
    if (!p || !Number.isFinite(p.daysPerCycle) || p.daysPerCycle < 0 || p.daysPerCycle > 365 || p.daysPerCycle * 2 !== Math.round(p.daysPerCycle * 2)) {
      return { ok: false, error: "Days must be between 0 and 365, in halves." }
    }
    if (!Number.isInteger(p.cycleYears) || p.cycleYears < 1 || p.cycleYears > 5) return { ok: false, error: "The cycle must be 1 to 5 years." }
    rows.push({ tenant_id: c.tenantId, leave_type: t, days_per_cycle: p.daysPerCycle, cycle_years: p.cycleYears })
  }
  const { error } = await c.supabase.from("leave_policies").upsert(rows)
  if (error) return { ok: false, error: "Couldn't save the leave policy." }
  await logLeave(c, "Updated the leave policy")
  revalidatePath("/admin")
  return { ok: true }
}
