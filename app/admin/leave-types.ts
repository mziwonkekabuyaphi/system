// app/admin/leave-types.ts
// Shapes for leave management (manager screen and the staff portal).

import type { LeaveType, PolicyLeaveType } from "@/lib/leave/policy"

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled"

export interface LeaveBalance {
  type: PolicyLeaveType
  entitled: number
  adjusted: number
  taken: number
  pending: number
  remaining: number
  /** YYYY-MM-DD */
  cycleStart: string
  cycleEnd: string
}

export interface LeaveRequestRow {
  id: string
  staffId: string
  staffName: string
  type: LeaveType
  startDate: string
  endDate: string
  days: number
  reason: string | null
  status: LeaveStatus
  source: "staff" | "manager"
  reviewNote: string | null
  createdAt: string
}

export interface AdminLeaveData {
  pending: LeaveRequestRow[]
  /** Approved leave ending today or later, soonest first. */
  upcoming: LeaveRequestRow[]
  /** Recent decisions and cancellations. */
  recent: LeaveRequestRow[]
  balances: Array<{ staffId: string; staffName: string; balances: LeaveBalance[] }>
  policies: Record<PolicyLeaveType, { daysPerCycle: number; cycleYears: number }>
  staff: Array<{ id: string; name: string }>
}

export interface LeaveInput {
  staffId?: string
  type: LeaveType
  startDate: string
  endDate: string
  days: number
  reason?: string
}
