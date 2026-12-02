// app/admin/hours-actions.ts
"use server"

/**
 * Staff > Timesheets > "Scheduled vs actual": for each person and day in a date
 * range, the hours on the published rota against the hours actually worked
 * (after the unpaid-break rule), with late minutes and approved leave.
 *
 * Read-only. requireTenantPermission("staff.manage") runs before any query, the
 * Staff product must be on, and every query is filtered by tenant_id.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

import { addDaysKey, dateKeyInTz, safeTimezone, startOfDayUtc } from "./tz"

export type HoursDayStatus = "on_time" | "late" | "no_show" | "on_leave" | "unscheduled" | "scheduled"

export interface HoursRow {
  staffId: string
  staffName: string
  date: string
  scheduledHours: number
  /** Net of the unpaid break rule. */
  actualHours: number
  minutesLate: number
  status: HoursDayStatus
  /** Approved leave type covering this day, if any. */
  leaveType: string | null
}

export interface HoursSummary {
  staffId: string
  staffName: string
  scheduledHours: number
  actualHours: number
  lateDays: number
  noShows: number
  leaveDays: number
}

export interface HoursReport {
  rows: HoursRow[]
  summary: HoursSummary[]
  /** True when the range is capped (very large shops). */
  truncated: boolean
  hasRota: boolean
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 62
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

function shiftHours(start: string, end: string): number {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  let d = toMin(end) - toMin(start)
  if (d <= 0) d += 24 * 60 // overnight
  return d / 60
}

export async function getScheduledVsActual(start: string, end: string): Promise<Result<{ report: HoursReport }>> {
  const check = await requireTenantPermission("staff.manage")
  if (!check.ok) return { ok: false, error: check.error ?? "You don't have access to this." }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(supabase, tenantId, "staff"))) {
    return { ok: false, error: "Staff Management isn't switched on for this shop." }
  }
  if (!ISO_DATE.test(start) || !ISO_DATE.test(end) || end < start) return { ok: false, error: "Choose a valid date range." }
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1
  if (days > MAX_DAYS) return { ok: false, error: `Choose at most ${MAX_DAYS} days at a time.` }

  const { data: tsRow } = await supabase.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle()
  const tz = safeTimezone(tsRow?.timezone)

  const { data: br } = await supabase
    .from("timesheet_settings")
    .select("unpaid_break_minutes, break_after_hours")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  const breakHours = Math.max(0, Number(br?.unpaid_break_minutes ?? 0)) / 60
  const breakAfter = Number(br?.break_after_hours ?? 5)

  const { data: published, error: schedErr } = await supabase
    .from("shift_schedules")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .lte("period_start", end)
    .gte("period_end", start)
  if (schedErr) return { ok: false, error: schedErr.message }
  const scheduleIds = (published ?? []).map((s) => s.id as string)

  const [rotaRes, worked, staffRes, leaveRes] = await Promise.all([
    scheduleIds.length
      ? supabase
          .from("scheduled_shifts")
          .select("id, staff_id, shift_date, start_time, end_time")
          .eq("tenant_id", tenantId)
          .in("schedule_id", scheduleIds)
          .eq("status", "scheduled")
          .gte("shift_date", start)
          .lte("shift_date", end)
          .limit(5000)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("staff_shifts")
      .select("staff_id, login_time, hours_worked")
      .eq("tenant_id", tenantId)
      .eq("status", "completed")
      .gte("login_time", startOfDayUtc(start, tz).toISOString())
      .lt("login_time", startOfDayUtc(addDaysKey(end, 1), tz).toISOString())
      .limit(5000),
    supabase.from("staff").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name"),
    supabase
      .from("leave_requests")
      .select("staff_id, leave_type, start_date, end_date")
      .eq("tenant_id", tenantId)
      .eq("status", "approved")
      .lte("start_date", end)
      .gte("end_date", start),
  ])
  if (rotaRes.error) return { ok: false, error: rotaRes.error.message }
  if (worked.error) return { ok: false, error: worked.error.message }
  if (staffRes.error) return { ok: false, error: staffRes.error.message }
  if (leaveRes.error) return { ok: false, error: leaveRes.error.message }

  const rota = rotaRes.data ?? []
  const names = new Map((staffRes.data ?? []).map((s) => [s.id as string, s.name as string]))

  const attendance = new Map<string, { status: string; late: number }>()
  const rotaIds = rota.map((r) => r.id as string)
  for (let i = 0; i < rotaIds.length; i += 200) {
    const { data: att, error: attErr } = await supabase
      .from("shift_attendance_effective")
      .select("scheduled_shift_id, effective_status, minutes_late")
      .eq("tenant_id", tenantId)
      .in("scheduled_shift_id", rotaIds.slice(i, i + 200))
    if (attErr) return { ok: false, error: attErr.message }
    for (const a of att ?? []) {
      attendance.set(a.scheduled_shift_id as string, { status: String(a.effective_status ?? ""), late: Number(a.minutes_late ?? 0) })
    }
  }

  type Cell = { scheduled: number; actual: number; late: number; status: string | null }
  const cells = new Map<string, Cell>()
  const key = (staffId: string, date: string) => `${staffId}|${date}`
  const cell = (staffId: string, date: string): Cell => {
    const k = key(staffId, date)
    let c = cells.get(k)
    if (!c) cells.set(k, (c = { scheduled: 0, actual: 0, late: 0, status: null }))
    return c
  }

  for (const r of rota) {
    const c = cell(r.staff_id as string, r.shift_date as string)
    c.scheduled += shiftHours(String(r.start_time), String(r.end_time))
    const a = attendance.get(r.id as string)
    if (a) {
      c.late = Math.max(c.late, a.late)
      // no_show beats late beats on_time when a person has two shifts that day
      if (a.status === "no_show" || c.status == null || (a.status === "late" && c.status === "on_time")) c.status = a.status
    }
  }
  for (const w of worked.data ?? []) {
    const raw = Number(w.hours_worked) || 0
    const net = breakHours > 0 && raw > breakAfter ? Math.max(0, raw - breakHours) : raw
    cell(w.staff_id as string, dateKeyInTz(w.login_time as string, tz)).actual += net
  }

  const leaveFor = (staffId: string, date: string): string | null => {
    for (const l of leaveRes.data ?? []) {
      if (l.staff_id === staffId && (l.start_date as string) <= date && (l.end_date as string) >= date) return l.leave_type as string
    }
    return null
  }

  const rows: HoursRow[] = []
  for (const [k, c] of cells) {
    const [staffId, date] = k.split("|")
    const leaveType = leaveFor(staffId, date)
    let status: HoursDayStatus
    if (c.scheduled === 0) status = "unscheduled"
    else if (c.actual === 0 && leaveType) status = "on_leave"
    else if (c.status === "no_show" || (c.actual === 0 && c.status == null && date < dateKeyInTz(new Date(), tz))) status = "no_show"
    else if (c.status === "late") status = "late"
    else if (c.status === "on_time") status = "on_time"
    else status = "scheduled"
    rows.push({
      staffId,
      staffName: names.get(staffId) ?? "Former staff",
      date,
      scheduledHours: round2(c.scheduled),
      actualHours: round2(c.actual),
      minutesLate: c.late,
      status,
      leaveType,
    })
  }
  // Approved leave on a day with nothing scheduled or worked still deserves a row.
  for (const l of leaveRes.data ?? []) {
    for (let d = (l.start_date as string) < start ? start : (l.start_date as string); d <= end && d <= (l.end_date as string); d = addDaysKey(d, 1)) {
      if (!cells.has(key(l.staff_id as string, d)) && new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) {
        rows.push({
          staffId: l.staff_id as string,
          staffName: names.get(l.staff_id as string) ?? "Former staff",
          date: d,
          scheduledHours: 0,
          actualHours: 0,
          minutesLate: 0,
          status: "on_leave",
          leaveType: l.leave_type as string,
        })
      }
    }
  }
  rows.sort((a, b) => (a.date === b.date ? a.staffName.localeCompare(b.staffName) : a.date < b.date ? 1 : -1))

  const sum = new Map<string, HoursSummary>()
  for (const r of rows) {
    let s = sum.get(r.staffId)
    if (!s) sum.set(r.staffId, (s = { staffId: r.staffId, staffName: r.staffName, scheduledHours: 0, actualHours: 0, lateDays: 0, noShows: 0, leaveDays: 0 }))
    s.scheduledHours += r.scheduledHours
    s.actualHours += r.actualHours
    if (r.status === "late") s.lateDays += 1
    if (r.status === "no_show") s.noShows += 1
    if (r.status === "on_leave") s.leaveDays += 1
  }
  const summary = [...sum.values()]
    .map((s) => ({ ...s, scheduledHours: round2(s.scheduledHours), actualHours: round2(s.actualHours) }))
    .sort((a, b) => a.staffName.localeCompare(b.staffName))

  return {
    ok: true,
    report: {
      rows,
      summary,
      truncated: rota.length >= 5000 || (worked.data?.length ?? 0) >= 5000,
      hasRota: rota.length > 0,
    },
  }
}
