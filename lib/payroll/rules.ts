// lib/payroll/rules.ts
//
// Server-only loaders for a shop's pay rules (payroll_settings) and its public
// holidays. Callers must already have passed a payroll.* permission check and
// pass the tenantId from it; every query is scoped by that tenantId because
// this runs on the service-role client.

import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { NO_PAY_RULES, type PayRules } from "./overtime"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export const PAYROLL_SETTINGS_COLUMNS =
  "overtime_enabled, daily_overtime_after_hours, weekly_overtime_after_hours, overtime_multiplier, sunday_pay_enabled, sunday_multiplier, holiday_pay_enabled, holiday_multiplier"

const num = (v: unknown, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const numOrNull = (v: unknown) => (v == null ? null : num(v, NaN)) as number | null

/** A payroll_settings row (or null = no row) as PayRules. */
export function rulesFromRow(row: Record<string, unknown> | null | undefined): PayRules {
  if (!row) return NO_PAY_RULES
  const daily = numOrNull(row.daily_overtime_after_hours)
  const weekly = numOrNull(row.weekly_overtime_after_hours)
  return {
    overtimeEnabled: row.overtime_enabled === true,
    dailyOvertimeAfterHours: daily != null && Number.isFinite(daily) ? daily : null,
    weeklyOvertimeAfterHours: weekly != null && Number.isFinite(weekly) ? weekly : null,
    overtimeMultiplier: num(row.overtime_multiplier, NO_PAY_RULES.overtimeMultiplier),
    sundayPayEnabled: row.sunday_pay_enabled === true,
    sundayMultiplier: num(row.sunday_multiplier, NO_PAY_RULES.sundayMultiplier),
    holidayPayEnabled: row.holiday_pay_enabled === true,
    holidayMultiplier: num(row.holiday_multiplier, NO_PAY_RULES.holidayMultiplier),
  }
}

export async function loadPayRules(
  supabase: ServerClient,
  tenantId: string,
): Promise<{ ok: true; rules: PayRules } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("payroll_settings")
    .select(PAYROLL_SETTINGS_COLUMNS)
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  return { ok: true, rules: rulesFromRow(data) }
}

/** Dates (YYYY-MM-DD) that are public holidays for this shop between from and to inclusive:
 *  the platform-wide South African list plus any days the shop added itself. */
export async function loadHolidaySet(
  supabase: ServerClient,
  tenantId: string,
  from: string,
  to: string,
): Promise<{ ok: true; dates: Set<string> } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("public_holidays")
    .select("holiday_date")
    .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
    .gte("holiday_date", from)
    .lte("holiday_date", to)
  if (error) return { ok: false, error: error.message }
  return { ok: true, dates: new Set((data ?? []).map((r: { holiday_date: string }) => r.holiday_date)) }
}

/** 1.5 -> "1.5x", 2 -> "2x" */
export function multiplierLabel(m: number): string {
  return `${Number(m.toFixed(2))}x`
}
