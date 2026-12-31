// lib/email/booking-plan.ts
// Which emails a booking change calls for. No database and no sending, so it can be tested on its own.

import type { EmailEventKey, EmailRules } from "./events"

export interface BookingChange {
  id: number
  kind: "created" | "status" | "moved"
  oldStatus: string | null
  newStatus: string
  byShop: boolean
}

export interface BookingFacts {
  bookingId: string
  seriesId: string | null
  staffCreated: boolean
  startTime: string
  /** e.g. "Friday 2 January at 14:00" */
  when: string
  service: string | null
  customerName: string
  customerPhone: string | null
  reference: string | null
}

export interface PlannedEmail {
  to: "customer" | "owner"
  event: EmailEventKey
  subject: string
  heading: string
  lines: string[]
  /** Offer the customer their booking page (change or cancel there). */
  manageLink: boolean
  dedupeKey: string
}

export function planBookingEmails(change: BookingChange, b: BookingFacts, rules: EmailRules): PlannedEmail[] {
  const out: PlannedEmail[] = []
  const what = `${b.service ? `${b.service}, ` : ""}${b.when}`
  const details = [`Booking: ${what}`, ...(b.reference ? [`Reference: ${b.reference}`] : [])]
  const pending = change.newStatus === "pending_approval"
  // One email for a repeating booking, not one per date.
  const identity = b.seriesId ? `series:${b.seriesId}` : b.bookingId
  const repeat = b.seriesId ? ["This is a repeating booking. The date above is one of them."] : []

  const customer = (event: EmailEventKey, key: string, subject: string, heading: string, lines: string[], manageLink: boolean) => {
    if (rules[event]) out.push({ to: "customer", event, subject, heading, lines, manageLink, dedupeKey: `customer:${key}` })
  }
  const owner = (event: EmailEventKey, key: string, subject: string, heading: string, lines: string[]) => {
    const who = `Customer: ${b.customerName}${b.customerPhone ? `, ${b.customerPhone}` : ""}`
    if (rules[event]) out.push({ to: "owner", event, subject, heading, lines: [who, ...lines], manageLink: false, dedupeKey: `owner:${key}` })
  }

  const confirmation = () =>
    customer(
      "booking_confirmation",
      `confirm:${identity}`,
      pending ? "We received your booking request" : "Your booking is confirmed",
      pending ? "We received your request" : "You're booked",
      [...details, ...repeat, ...(pending ? ["We'll let you know once it has been approved."] : [])],
      true,
    )
  const newForOwner = () => {
    if (b.staffCreated) return // the shop made it itself
    owner(
      "owner_new_booking",
      `new:${identity}`,
      pending ? `Booking waiting for approval: ${b.when}` : `New booking: ${b.when}`,
      pending ? "A booking is waiting for your approval" : "You have a new booking",
      [...details, ...repeat],
    )
  }

  const active = change.newStatus === "confirmed" || pending

  if (change.kind === "created") {
    confirmation()
    newForOwner()
  } else if (change.kind === "status" && change.oldStatus === "awaiting_payment" && active) {
    // Paid: one email, the receipt if the shop wants receipts, otherwise the confirmation.
    if (rules.booking_payment) {
      customer("booking_payment", `paid:${b.bookingId}`, "Payment received", "We received your payment", [...details, ...(pending ? ["Your booking is waiting for approval."] : ["Your booking is confirmed."])], true)
    } else confirmation()
    newForOwner()
  } else if (change.kind === "status" && change.oldStatus === "pending_approval" && change.newStatus === "confirmed") {
    customer("booking_decision", `approved:${b.bookingId}`, "Your booking is approved", "Your booking is approved", details, true)
  } else if (change.kind === "status" && change.newStatus === "cancelled") {
    // An unpaid booking that lapsed was never a booking: say nothing.
    if (change.oldStatus !== "confirmed" && change.oldStatus !== "pending_approval") return out
    if (!change.byShop) {
      owner("owner_booking_changed", `cancelled:${b.bookingId}`, `Booking cancelled: ${b.when}`, "A customer cancelled", details)
    } else if (change.oldStatus === "pending_approval") {
      customer("booking_decision", `declined:${b.bookingId}`, "Your booking request was declined", "We couldn't accept your booking", [...details, "Please contact us if you have questions."], false)
    } else {
      customer("booking_cancelled", `cancelled:${b.bookingId}`, "Your booking has been cancelled", "Your booking was cancelled", [...details, "Please contact us if you have questions."], false)
    }
  } else if (change.kind === "moved") {
    customer("booking_confirmation", `moved:${change.id}`, "Your booking has moved", "Your new booking time", details, true)
    if (!change.byShop) owner("owner_booking_changed", `moved:${change.id}`, `Booking moved to ${b.when}`, "A customer moved a booking", details)
  }
  return out
}
