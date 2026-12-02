// app/admin/payroll-rules-actions.ts
"use server"

/**
 * Server actions for the Payroll tab's pay rules (overtime, Sunday, public
 * holidays) and payslip adjustments (bonuses, tips, advances, ...).
 *
 * Same two-layer posture as app/admin/actions.ts: requireTenantPermission()
 * (payroll.view to read, payroll.manage to write) runs BEFORE any query, the
 * Payroll product must be switched on for the shop, and every query on the
 * service-role client is also filtered by tenant_id.
 *
 * Changing a rule or an adjustment does not touch payslips that are already
 * calculated: the admin recalculates the period to apply it.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { PAYROLL_SETTINGS_COLUMNS, rulesFromRow } from "@/lib/payroll/rules"
import type { PayRules } from "@/lib/payroll/overtime"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

import type {
  AdminAdjustmentCategory,
  AdminAdjustmentKind,
  AdminPayrollAdjustment,
  AdminPayrollAdjustmentInput,
  AdminPublicHoliday,
} from "./payroll-types"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function validDate(key: string): boolean {
  if (!ISO_DATE.test(key)) return false
  const d = new Date(`${key}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key
}

const EARNING_CATEGORIES: AdminAdjustmentCategory[] = ["bonus", "tip", "allowance", "reimbursement", "other"]
const DEDUCTION_CATEGORIES: AdminAdjustmentCategory[] = ["advance", "loan_repayment", "uniform", "garnishee", "other"]

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { error?: undefined; supabase: ServerClient; tenantId: string; userId: string }

async function ctx(level: "view" | "manage"): Promise<Ctx | { error: string }> {
  const check = await requireTenantPermission(`payroll.${level}` as const)
  if (!check.ok) return { error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "Supabase isn't configured." }
  if (!(await isProductEnabled(supabase, check.member.tenantId, "payroll"))) {
    return { error: "Payroll isn't switched on for this shop." }
  }
  return { supabase, tenantId: check.member.tenantId, userId: check.member.userId }
}

/** Best-effort audit row, same table and shape as logActivity() in actions.ts. Never includes amounts. */
async function logPayroll(c: Ctx, action: string, staffId?: string | null) {
  const { error } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: staffId ?? null, actor_profile_id: c.userId, category: "payroll", action },
  ])
  if (error) console.error(`Failed to log activity (payroll): ${error.message}`)
}

// ============================================================================
// Pay rules + holidays
// ============================================================================

export async function getPayRulesData(year: number): Promise<Result<{ rules: PayRules; holidays: AdminPublicHoliday[] }>> {
  const c = await ctx("view")
  if (c.error !== undefined) return { ok: false, error: c.error }
  const y = Number.isInteger(year) && year >= 2020 && year <= 2100 ? year : new Date().getUTCFullYear()

  const [settingsRes, holidaysRes] = await Promise.all([
    c.supabase.from("payroll_settings").select(PAYROLL_SETTINGS_COLUMNS).eq("tenant_id", c.tenantId).maybeSingle(),
    c.supabase
      .from("public_holidays")
      .select("id, tenant_id, holiday_date, name")
      .or(`tenant_id.is.null,tenant_id.eq.${c.tenantId}`)
      .gte("holiday_date", `${y}-01-01`)
      .lte("holiday_date", `${y}-12-31`)
      .order("holiday_date", { ascending: true }),
  ])
  if (settingsRes.error) return { ok: false, error: settingsRes.error.message }
  if (holidaysRes.error) return { ok: false, error: holidaysRes.error.message }

  return {
    ok: true,
    rules: rulesFromRow(settingsRes.data),
    holidays: (holidaysRes.data ?? []).map((h: any) => ({
      id: h.id,
      date: h.holiday_date,
      name: h.name,
      custom: h.tenant_id != null,
    })),
  }
}

export async function savePayRules(input: PayRules): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }

  const mult = (n: number) => Number.isFinite(n) && n >= 1 && n <= 5
  const hoursOrNull = (n: number | null, max: number) => n == null || (Number.isFinite(n) && n > 0 && n <= max)
  if (!mult(input.overtimeMultiplier) || !mult(input.sundayMultiplier) || !mult(input.holidayMultiplier)) {
    return { ok: false, error: "Rates must be between 1x and 5x." }
  }
  if (!hoursOrNull(input.dailyOvertimeAfterHours, 24)) return { ok: false, error: "Daily hours must be between 0 and 24." }
  if (!hoursOrNull(input.weeklyOvertimeAfterHours, 168)) return { ok: false, error: "Weekly hours must be between 0 and 168." }
  if (input.overtimeEnabled && input.dailyOvertimeAfterHours == null && input.weeklyOvertimeAfterHours == null) {
    return { ok: false, error: "Set when overtime starts: after a number of hours a day, a week, or both." }
  }

  const r2 = (n: number) => Math.round(n * 100) / 100
  const { error } = await c.supabase.from("payroll_settings").upsert({
    tenant_id: c.tenantId,
    overtime_enabled: input.overtimeEnabled,
    daily_overtime_after_hours: input.dailyOvertimeAfterHours == null ? null : r2(input.dailyOvertimeAfterHours),
    weekly_overtime_after_hours: input.weeklyOvertimeAfterHours == null ? null : r2(input.weeklyOvertimeAfterHours),
    overtime_multiplier: r2(input.overtimeMultiplier),
    sunday_pay_enabled: input.sundayPayEnabled,
    sunday_multiplier: r2(input.sundayMultiplier),
    holiday_pay_enabled: input.holidayPayEnabled,
    holiday_multiplier: r2(input.holidayMultiplier),
    updated_by: c.userId,
  })
  if (error) return { ok: false, error: error.message }
  await logPayroll(c, "Updated overtime and public-holiday pay rules")
  revalidatePath("/admin")
  return { ok: true }
}

export async function addPublicHoliday(date: string, name: string): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  const label = name.trim()
  if (!validDate(date)) return { ok: false, error: "Pick a valid date." }
  if (!label || label.length > 120) return { ok: false, error: "Give the day a name (up to 120 characters)." }

  const { error } = await c.supabase.from("public_holidays").insert({ tenant_id: c.tenantId, holiday_date: date, name: label })
  if (error) {
    if (error.code === "23505") return { ok: false, error: "That date is already on the list." }
    return { ok: false, error: error.message }
  }
  await logPayroll(c, `Added a holiday: ${label} (${date})`)
  return { ok: true }
}

export async function deletePublicHoliday(id: string): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  // tenant_id filter: the platform's own holidays can never be removed from here.
  const { data, error } = await c.supabase
    .from("public_holidays")
    .delete()
    .eq("id", id)
    .eq("tenant_id", c.tenantId)
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!data?.length) return { ok: false, error: "That holiday can't be removed." }
  await logPayroll(c, "Removed a custom holiday")
  return { ok: true }
}

// ============================================================================
// Adjustments
// ============================================================================

export async function getPayrollAdjustments(
  start: string,
  end: string,
): Promise<Result<{ adjustments: AdminPayrollAdjustment[]; staff: Array<{ id: string; name: string }> }>> {
  const c = await ctx("view")
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!validDate(start) || !validDate(end) || end < start) return { ok: false, error: "Choose a valid period." }

  const [adjRes, staffRes, paidRes] = await Promise.all([
    c.supabase
      .from("payroll_adjustments")
      .select("id, staff_id, adjustment_date, kind, category, description, amount, taxable, staff ( name )")
      .eq("tenant_id", c.tenantId)
      .gte("adjustment_date", start)
      .lte("adjustment_date", end)
      .order("adjustment_date", { ascending: true })
      .order("created_at", { ascending: true }),
    c.supabase.from("staff").select("id, name").eq("tenant_id", c.tenantId).eq("active", true).order("name"),
    c.supabase
      .from("staff_payroll")
      .select("staff_id, period_start, period_end")
      .eq("tenant_id", c.tenantId)
      .eq("payment_status", "paid")
      .lte("period_start", end)
      .gte("period_end", start),
  ])
  if (adjRes.error) return { ok: false, error: adjRes.error.message }
  if (staffRes.error) return { ok: false, error: staffRes.error.message }
  if (paidRes.error) return { ok: false, error: paidRes.error.message }

  const paid = paidRes.data ?? []
  const isLocked = (staffId: string, date: string) =>
    paid.some((p: any) => p.staff_id === staffId && date >= p.period_start && date <= p.period_end)

  return {
    ok: true,
    adjustments: (adjRes.data ?? []).map((r: any) => ({
      id: r.id,
      staffId: r.staff_id,
      staffName: r.staff?.name ?? "Unknown staff",
      date: r.adjustment_date,
      kind: r.kind,
      category: r.category,
      description: r.description,
      amount: Number(r.amount),
      taxable: r.taxable === true,
      locked: isLocked(r.staff_id, r.adjustment_date),
    })),
    staff: (staffRes.data ?? []).map((s: any) => ({ id: s.id, name: s.name })),
  }
}

export async function addPayrollAdjustment(input: AdminPayrollAdjustmentInput): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }

  const kind: AdminAdjustmentKind = input.kind
  if (kind !== "earning" && kind !== "deduction") return { ok: false, error: "Choose whether this adds to or takes from pay." }
  const allowed = kind === "earning" ? EARNING_CATEGORIES : DEDUCTION_CATEGORIES
  if (!allowed.includes(input.category)) return { ok: false, error: "Choose a type." }
  if (!validDate(input.date)) return { ok: false, error: "Pick a valid date." }
  const description = input.description.trim()
  if (!description || description.length > 120) return { ok: false, error: "Add a short description (up to 120 characters)." }
  const amount = Math.round(Number(input.amount) * 100) / 100
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return { ok: false, error: "Enter an amount greater than 0." }

  const { data: member, error: staffError } = await c.supabase
    .from("staff")
    .select("id, name")
    .eq("id", input.staffId)
    .eq("tenant_id", c.tenantId)
    .maybeSingle()
  if (staffError) return { ok: false, error: staffError.message }
  if (!member) return { ok: false, error: "Choose a staff member." }

  const { error } = await c.supabase.from("payroll_adjustments").insert({
    tenant_id: c.tenantId,
    staff_id: member.id,
    adjustment_date: input.date,
    kind,
    category: input.category,
    description,
    amount,
    taxable: kind === "earning" ? input.taxable !== false : false,
    created_by: c.userId,
  })
  if (error) return { ok: false, error: error.message }
  await logPayroll(c, `Added a ${kind === "earning" ? "pay addition" : "pay deduction"} (${input.category.replace("_", " ")}) for ${member.name}`, member.id)
  revalidatePath("/admin")
  return { ok: true }
}

export async function deletePayrollAdjustment(id: string): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  const { data: row, error: readError } = await c.supabase
    .from("payroll_adjustments")
    .select("id, staff_id, kind")
    .eq("id", id)
    .eq("tenant_id", c.tenantId)
    .maybeSingle()
  if (readError) return { ok: false, error: readError.message }
  if (!row) return { ok: false, error: "That entry no longer exists." }

  const { error } = await c.supabase.from("payroll_adjustments").delete().eq("id", id).eq("tenant_id", c.tenantId)
  if (error) return { ok: false, error: error.message }
  await logPayroll(c, `Removed a ${row.kind === "earning" ? "pay addition" : "pay deduction"}`, row.staff_id as string)
  revalidatePath("/admin")
  return { ok: true }
}
