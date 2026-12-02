// lib/leave/server.ts
//
// Server-only helpers shared by the manager actions and the staff portal. Kept out of
// the "use server" files so they are not exposed as callable actions.

import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import type { LeaveBalance, LeaveRequestRow } from "@/app/admin/leave-types"
import { suggestLeaveDays } from "./policy"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function mapLeaveRows(rows: any[], names: Map<string, string>): LeaveRequestRow[] {
  return rows.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    staffName: names.get(r.staff_id) ?? "Former staff",
    type: r.leave_type,
    startDate: r.start_date,
    endDate: r.end_date,
    days: Number(r.days),
    reason: r.reason ?? null,
    status: r.status,
    source: r.source,
    reviewNote: r.review_note ?? null,
    createdAt: r.created_at,
  }))
}

export function mapBalances(rows: any[] | null): LeaveBalance[] {
  return (rows ?? []).map((b) => ({
    type: b.leave_type,
    entitled: Number(b.entitled),
    adjusted: Number(b.adjusted),
    taken: Number(b.taken),
    pending: Number(b.pending),
    remaining: Number(b.remaining),
    cycleStart: b.cycle_start,
    cycleEnd: b.cycle_end,
  }))
}

/** Working days (no Sundays, no public holidays) between two dates, to pre-fill the form. Any signed-in staff member may call it. */
export async function suggestDaysForTenant(
  supabase: ServerClient,
  tenantId: string,
  start: string,
  end: string,
): Promise<number> {
  if (!ISO_DATE.test(start) || !ISO_DATE.test(end) || end < start) return 0
  const { data } = await supabase
    .from("public_holidays")
    .select("holiday_date")
    .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
    .gte("holiday_date", start)
    .lte("holiday_date", end)
  return suggestLeaveDays(start, end, new Set((data ?? []).map((h: { holiday_date: string }) => h.holiday_date)))
}

