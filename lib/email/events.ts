// lib/email/events.ts
// The messages a business can send by email. Safe to import in browser code.

export const EMAIL_EVENTS = [
  { key: "booking_confirmation", to: "customer", product: "booking", label: "Booking confirmation", suggested: true },
  { key: "booking_decision", to: "customer", product: "booking", label: "Booking approved or declined", suggested: true },
  { key: "booking_cancelled", to: "customer", product: "booking", label: "Booking cancelled by the shop", suggested: true },
  { key: "booking_payment", to: "customer", product: "booking", label: "Payment receipt or refund", suggested: true },
  { key: "booking_reminder", to: "customer", product: "booking", label: "Booking reminder", suggested: false },
  { key: "queue_joined", to: "customer", product: "queue", label: "Joined the queue", suggested: false },
  { key: "owner_new_booking", to: "owner", product: "booking", label: "New booking, or one waiting for approval", suggested: true },
  { key: "owner_booking_changed", to: "owner", product: "booking", label: "Customer cancelled or moved a booking", suggested: true },
] as const

export type EmailEventKey = (typeof EMAIL_EVENTS)[number]["key"]
export type EmailRules = Record<EmailEventKey, boolean>

/** Turns whatever is stored (or sent by a browser) into a complete, valid set of rules. */
export function cleanEmailRules(raw: unknown): EmailRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return Object.fromEntries(
    EMAIL_EVENTS.map((e) => [e.key, typeof source[e.key] === "boolean" ? source[e.key] : e.suggested]),
  ) as EmailRules
}

export const isEmailAddress = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(v)
