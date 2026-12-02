// app/admin/payroll-controls-actions.ts
"use server"

/**
 * Payroll approval lock, bank payment file and the monthly EMP201 summary.
 *
 * Same posture as the rest of payroll: requireTenantPermission() (payroll.view to
 * read, payroll.manage to change or export) runs BEFORE any query, the Payroll
 * product must be on, and every query is also filtered by tenant_id.
 *
 * Approving and reopening go through payroll_approve() / payroll_reopen(), which
 * apply the rule and write the audit row in one transaction; a database trigger
 * stops an approved payroll being edited, deleted or (when required) paid unapproved.
 *
 * The bank file contains full account numbers, so it needs payroll.manage, is
 * only ever returned to the signed-in manager (never stored), and the download is
 * logged WITHOUT any numbers.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

import { DEFAULT_PAYROLL_CONTROLS, type AdminBankFile, type AdminEmp201, type AdminPayrollControls } from "./payroll-types"
import { safeTimezone, startOfDayUtc } from "./tz"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { error?: undefined; supabase: ServerClient; tenantId: string; userId: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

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

async function logPayroll(c: Ctx, action: string) {
  const { error } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: null, actor_profile_id: c.userId, category: "payroll", action },
  ])
  if (error) console.error(`Failed to log activity (payroll): ${error.message}`)
}

const friendly = (e: { code?: string; message: string }) =>
  e.code === "P0001" ? e.message : "Couldn't do that. Please try again."

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------
export async function getPayrollControls(): Promise<Result<{ controls: AdminPayrollControls }>> {
  const c = await ctx("view")
  if (c.error !== undefined) return { ok: false, error: c.error }
  const { data, error } = await c.supabase
    .from("payroll_controls")
    .select("require_approval, require_second_approver, sdl_applicable")
    .eq("tenant_id", c.tenantId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: true, controls: DEFAULT_PAYROLL_CONTROLS }
  return {
    ok: true,
    controls: {
      requireApproval: data.require_approval === true,
      requireSecondApprover: data.require_second_approver === true,
      sdlApplicable: data.sdl_applicable === true,
    },
  }
}

export async function savePayrollControls(input: AdminPayrollControls): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (input.requireSecondApprover && !input.requireApproval) {
    return { ok: false, error: "A second approver only makes sense when approval is required." }
  }
  const { error } = await c.supabase.from("payroll_controls").upsert({
    tenant_id: c.tenantId,
    require_approval: input.requireApproval === true,
    require_second_approver: input.requireSecondApprover === true,
    sdl_applicable: input.sdlApplicable === true,
    updated_by: c.userId,
  })
  if (error) return { ok: false, error: "Couldn't save the payroll controls." }
  await logPayroll(c, "Updated payroll approval and employer-cost settings")
  revalidatePath("/admin")
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Approve / reopen
// ---------------------------------------------------------------------------
export async function approvePayrollPeriod(periodStart: string, periodEnd: string): Promise<Result<{ count: number }>> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd)) return { ok: false, error: "Choose a valid period." }
  const { data, error } = await c.supabase.rpc("payroll_approve", {
    p_tenant_id: c.tenantId,
    p_start: periodStart,
    p_end: periodEnd,
    p_actor: c.userId,
  })
  if (error) return { ok: false, error: friendly(error) }
  await logPayroll(c, `Approved payroll for ${periodStart} to ${periodEnd}`)
  revalidatePath("/admin")
  return { ok: true, count: Number(data) }
}

export async function reopenPayrollPeriod(periodStart: string, periodEnd: string, reason: string): Promise<Result> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd)) return { ok: false, error: "Choose a valid period." }
  const { error } = await c.supabase.rpc("payroll_reopen", {
    p_tenant_id: c.tenantId,
    p_start: periodStart,
    p_end: periodEnd,
    p_actor: c.userId,
    p_reason: reason,
  })
  if (error) return { ok: false, error: friendly(error) }
  await logPayroll(c, `Reopened approved payroll for ${periodStart} to ${periodEnd}`)
  revalidatePath("/admin")
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Bank payment file
// ---------------------------------------------------------------------------

/** One CSV cell: quoted, quotes doubled, and a leading = + - @ neutralised so a spreadsheet can't run it as a formula. */
function cell(value: string): string {
  let v = value.replace(/[\r\n]+/g, " ").trim()
  if (/^[=+\-@\t]/.test(v)) v = `'${v}`
  return `"${v.replace(/"/g, '""')}"`
}

export async function getBankPaymentFile(periodStart: string, periodEnd: string): Promise<Result<{ file: AdminBankFile }>> {
  const c = await ctx("manage")
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd)) return { ok: false, error: "Choose a valid period." }

  const { data: controls } = await c.supabase.from("payroll_controls").select("require_approval").eq("tenant_id", c.tenantId).maybeSingle()
  let q = c.supabase
    .from("staff_payroll")
    .select("staff_id, final_pay, approved_at, staff ( name )")
    .eq("tenant_id", c.tenantId)
    .eq("period_start", periodStart)
    .eq("period_end", periodEnd)
    .eq("payment_status", "pending")
  if (controls?.require_approval === true) q = q.not("approved_at", "is", null)
  const { data: rows, error } = await q
  if (error) return { ok: false, error: "Couldn't load the payslips." }
  if (!rows?.length) {
    return {
      ok: false,
      error:
        controls?.require_approval === true
          ? "There are no approved, unpaid payslips for this period. Approve the payroll first."
          : "There are no unpaid payslips for this period.",
    }
  }

  const ids = rows.map((r) => r.staff_id as string)
  const { data: details, error: detailsError } = await c.supabase
    .from("staff_payroll_details")
    .select("staff_id, bank_name, bank_account_number, bank_branch_code, bank_account_type")
    .eq("tenant_id", c.tenantId)
    .in("staff_id", ids)
  if (detailsError) return { ok: false, error: "Couldn't load the bank details." }
  const byStaff = new Map((details ?? []).map((d) => [d.staff_id as string, d]))

  const lines = ["Beneficiary name,Bank,Branch code,Account number,Account type,Amount (ZAR),Reference"]
  const skipped: AdminBankFile["skipped"] = []
  let total = 0
  let count = 0
  const ref = `Salary ${periodStart} to ${periodEnd}`
  for (const r of rows as any[]) {
    const name = String(r.staff?.name ?? "Staff member")
    const amount = r2(Number(r.final_pay))
    const d = byStaff.get(r.staff_id as string)
    if (!(amount > 0)) {
      skipped.push({ name, reason: "nothing to pay" })
      continue
    }
    if (!d || !d.bank_account_number || !d.bank_name) {
      skipped.push({ name, reason: "no bank details" })
      continue
    }
    lines.push(
      [
        cell(name),
        cell(String(d.bank_name)),
        cell(String(d.bank_branch_code ?? "")),
        cell(String(d.bank_account_number).replace(/\s+/g, "")),
        cell(String(d.bank_account_type ?? "")),
        amount.toFixed(2),
        cell(ref),
      ].join(","),
    )
    total += amount
    count += 1
  }
  if (count === 0) return { ok: false, error: "None of the payslips can go in a bank file: bank details are missing. Add them on each staff record." }

  await logPayroll(c, `Downloaded a bank payment file for ${periodStart} to ${periodEnd} (${count} payments)`)
  return {
    ok: true,
    file: {
      csv: lines.join("\r\n") + "\r\n",
      filename: `Bank_payments_${periodStart}_to_${periodEnd}.csv`,
      count,
      total: r2(total),
      skipped,
    },
  }
}

// ---------------------------------------------------------------------------
// EMP201 summary
// ---------------------------------------------------------------------------
export async function getEmp201(month: string): Promise<Result<{ summary: AdminEmp201 }>> {
  const c = await ctx("view")
  if (c.error !== undefined) return { ok: false, error: c.error }
  const m = MONTH.exec(month)
  if (!m) return { ok: false, error: "Choose a month." }
  const year = Number(m[1])
  const mon = Number(m[2])

  const [tsRes, ctrlRes, empRes] = await Promise.all([
    c.supabase.from("tenant_settings").select("timezone").eq("tenant_id", c.tenantId).maybeSingle(),
    c.supabase.from("payroll_controls").select("sdl_applicable").eq("tenant_id", c.tenantId).maybeSingle(),
    c.supabase.from("tenant_employer_details").select("paye_reference, uif_reference, sdl_reference").eq("tenant_id", c.tenantId).maybeSingle(),
  ])
  const tz = safeTimezone(tsRes.data?.timezone)
  const nextKey = mon === 12 ? `${year + 1}-01-01` : `${year}-${String(mon + 1).padStart(2, "0")}-01`
  const from = startOfDayUtc(`${m[1]}-${m[2]}-01`, tz).toISOString()
  const to = startOfDayUtc(nextKey, tz).toISOString()

  // Remuneration counts in the month it is PAID (the date the payslip was marked paid).
  const { data: rows, error } = await c.supabase
    .from("staff_payroll")
    .select("gross_pay, paye, uif")
    .eq("tenant_id", c.tenantId)
    .eq("payment_status", "paid")
    .gte("paid_at", from)
    .lt("paid_at", to)
    .limit(5000)
  if (error) return { ok: false, error: "Couldn't load payroll for that month." }

  const sdlApplicable = ctrlRes.data?.sdl_applicable === true
  let gross = 0
  let paye = 0
  let uif = 0
  for (const r of rows ?? []) {
    gross += Number(r.gross_pay)
    paye += Number(r.paye)
    uif += Number(r.uif)
  }
  gross = r2(gross)
  paye = r2(paye)
  uif = r2(uif)
  // Employer UIF is the same 1% as the employee's (both capped at the same ceiling), so it equals the employee amount.
  const sdl = sdlApplicable ? r2(gross * 0.01) : 0

  return {
    ok: true,
    summary: {
      month,
      payslips: rows?.length ?? 0,
      grossRemuneration: gross,
      paye,
      uifEmployee: uif,
      uifEmployer: uif,
      sdl,
      sdlApplicable,
      totalDue: r2(paye + uif * 2 + sdl),
      dueDate: `${nextKey.slice(0, 8)}07`,
      payeReference: empRes.data?.paye_reference ?? null,
      uifReference: empRes.data?.uif_reference ?? null,
      sdlReference: empRes.data?.sdl_reference ?? null,
    },
  }
}
