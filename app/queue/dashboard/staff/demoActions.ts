// Stand-ins for the Workforce server actions. Nothing is saved or sent: it all stays in this browser tab.
import { useSyncExternalStore } from "react"
import { addDaysKey, dateKeyInTz } from "../../../admin/tz"
import type { AdminStaff, AdminStaffInput, AdminStaffShift } from "../../../admin/types"
import type { AdminStaffPayProfile } from "../../../admin/payroll-types"
import type { AdminLeaveData, LeaveInput, LeaveRequestRow } from "../../../admin/leave-types"
import { DEFAULT_TIMESHEET_SETTINGS, type AdminShiftHistoryEntry, type AdminTimesheetInput, type AdminTimesheetSettings, type AdminTimesheetShift } from "../../../admin/timesheet-types"
import type { AdminClockDevices } from "../../../admin/clock-device-actions"
import type { HoursDayStatus, HoursReport, HoursRow } from "../../../admin/hours-actions"
import type { StaffPhone } from "../../../admin/staff/staff-device-actions"
import type { StaffScreen } from "@/lib/staff-screen-list"
import { DEFAULT_LEAVE_POLICIES, type PolicyLeaveType } from "@/lib/leave/policy"

export type { AdminClockDevices, HoursDayStatus, HoursReport, StaffPhone }

const TZ = "Africa/Johannesburg"
const STAFF_LIMIT = 5 // Growth plan
const today = () => dateKeyInTz(new Date(), TZ)
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+02:00`).toISOString()
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const ok = { ok: true as const, error: "" }
const bad = (error: string) => ({ ok: false as const, error })
let nextId = 100
const newId = (kind: string) => `${kind}-${nextId++}`

// Another demo (the shisha lounge) can give the same people its own job titles.
let titles: string[] | undefined
export function setDemoStaffTitles(next?: string[]) {
  titles = next
  resetDemoStaff()
}

function person(n: number, name: string, jobTitle: string, extra: Partial<AdminStaff> = {}): AdminStaff {
  return {
    id: `staff-${n}`, name, jobTitle: titles?.[n] ?? jobTitle, active: true, phone: `+27 00 000 004${n}`, email: null, clockInPin: "set",
    hasLogin: false, whatsappOptIn: false, whatsappVerified: false, whatsappVerificationPending: false,
    employeeNumber: `00${n + 1}`, startDate: "2025-03-01", ...extra,
  } as AdminStaff
}

const hoursOf = (from: string, to: string) => Math.round(((Date.parse(to) - Date.parse(from)) / 3_600_000) * 100) / 100

function shift(staff: AdminStaff, login: string, logout: string | null): AdminTimesheetShift {
  return {
    id: newId("shift"), staffId: staff.id, staffName: staff.name, loginTime: login, logoutTime: logout,
    hoursWorked: logout ? hoursOf(login, logout) : null, status: logout ? "completed" : "active",
    flag: null, source: "pin", corrected: false, locked: false, deviceName: "Front desk tablet", offDevice: false,
  }
}

interface State {
  staff: AdminStaff[]
  shifts: AdminTimesheetShift[]
  settings: AdminTimesheetSettings
  history: Record<string, AdminShiftHistoryEntry[]>
  leave: (LeaveRequestRow & { staffId: string })[]
  adjusted: Record<string, number>
  policies: AdminLeaveData["policies"]
  clock: AdminClockDevices
  phones: Record<string, { paired: boolean; lastSeenAt: string | null; screens: string[]; all: boolean }>
}

function seed(): State {
  nextId = 100
  const staff = [
    person(0, "Sipho", "Barber"),
    person(1, "Thandi", "Stylist", { whatsappOptIn: true, whatsappVerified: true }),
    person(2, "Lwazi", "Barber"),
  ]
  const day = today()
  // Two weeks of finished shifts (each person has one day off a week), plus two people in today.
  const shifts = Array.from({ length: 14 }, (_, i) => addDaysKey(day, -(i + 1))).flatMap((d, i) =>
    staff.filter((_, s) => (i + s * 2) % 7 !== 0).map((m, s) => shift(m, at(d, s === 1 ? "09:10" : "09:00"), at(d, "17:30"))),
  )
  shifts.unshift(shift(staff[0], ago(190), null), shift(staff[1], ago(145), null))
  // One shift the system had to close, so "needs attention" has something to approve.
  const forgot = shifts.find((s) => s.logoutTime)!
  forgot.flag = "auto_closed"

  const leave = (n: number, type: PolicyLeaveType, from: number, days: number, status: LeaveRequestRow["status"], reason: string): State["leave"][number] => ({
    id: newId("leave"), staffId: staff[n].id, staffName: staff[n].name, type, days, status, reason, source: "staff",
    startDate: addDaysKey(day, from), endDate: addDaysKey(day, from + days - 1), reviewNote: null, createdAt: ago(1440),
  })
  return {
    staff,
    shifts,
    settings: { ...DEFAULT_TIMESHEET_SETTINGS },
    history: {},
    leave: [leave(2, "annual", 9, 3, "pending", "Family visit"), leave(1, "annual", 20, 5, "approved", "Holiday"), leave(0, "sick", -12, 1, "approved", "Flu")],
    adjusted: {},
    policies: structuredClone(DEFAULT_LEAVE_POLICIES) as AdminLeaveData["policies"],
    clock: { devices: [{ id: "dev-1", name: "Front desk tablet", createdAt: ago(60 * 24 * 90), lastSeenAt: ago(25) }], requireRegisteredDevice: false },
    phones: { "staff-0": { paired: true, lastSeenAt: ago(40), screens: ["queue", "appointments"], all: false } },
  }
}

let state = seed()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const set = (change: Partial<State>) => {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
  return ok
}
export const resetDemoStaff = () => void set(seed())
export const useDemoStaff = () => useSyncExternalStore(subscribe, () => state.staff, () => state.staff)
const openShifts = () => state.shifts.filter((s) => s.status === "active")
export const useDemoActiveShifts = (): AdminStaffShift[] => {
  const shifts = useSyncExternalStore(subscribe, () => state.shifts, () => state.shifts)
  return shifts.filter((s) => s.status === "active")
}
export const getDemoStaffCounts = () => ({ active: state.staff.filter((s) => s.active).length, clockedIn: openShifts().length })

// ---- staff accounts ----------------------------------------------------------
const patch = (id: string, change: Partial<AdminStaff>) => set({ staff: state.staff.map((s) => (s.id === id ? { ...s, ...change } : s)) })
const fields = (input: AdminStaffInput) => ({
  name: input.name.trim(), jobTitle: input.jobTitle?.trim() || null, phone: input.phone?.trim() || null,
  email: input.email?.trim() || null, employeeNumber: input.employeeNumber?.trim() || null, startDate: input.startDate || null,
  ...(input.whatsappOptIn === undefined ? {} : { whatsappOptIn: input.whatsappOptIn }),
})
export const getStaffPayProfiles = async () => ({ ...ok, profiles: {} as Record<string, AdminStaffPayProfile> })
export async function addStaff(input: AdminStaffInput) {
  if (!input.name.trim()) return bad("Enter a name.")
  if (state.staff.length >= STAFF_LIMIT) return bad(`Your plan includes ${STAFF_LIMIT} staff.`)
  return set({ staff: [...state.staff, { ...person(state.staff.length, "", ""), ...fields(input), id: newId("staff"), clockInPin: null, hasLogin: !!input.loginPassword }] as AdminStaff[] })
}
export async function updateStaff(id: string, input: AdminStaffInput) {
  if (!input.name.trim()) return bad("Enter a name.")
  const old = state.staff.find((s) => s.id === id)
  const phoneChanged = old && (input.phone?.trim() || null) !== old.phone
  return patch(id, { ...fields(input), ...(input.loginPassword ? { hasLogin: true } : {}), ...(phoneChanged ? { whatsappVerified: false, whatsappVerificationPending: false } : {}) })
}
export const toggleStaffActive = async (id: string, active: boolean) => patch(id, { active })
export const deleteStaff = async (id: string) =>
  set({ staff: state.staff.filter((s) => s.id !== id), shifts: state.shifts.filter((s) => s.staffId !== id), leave: state.leave.filter((l) => l.staffId !== id) })
export async function resetStaffClockInPin(id: string) {
  patch(id, { clockInPin: "set" })
  return { ...ok, pin: String(Math.floor(100000 + Math.random() * 900000)) }
}
export async function requestStaffWhatsAppVerification(id: string) {
  patch(id, { whatsappVerificationPending: true })
  return { ...ok, message: "Demo: no message is sent. In your shop they reply YES to confirm." }
}
export async function forceClockOutShift(id: string) {
  const now = new Date().toISOString()
  return set({ shifts: state.shifts.map((s) => (s.id === id ? { ...s, logoutTime: now, status: "completed", hoursWorked: hoursOf(s.loginTime, now) } : s)) })
}

// ---- timesheets --------------------------------------------------------------
const within = (s: AdminTimesheetShift, start: string, end: string) => {
  const day = dateKeyInTz(s.loginTime, TZ)
  return day >= start && day <= end
}
export async function getTimesheetData(start: string, end: string, staffId?: string) {
  const mine = state.shifts.filter((s) => !staffId || s.staffId === staffId)
  return {
    ...ok,
    data: {
      settings: state.settings,
      attention: mine.filter((s) => s.flag),
      shifts: mine.filter((s) => within(s, start, end)).sort((a, b) => b.loginTime.localeCompare(a.loginTime)),
      truncated: false,
      staff: state.staff.map((s) => ({ id: s.id, name: s.name })),
    },
  }
}
export async function correctTimesheetShift(input: AdminTimesheetInput) {
  const old = state.shifts.find((s) => s.id === input.shiftId)
  const local = (v?: string) => (v ? new Date(`${v.slice(0, 16)}:00+02:00`).toISOString() : null)
  const login = local(input.loginLocal) ?? old?.loginTime ?? null
  const logout = local(input.logoutLocal) ?? old?.logoutTime ?? null
  if ((input.action === "edit" || input.action === "add" || input.action === "close") && login && logout && logout <= login) return bad("Clock-out must be after clock-in.")

  let next: AdminTimesheetShift
  if (input.action === "add") {
    const who = state.staff.find((s) => s.id === input.staffId)
    if (!who || !login || !logout) return bad("Choose a person, a clock-in and a clock-out.")
    next = { ...shift(who, login, logout), source: "manual", deviceName: null }
  } else {
    if (!old) return bad("That shift wasn't found.")
    if (input.action === "approve") next = { ...old, flag: null }
    else if (input.action === "void") next = { ...old, status: "voided", flag: null }
    else next = { ...old, loginTime: login!, logoutTime: logout, hoursWorked: logout ? hoursOf(login!, logout) : null, status: logout ? "completed" : "active", flag: null, corrected: true }
  }
  const entry: AdminShiftHistoryEntry = {
    id: newId("log"), action: input.action, actorName: "You", createdAt: new Date().toISOString(), reason: input.reason ?? null,
    oldLogin: old?.loginTime ?? null, oldLogout: old?.logoutTime ?? null, oldHours: old?.hoursWorked ?? null,
    newLogin: next.loginTime, newLogout: next.logoutTime, newHours: next.hoursWorked,
  }
  return set({
    shifts: old ? state.shifts.map((s) => (s.id === old.id ? next : s)) : [next, ...state.shifts],
    history: { ...state.history, [next.id]: [entry, ...(state.history[next.id] ?? [])] },
  })
}
export const getShiftHistory = async (id: string) => ({ ...ok, entries: state.history[id] ?? [] })
export const saveTimesheetSettings = async (settings: AdminTimesheetSettings) => set({ settings })

export async function getScheduledVsActual(start: string, end: string) {
  const rows: HoursRow[] = state.shifts
    .filter((s) => s.status === "completed" && within(s, start, end))
    .map((s) => ({
      staffId: s.staffId, staffName: s.staffName, date: dateKeyInTz(s.loginTime, TZ), scheduledHours: 0,
      actualHours: s.hoursWorked ?? 0, minutesLate: 0, status: "unscheduled", leaveType: null,
    }))
  const report: HoursReport = {
    rows,
    summary: state.staff.map((m) => ({
      staffId: m.id, staffName: m.name, scheduledHours: 0, lateDays: 0, noShows: 0, leaveDays: 0,
      actualHours: rows.filter((r) => r.staffId === m.id).reduce((n, r) => n + r.actualHours, 0),
    })),
    truncated: false,
    hasRota: false, // the rota comes with the Shifts add-on
  }
  return { ...ok, report }
}

// ---- clock-in devices ---------------------------------------------------------
export const getClockDevices = async () => ({ ...ok, data: state.clock })
export async function createPairingCode(name: string) {
  if (!name.trim()) return bad("Give the device a name.")
  set({ clock: { ...state.clock, devices: [...state.clock.devices, { id: newId("dev"), name: name.trim(), createdAt: ago(0), lastSeenAt: null }] } })
  return { ...ok, code: "DEMO-0000", expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }
}
export const revokeClockDevice = async (id: string) => set({ clock: { ...state.clock, devices: state.clock.devices.filter((d) => d.id !== id) } })
export const setRequireRegisteredDevice = async (enabled: boolean) => set({ clock: { ...state.clock, requireRegisteredDevice: enabled } })

// ---- leave --------------------------------------------------------------------
export async function getLeaveDaySuggestion(start: string, end: string) {
  let days = 0
  for (let d = start; d <= end && days < 366; d = addDaysKey(d, 1)) if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) days++
  return { ...ok, days }
}
export async function getLeaveData() {
  const day = today()
  const types = Object.keys(state.policies) as PolicyLeaveType[]
  const data: AdminLeaveData = {
    pending: state.leave.filter((l) => l.status === "pending"),
    upcoming: state.leave.filter((l) => l.status === "approved" && l.endDate >= day),
    recent: state.leave.filter((l) => l.status !== "pending" && (l.status !== "approved" || l.endDate < day)),
    balances: state.staff.filter((s) => s.active).map((m) => ({
      staffId: m.id,
      staffName: m.name,
      balances: types.map((type) => {
        const days = (status: string) => state.leave.filter((l) => l.staffId === m.id && l.type === type && l.status === status).reduce((n, l) => n + l.days, 0)
        const entitled = state.policies[type].daysPerCycle
        const adjusted = state.adjusted[`${m.id}:${type}`] ?? 0
        const taken = days("approved"), pending = days("pending")
        return { type, entitled, adjusted, taken, pending, remaining: entitled + adjusted - taken - pending, cycleStart: `${day.slice(0, 4)}-01-01`, cycleEnd: `${day.slice(0, 4)}-12-31` }
      }),
    })),
    policies: state.policies,
    staff: state.staff.map((s) => ({ id: s.id, name: s.name })),
  }
  return { ...ok, data }
}
const setLeave = (id: string, change: Partial<LeaveRequestRow>) => set({ leave: state.leave.map((l) => (l.id === id ? { ...l, ...change } : l)) })
export const reviewLeave = async (id: string, approve: boolean, note?: string) => setLeave(id, { status: approve ? "approved" : "rejected", reviewNote: note || null })
export const cancelLeaveAsManager = async (id: string) => setLeave(id, { status: "cancelled" })
export async function recordLeave(input: LeaveInput) {
  const who = state.staff.find((s) => s.id === input.staffId)
  if (!who || !input.startDate || input.endDate < input.startDate || !(input.days > 0)) return bad("Check the person, dates and number of days.")
  return set({
    leave: [...state.leave, {
      id: newId("leave"), staffId: who.id, staffName: who.name, type: input.type, startDate: input.startDate, endDate: input.endDate,
      days: input.days, reason: input.reason || null, status: "approved", source: "manager", reviewNote: null, createdAt: ago(0),
    }],
  })
}
export async function adjustLeaveBalance(input: { staffId: string; type: string; days: number; reason: string }) {
  if (!input.staffId || !input.days) return bad("Choose a person and a number of days.")
  const key = `${input.staffId}:${input.type}`
  return set({ adjusted: { ...state.adjusted, [key]: (state.adjusted[key] ?? 0) + input.days } })
}
export const saveLeavePolicies = async (policies: AdminLeaveData["policies"]) => set({ policies })

// ---- staff phones --------------------------------------------------------------
const phone = (id: string) => state.phones[id] ?? { paired: false, lastSeenAt: null, screens: [], all: false }
const setPhone = (id: string, change: Partial<State["phones"][string]>) => set({ phones: { ...state.phones, [id]: { ...phone(id), ...change } } })
export const getStaffPhones = async () => ({
  ...ok,
  slug: "mzidos-barbershop",
  available: ["queue", "appointments", "checkin"] as StaffScreen[],
  staff: state.staff.filter((s) => s.active).map((s): StaffPhone => {
    const p = phone(s.id)
    return { staffId: s.id, name: s.name, paired: p.paired, lastSeenAt: p.lastSeenAt, screens: p.screens, allAppointments: p.all }
  }),
})
export async function createStaffPairingCode(id: string) {
  setPhone(id, { paired: true, lastSeenAt: null })
  return { ...ok, code: "DEMO00" }
}
export const unpairStaffPhone = async (id: string) => setPhone(id, { paired: false })
export const setStaffScreen = async (id: string, screen: string, on: boolean) =>
  setPhone(id, { screens: on ? [...phone(id).screens, screen] : phone(id).screens.filter((s) => s !== screen) })
export const setStaffAppointmentsScope = async (id: string, everyone: boolean) => setPhone(id, { all: everyone })
