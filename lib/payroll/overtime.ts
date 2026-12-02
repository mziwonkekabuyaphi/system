// lib/payroll/overtime.ts
//
// Pure, dependency-free: splits one person's worked hours into ordinary,
// overtime, Sunday and public-holiday hours. Used by calculatePayroll().
//
// Rules (all switched off by default, see payroll_settings):
//  - A shift belongs to the shop-calendar day its clock-in falls on (the same
//    rule payroll already uses to decide which pay period it is in).
//  - Public-holiday days (when holiday pay is on) and Sundays (when Sunday pay
//    is on) are paid at their own multiplier for ALL hours that day. Those hours
//    are not also counted towards overtime, so nothing is paid a premium twice.
//    A public holiday that falls on a Sunday is treated as a public holiday.
//  - On every other day, hours beyond the daily threshold are overtime, then
//    hours beyond the weekly threshold (Monday to Sunday) are overtime. An hour
//    is overtime once, even if both rules would catch it.
//  - Weeks that straddle a pay-period boundary: shifts before the period start
//    still count towards that week's total, but only days inside the period are
//    returned, so the earlier part of the week is paid (once) in its own period.

export interface PayRules {
  overtimeEnabled: boolean
  /** Ordinary-day hours beyond this per day are overtime. null = no daily rule. */
  dailyOvertimeAfterHours: number | null
  /** Ordinary-day hours beyond this per Monday-Sunday week are overtime. null = no weekly rule. */
  weeklyOvertimeAfterHours: number | null
  overtimeMultiplier: number
  sundayPayEnabled: boolean
  sundayMultiplier: number
  holidayPayEnabled: boolean
  holidayMultiplier: number
}

/** Everything off: plain hourly pay. Used when a shop has no payroll_settings row. */
export const NO_PAY_RULES: PayRules = {
  overtimeEnabled: false,
  dailyOvertimeAfterHours: null,
  weeklyOvertimeAfterHours: null,
  overtimeMultiplier: 1.5,
  sundayPayEnabled: false,
  sundayMultiplier: 1.5,
  holidayPayEnabled: false,
  holidayMultiplier: 2,
}

export interface WorkedShift {
  /** YYYY-MM-DD on the shop's calendar, of the clock-in. */
  dateKey: string
  hours: number
}

export interface HourSplit {
  ordinary: number
  overtime: number
  sunday: number
  holiday: number
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

function utcDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Monday of the week containing `key`. */
function weekStart(key: string): string {
  const dt = utcDay(key)
  const back = (dt.getUTCDay() + 6) % 7
  dt.setUTCDate(dt.getUTCDate() - back)
  return dt.toISOString().slice(0, 10)
}

export function splitHours(
  shifts: WorkedShift[],
  periodStart: string,
  periodEnd: string,
  rules: PayRules,
  holidays: ReadonlySet<string>,
): HourSplit {
  const byDay = new Map<string, number>()
  for (const s of shifts) {
    if (!(s.hours > 0)) continue
    byDay.set(s.dateKey, (byDay.get(s.dateKey) ?? 0) + s.hours)
  }

  const out = { ordinary: 0, overtime: 0, sunday: 0, holiday: 0 }
  const weekOrdinary = new Map<string, number>()
  const daily = rules.overtimeEnabled ? rules.dailyOvertimeAfterHours : null
  const weekly = rules.overtimeEnabled ? rules.weeklyOvertimeAfterHours : null

  for (const key of [...byDay.keys()].sort()) {
    const hours = byDay.get(key)!
    const inPeriod = key >= periodStart && key <= periodEnd

    if (rules.holidayPayEnabled && holidays.has(key)) {
      if (inPeriod) out.holiday += hours
      continue
    }
    if (rules.sundayPayEnabled && utcDay(key).getUTCDay() === 0) {
      if (inPeriod) out.sunday += hours
      continue
    }

    let overtime = daily != null ? Math.max(0, hours - daily) : 0
    let regular = hours - overtime
    if (weekly != null) {
      const week = weekStart(key)
      const soFar = weekOrdinary.get(week) ?? 0
      const room = Math.max(0, weekly - soFar)
      const over = Math.max(0, regular - room)
      overtime += over
      regular -= over
      weekOrdinary.set(week, soFar + regular)
    }
    if (inPeriod) {
      out.overtime += overtime
      out.ordinary += regular
    }
  }

  const total = out.ordinary + out.overtime + out.sunday + out.holiday
  const overtime = round2(out.overtime)
  const sunday = round2(out.sunday)
  const holiday = round2(out.holiday)
  // Ordinary is the remainder so the four buckets always add back to the total.
  return { ordinary: round2(total - overtime - sunday - holiday), overtime, sunday, holiday }
}
