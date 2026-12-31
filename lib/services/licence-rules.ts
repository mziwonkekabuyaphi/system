// lib/services/licence-rules.ts
/**
 * The rules of a yearly Events licence. Pure (no database, no imports) so they can be tested on their own.
 * Dates are calendar days as "YYYY-MM-DD" on South African time.
 *
 *   active    today is inside the term
 *   expiring  active, 60 days or less left, and nothing paid for afterwards
 *   grace     ended 30 days ago or less: everything still works
 *   lapsed    ended more than 30 days ago: no NEW events. Events already on sale keep selling and the gate keeps scanning.
 */

export const EXPIRY_NOTICE_DAYS = 60
export const GRACE_DAYS = 30
/** How long before the end a renewal invoice is raised. */
export const RENEWAL_LEAD_DAYS = 30

export type LicenceState = "upcoming" | "active" | "expiring" | "grace" | "lapsed"

export interface LicenceTerm {
  startsOn: string
  endsOn: string
  status: "active" | "pending" | "cancelled"
  /** Set when a running licence is cancelled: it still counts for days before this one. */
  cancelledFrom?: string | null
}

const DAY = 86_400_000
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const sastToday = (now: number = Date.now()): string => toDay(now + 2 * 3_600_000)
export const addDays = (d: string, n: number): string => toDay(toMs(d) + n * DAY)
export const daysBetween = (from: string, to: string): number => Math.round((toMs(to) - toMs(from)) / DAY)
export const isFirstOfMonth = (d: string): boolean => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(d)

/** Last day of a one-year term that starts on the 1st of a month. */
export function termEnd(startsOn: string): string {
  const [y, m] = startsOn.split("-").map(Number)
  return toDay(Date.UTC(y + 1, m - 1, 1) - DAY)
}

/** Paid for and counting at some point: active, or cancelled after it had run. */
const counted = (l: LicenceTerm) => l.status === "active" || (l.status === "cancelled" && !!l.cancelledFrom)
const endedByCancel = (l: LicenceTerm, day: string) => l.status === "cancelled" && day >= l.cancelledFrom!
/** Latest-starting counted licence that had begun by `day`. */
const latestAt = <T extends LicenceTerm>(licences: T[], day: string): T | undefined =>
  licences.filter((l) => counted(l) && l.startsOn <= day).sort((a, b) => a.startsOn.localeCompare(b.startsOn)).pop()

/**
 * The licence that governs a shop today, and its state. null = the shop has never had a paid, started licence
 * (it is billed the old way). A pending licence never counts.
 */
export function currentLicence<T extends LicenceTerm>(licences: T[], today: string): { licence: T; state: LicenceState; daysLeft: number } | null {
  const licence = latestAt(licences, today)
  // Cancelled and past its cut-off: the shop is back on the old billing.
  if (!licence || endedByCancel(licence, today)) return null
  const daysLeft = daysBetween(today, licence.endsOn)
  if (daysLeft < -GRACE_DAYS) return { licence, state: "lapsed", daysLeft }
  if (daysLeft < 0) return { licence, state: "grace", daysLeft }
  const renewed = licences.some((l) => l.status === "active" && l.startsOn > licence.endsOn)
  return { licence, state: daysLeft <= EXPIRY_NOTICE_DAYS && !renewed ? "expiring" : "active", daysLeft }
}

/** True when a billing period starting on `periodStart` is covered by licence terms, so usage is not billed.
 *  Stays true after a licence ends: a lapsed shop is never silently moved back onto per-ticket billing. */
export function onLicenceBilling(licences: LicenceTerm[], periodStart: string): boolean {
  const licence = latestAt(licences, periodStart)
  return !!licence && !endedByCancel(licence, periodStart)
}
