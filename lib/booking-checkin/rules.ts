// Decides what a scanned booking may do. Pure, so it can be tested without a database.

export type Verdict =
  | "ready" | "already" | "cancelled" | "unpaid" | "unapproved" | "completed"
  | "wrong_day" | "early" | "late" | "blocked"

export function judge(
  b: { status: string; start: Date; checkedInAt: string | null },
  now: Date,
  rules: { opensMinutes: number; lateMinutes: number; timeZone: string },
): Verdict {
  if (b.status === "cancelled") return "cancelled"
  if (b.status === "awaiting_payment") return "unpaid"
  if (b.status === "pending_approval") return "unapproved"
  if (b.status === "completed") return "completed"
  if (b.checkedInAt) return "already"
  if (b.status !== "confirmed") return "blocked"
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: rules.timeZone }).format(d)
  if (day(b.start) !== day(now)) return "wrong_day"
  const minutes = (now.getTime() - b.start.getTime()) / 60_000
  if (minutes < -rules.opensMinutes) return "early"
  if (minutes > rules.lateMinutes) return "late"
  return "ready"
}

/** "Check in anyway" is only ever for guests who are early or late on the right day. */
export const canOverride = (v: Verdict) => v === "early" || v === "late"
