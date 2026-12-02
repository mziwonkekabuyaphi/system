// app/admin/timesheet-types.ts
//
// Types for timesheet review and corrections (forgotten clock-outs). Plain
// types only, so server actions and client components can both import them.

export interface AdminTimesheetSettings {
  /** Close shifts left open past maxShiftHours, and stop the PIN pad treating the next clock-in as a clock-out. */
  autoCloseEnabled: boolean
  /** A shift open (or recorded) longer than this is treated as a forgotten clock-out. */
  maxShiftHours: number
  /** Hours credited to an auto-closed shift with no scheduled shift to go by. 0 = nothing until a manager sets it. */
  autoCloseDefaultHours: number
  /** Minutes taken off every shift longer than breakAfterHours when payroll is calculated. 0 = off. */
  unpaidBreakMinutes: number
  breakAfterHours: number
}

/** Why a shift is in the "needs attention" list. null = nothing wrong. */
export type AdminTimesheetFlag =
  | "still_open" // clocked in for longer than the limit and never clocked out
  | "auto_closed" // closed by the system; the clock-out time is an estimate
  | "long_shift" // finished, but longer than the limit, and nobody has confirmed it

export interface AdminTimesheetShift {
  id: string
  staffId: string
  staffName: string
  /** ISO timestamps */
  loginTime: string
  logoutTime: string | null
  hoursWorked: number | null
  status: "active" | "completed" | "voided"
  flag: AdminTimesheetFlag | null
  source: "pin" | "manual"
  /** A manager changed the times, or added this shift. */
  corrected: boolean
  /** The payslip covering this shift is already paid, so the times can't be changed. */
  locked: boolean
  /** Name of the paired tablet this shift was clocked in on, if any. */
  deviceName: string | null
  /** The shop has paired tablets, but this PIN punch came from something else. */
  offDevice: boolean
}

export interface AdminTimesheetData {
  settings: AdminTimesheetSettings
  /** Everything that needs a manager's eye, oldest first, whatever the date range. */
  attention: AdminTimesheetShift[]
  /** Shifts in the chosen date range, newest first. */
  shifts: AdminTimesheetShift[]
  /** More shifts exist in the range than were returned. */
  truncated: boolean
  staff: Array<{ id: string; name: string }>
}

export type AdminTimesheetAction = "edit" | "close" | "add" | "void" | "approve"

export interface AdminTimesheetInput {
  action: AdminTimesheetAction
  /** Required for every action except "add". */
  shiftId?: string
  /** Required for "add". */
  staffId?: string
  /** Shop wall-clock time as "YYYY-MM-DDTHH:mm". */
  loginLocal?: string
  logoutLocal?: string
  /** Required for everything except "approve". */
  reason?: string
}

export interface AdminShiftHistoryEntry {
  id: string
  action: "edit" | "add" | "void" | "close" | "approve" | "auto_close"
  /** Person who made the change; null = done automatically. */
  actorName: string | null
  createdAt: string
  oldLogin: string | null
  oldLogout: string | null
  oldHours: number | null
  newLogin: string | null
  newLogout: string | null
  newHours: number | null
  reason: string | null
}

export const DEFAULT_TIMESHEET_SETTINGS: AdminTimesheetSettings = {
  autoCloseEnabled: false,
  maxShiftHours: 16,
  autoCloseDefaultHours: 0,
  unpaidBreakMinutes: 0,
  breakAfterHours: 5,
}
