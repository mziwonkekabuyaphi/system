// app/admin/timesheet-actions.ts
"use server"

/**
 * Server actions for the Staff > Timesheets tab: the "needs attention" list
 * (forgotten clock-outs, auto-closed and unusually long shifts), manager
 * corrections, and the forgotten-clock-out settings.
 *
 * Same two-layer posture as the rest of /admin: requireTenantPermission("staff.manage")
 * runs BEFORE any query, the Staff product must be on for the shop, and every
 * query on the service-role client is also filtered by tenant_id.
 *
 * Every change goes through the database function staff_shift_correct(), which
 * applies the change and writes the audit row in one transaction and enforces the
 * rules that must hold whatever calls it (reason required, no overlaps, nothing
 * over 24 hours, nothing in a pay period that is already paid).
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

import { addDaysKey, dateKeyInTz, safeTimezone, startOfDayUtc, zonedTimeToUtc } from "./tz"
import {
  DEFAULT_TIMESHEET_SETTINGS,
  type AdminShiftHistoryEntry,
  type AdminTimesheetData,
  type AdminTimesheetFlag,
  type AdminTimesheetInput,
  type AdminTimesheetSettings,
  type AdminTimesheetShift,
} from "./timesheet-types"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Ctx = { error?: undefined; supabase: ServerClient; tenantId: string; userId: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const LOCAL_DATETIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/
const ATTENTION_LIMIT = 200
const SHIFT_LIMIT = 500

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

/** Best-effort audit row in the activity log (the detailed old/new values live in staff_shift_corrections). */
async function logClock(c: Ctx, action: string, staffId?: string | null) {
  const { error } = await c.supabase.from("staff_activity_logs").insert([
    { tenant_id: c.tenantId, staff_id: staffId ?? null, actor_profile_id: c.userId, category: "clock", action },
  ])
  if (error) console.error(`Failed to log activity (clock): ${error.message}`)
}

async function loadSettings(supabase: ServerClient, tenantId: string): Promise<AdminTimesheetSettings> {
  const { data } = await supabase
    .from("timesheet_settings")
    .select("auto_close_enabled, max_shift_hours, auto_close_default_hours, unpaid_break_minutes, break_after_hours")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (!data) return DEFAULT_TIMESHEET_SETTINGS
  return {
    autoCloseEnabled: data.auto_close_enabled === true,
    maxShiftHours: Number(data.max_shift_hours),
    autoCloseDefaultHours: Number(data.auto_close_default_hours),
    unpaidBreakMinutes: Number(data.unpaid_break_minutes ?? 0),
    breakAfterHours: Number(data.break_after_hours ?? 5),
  }
}

export async function getTimesheetData(start: string, end: string, staffId?: string): Promise<Result<{ data: AdminTimesheetData }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }
  if (!ISO_DATE.test(start) || !ISO_DATE.test(end) || end < start) return { ok: false, error: "Choose a valid date range." }

  const { data: tsRow, error: tzError } = await c.supabase
    .from("tenant_settings")
    .select("timezone")
    .eq("tenant_id", c.tenantId)
    .maybeSingle()
  if (tzError) return { ok: false, error: tzError.message }
  const tz = safeTimezone(tsRow?.timezone)

  const settings = await loadSettings(c.supabase, c.tenantId)
  const cutoffIso = new Date(Date.now() - settings.maxShiftHours * 3_600_000).toISOString()
  const columns =
    "id, staff_id, login_time, logout_time, hours_worked, status, needs_review, reviewed_at, corrected_at, source, login_device_id, staff ( name )"

  // Needs attention, whatever the date range: still clocked in past the limit, closed by the system
  // and not yet confirmed, or finished but longer than the limit and not yet confirmed.
  const attentionQuery = c.supabase
    .from("staff_shifts")
    .select(columns)
    .eq("tenant_id", c.tenantId)
    .or(
      `needs_review.eq.true,and(status.eq.active,login_time.lt.${cutoffIso}),and(status.eq.completed,hours_worked.gt.${settings.maxShiftHours},reviewed_at.is.null)`,
    )
    .order("login_time", { ascending: true })
    .limit(ATTENTION_LIMIT)

  let listQuery = c.supabase
    .from("staff_shifts")
    .select(columns)
    .eq("tenant_id", c.tenantId)
    .gte("login_time", startOfDayUtc(start, tz).toISOString())
    .lt("login_time", startOfDayUtc(addDaysKey(end, 1), tz).toISOString())
    .order("login_time", { ascending: false })
    .limit(SHIFT_LIMIT + 1)
  if (staffId) listQuery = listQuery.eq("staff_id", staffId)

  const [attentionRes, listRes, staffRes, deviceRes] = await Promise.all([
    attentionQuery,
    listQuery,
    c.supabase.from("staff").select("id, name").eq("tenant_id", c.tenantId).eq("active", true).order("name"),
    c.supabase.from("clock_devices").select("id, name, revoked_at").eq("tenant_id", c.tenantId),
  ])
  if (deviceRes.error) return { ok: false, error: deviceRes.error.message }
  if (attentionRes.error) return { ok: false, error: attentionRes.error.message }
  if (listRes.error) return { ok: false, error: listRes.error.message }
  if (staffRes.error) return { ok: false, error: staffRes.error.message }

  const attentionRows = attentionRes.data ?? []
  const listRows = (listRes.data ?? []).slice(0, SHIFT_LIMIT)

  // Which shifts sit in a pay period that is already paid.
  const allRows = [...attentionRows, ...listRows]
  let paid: Array<{ staff_id: string; period_start: string; period_end: string }> = []
  if (allRows.length) {
    const earliest = allRows.reduce((m, r: any) => (r.login_time < m ? r.login_time : m), allRows[0].login_time as string)
    const { data: paidRows, error: paidError } = await c.supabase
      .from("staff_payroll")
      .select("staff_id, period_start, period_end")
      .eq("tenant_id", c.tenantId)
      .eq("payment_status", "paid")
      .gte("period_end", dateKeyInTz(earliest, tz))
    if (paidError) return { ok: false, error: paidError.message }
    paid = (paidRows ?? []) as typeof paid
  }

  const deviceNames = new Map((deviceRes.data ?? []).map((d: any) => [d.id as string, d.name as string]))
  const hasPairedTablets = (deviceRes.data ?? []).some((d: any) => d.revoked_at == null)

  const toShift = (r: any): AdminTimesheetShift => {
    const day = dateKeyInTz(r.login_time, tz)
    const hours = r.hours_worked == null ? null : Number(r.hours_worked)
    let flag: AdminTimesheetFlag | null = null
    if (r.status === "active" && r.login_time < cutoffIso) flag = "still_open"
    else if (r.needs_review === true && r.status === "completed") flag = "auto_closed"
    else if (r.status === "completed" && hours != null && hours > settings.maxShiftHours && !r.reviewed_at) flag = "long_shift"
    return {
      id: r.id,
      staffId: r.staff_id,
      staffName: r.staff?.name ?? "Unknown staff",
      loginTime: r.login_time,
      logoutTime: r.logout_time ?? null,
      hoursWorked: hours,
      status: r.status,
      flag,
      source: r.source === "manual" ? "manual" : "pin",
      corrected: r.corrected_at != null,
      locked: paid.some((p) => p.staff_id === r.staff_id && day >= p.period_start && day <= p.period_end),
      deviceName: r.login_device_id ? (deviceNames.get(r.login_device_id) ?? null) : null,
      offDevice: hasPairedTablets && r.source !== "manual" && !r.login_device_id,
    }
  }

  return {
    ok: true,
    data: {
      settings,
      attention: attentionRows.map(toShift),
      shifts: listRows.map(toShift),
      truncated: (listRes.data ?? []).length > SHIFT_LIMIT,
      staff: (staffRes.data ?? []).map((s: any) => ({ id: s.id, name: s.name })),
    },
  }
}

export async function correctTimesheetShift(input: AdminTimesheetInput): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }

  const actions = ["edit", "close", "add", "void", "approve"] as const
  if (!actions.includes(input.action)) return { ok: false, error: "Unknown action." }
  if (input.action !== "add" && !input.shiftId) return { ok: false, error: "Choose a shift." }
  if (input.action === "add" && !input.staffId) return { ok: false, error: "Choose a staff member." }

  const { data: tsRow, error: tzError } = await c.supabase
    .from("tenant_settings")
    .select("timezone")
    .eq("tenant_id", c.tenantId)
    .maybeSingle()
  if (tzError) return { ok: false, error: tzError.message }
  const tz = safeTimezone(tsRow?.timezone)

  // The form works in the shop's own time; the database stores instants.
  const toInstant = (local: string | undefined): string | null | "invalid" => {
    if (!local) return null
    const m = LOCAL_DATETIME.exec(local)
    if (!m) return "invalid"
    const dt = zonedTimeToUtc(m[1], m[2], tz)
    return Number.isNaN(dt.getTime()) ? "invalid" : dt.toISOString()
  }
  const login = toInstant(input.loginLocal)
  const logout = toInstant(input.logoutLocal)
  if (login === "invalid" || logout === "invalid") return { ok: false, error: "Enter valid times." }

  const { data: shiftId, error } = await c.supabase.rpc("staff_shift_correct", {
    p_tenant_id: c.tenantId,
    p_actor: c.userId,
    p_action: input.action,
    p_shift_id: input.shiftId ?? null,
    p_staff_id: input.staffId ?? null,
    p_login: login,
    p_logout: logout,
    p_reason: input.reason ?? null,
  })
  if (error) {
    // The function's own rule messages are written for the manager; anything else is a fault.
    if (error.code === "P0001") return { ok: false, error: error.message }
    console.error("[timesheet] staff_shift_correct failed", error)
    return { ok: false, error: "Couldn't save that change. Please try again." }
  }

  let staffId = input.staffId ?? null
  if (!staffId && shiftId) {
    const { data: row } = await c.supabase.from("staff_shifts").select("staff_id").eq("id", shiftId as string).maybeSingle()
    staffId = row?.staff_id ?? null
  }
  const label: Record<AdminTimesheetInput["action"], string> = {
    edit: "Edited the times on a shift",
    close: "Set the clock-out time on an open shift",
    add: "Added a missed shift",
    void: "Removed a shift",
    approve: "Confirmed a shift's times",
  }
  await logClock(c, label[input.action], staffId)
  revalidatePath("/admin")
  return { ok: true }
}

export async function getShiftHistory(shiftId: string): Promise<Result<{ entries: AdminShiftHistoryEntry[] }>> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }

  const { data, error } = await c.supabase
    .from("staff_shift_corrections")
    .select("id, action, actor_profile_id, created_at, old_login, old_logout, old_hours, new_login, new_logout, new_hours, reason")
    .eq("tenant_id", c.tenantId)
    .eq("shift_id", shiftId)
    .order("created_at", { ascending: false })
    .limit(30)
  if (error) return { ok: false, error: error.message }

  const actorIds = [...new Set((data ?? []).map((r: any) => r.actor_profile_id).filter(Boolean))] as string[]
  const names = new Map<string, string>()
  if (actorIds.length) {
    const { data: profiles } = await c.supabase.from("profiles").select("id, full_name").in("id", actorIds)
    for (const p of profiles ?? []) names.set(p.id as string, (p.full_name as string | null) ?? "A manager")
  }

  return {
    ok: true,
    entries: (data ?? []).map((r: any) => ({
      id: r.id,
      action: r.action,
      actorName: r.actor_profile_id ? (names.get(r.actor_profile_id) ?? "A manager") : null,
      createdAt: r.created_at,
      oldLogin: r.old_login,
      oldLogout: r.old_logout,
      oldHours: r.old_hours == null ? null : Number(r.old_hours),
      newLogin: r.new_login,
      newLogout: r.new_logout,
      newHours: r.new_hours == null ? null : Number(r.new_hours),
      reason: r.reason,
    })),
  }
}

export async function saveTimesheetSettings(input: AdminTimesheetSettings): Promise<Result> {
  const c = await ctx()
  if (c.error !== undefined) return { ok: false, error: c.error }

  if (!Number.isFinite(input.maxShiftHours) || input.maxShiftHours < 1 || input.maxShiftHours > 24) {
    return { ok: false, error: "The shift limit must be between 1 and 24 hours." }
  }
  if (!Number.isFinite(input.autoCloseDefaultHours) || input.autoCloseDefaultHours < 0 || input.autoCloseDefaultHours > 24) {
    return { ok: false, error: "Hours credited must be between 0 and 24." }
  }

  if (!Number.isInteger(input.unpaidBreakMinutes) || input.unpaidBreakMinutes < 0 || input.unpaidBreakMinutes > 180) {
    return { ok: false, error: "The unpaid break must be a whole number of minutes, 0 to 180." }
  }
  if (!Number.isFinite(input.breakAfterHours) || input.breakAfterHours <= 0 || input.breakAfterHours > 24) {
    return { ok: false, error: "Deduct the break after a number of hours between 0 and 24." }
  }

  const r2 = (n: number) => Math.round(n * 100) / 100
  const { error } = await c.supabase.from("timesheet_settings").upsert({
    tenant_id: c.tenantId,
    auto_close_enabled: input.autoCloseEnabled,
    max_shift_hours: r2(input.maxShiftHours),
    auto_close_default_hours: r2(input.autoCloseDefaultHours),
    unpaid_break_minutes: input.unpaidBreakMinutes,
    break_after_hours: r2(input.breakAfterHours),
    updated_by: c.userId,
  })
  if (error) return { ok: false, error: error.message }
  await logClock(c, "Updated timesheet settings")
  revalidatePath("/admin")
  return { ok: true }
}
