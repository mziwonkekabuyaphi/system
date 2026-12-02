// lib/leave/policy.ts
//
// Pure helpers for leave. No server imports, so client components can use the
// labels and defaults too.
//
// Defaults are the BCEA minimums, counted in working days:
//   annual leave  21 consecutive days a year ~ 15 working days (5-day week)
//   sick leave    30 days per 3-year cycle (5-day week)
//   family leave  3 days a year (employees with 4+ months' service, 4+ days a week)
// A shop on a 6-day week may be owed more; it can change the figures in Leave settings.
// The database function leave_balances() applies the same defaults when a shop
// has no leave_policies row.

export type LeaveType = "annual" | "sick" | "family" | "unpaid"
export type PolicyLeaveType = Exclude<LeaveType, "unpaid">

export const LEAVE_LABEL: Record<LeaveType, string> = {
  annual: "Annual leave",
  sick: "Sick leave",
  family: "Family responsibility",
  unpaid: "Unpaid leave",
}

export const DEFAULT_LEAVE_POLICIES: Record<PolicyLeaveType, { daysPerCycle: number; cycleYears: number }> = {
  annual: { daysPerCycle: 15, cycleYears: 1 },
  sick: { daysPerCycle: 30, cycleYears: 3 },
  family: { daysPerCycle: 3, cycleYears: 1 },
}

/** Working days between two YYYY-MM-DD dates inclusive: every day except Sundays and the given public holidays. */
export function suggestLeaveDays(start: string, end: string, holidays: Set<string>): number {
  const s = Date.parse(`${start}T00:00:00Z`)
  const e = Date.parse(`${end}T00:00:00Z`)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 0
  let n = 0
  for (let t = s; t <= e; t += 86_400_000) {
    const d = new Date(t)
    if (d.getUTCDay() === 0) continue
    if (holidays.has(d.toISOString().slice(0, 10))) continue
    n += 1
  }
  return n
}
