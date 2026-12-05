// lib/site/policy.ts
//
// "Deposit and no-show policy" for the Booking & Queue landing page, written from the shop's REAL payment rules
// (Settings > Payments > Payment rules, plus the cancellation window in Booking rules). The owner types nothing for these
// lines, so the page can never say something the system doesn't do. The wording follows the Payments screen's own:
//   - the payment deadline is how long a customer has to pay "before the booking is released",
//   - for bookings the refund cut-off is the cancellation window in Booking rules,
//   - the owner's own "Note for customers" is shown as written (that is where a no-show line belongs).
// Pure functions: no I/O, money formatting is passed in.

export type PolicyTiming = "full" | "deposit" | "after_service"

export interface SiteBookingPolicy {
  timing: PolicyTiming
  depositType: "fixed" | "percentage" | null
  depositValue: number | null
  /** How long a customer has to pay before the booking is released. null = no deadline. */
  deadlineMinutes: number | null
  refundMode: "full" | "partial" | "none" | null
  /** 1 to 99, only with refundMode "partial". */
  refundPercent: number | null
  /** The owner's own "Note for customers". */
  refundNote: string | null
  /** Booking rules: how close to the start a customer can still cancel. */
  cancellationWindowMinutes: number
}

/** "30 minutes", "1 hour", "2 hours", "1 day", "3 days". Whole units only; anything else stays in minutes or hours. */
export function formatSpan(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`
  if (m >= 1440 && m % 1440 === 0) return plural(m / 1440, "day")
  if (m >= 60 && m % 60 === 0) return plural(m / 60, "hour")
  if (m > 90 && m % 30 === 0) return `${m / 60} hours`
  return plural(m, "minute")
}

/** The policy as short sentences, in reading order. Empty when there is nothing worth saying. */
export function policyLines(p: SiteBookingPolicy, money: (amount: number) => string): string[] {
  const out: string[] = []

  if (p.timing === "full") out.push("Payment in full is needed to confirm your booking.")
  else if (p.timing === "deposit") {
    const v = p.depositValue
    if (p.depositType === "fixed" && v && v > 0) out.push(`A deposit of ${money(v)} is needed to confirm your booking.`)
    else if (p.depositType === "percentage" && v && v > 0) out.push(`A ${Number.isInteger(v) ? v : v.toFixed(1)}% deposit is needed to confirm your booking.`)
    else out.push("A deposit is needed to confirm your booking.")
  } else out.push("You pay after your appointment.")

  if (p.timing !== "after_service") {
    if (p.deadlineMinutes && p.deadlineMinutes > 0) out.push(`Pay within ${formatSpan(p.deadlineMinutes)} or the booking is released.`)

    const cutoff = p.cancellationWindowMinutes > 0 ? `at least ${formatSpan(p.cancellationWindowMinutes)} before your appointment` : "before your appointment starts"
    if (p.refundMode === "full") out.push(`Cancel ${cutoff} for a full refund.`)
    else if (p.refundMode === "partial" && p.refundPercent && p.refundPercent > 0) out.push(`Cancel ${cutoff} and ${p.refundPercent}% of what you paid is refunded.`)
    else if (p.refundMode === "none") out.push("Payments are not refundable.")
  }
  return out
}
