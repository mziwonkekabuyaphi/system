// lib/sms/events.ts
// The messages a business can send by SMS, and how. Safe to import in browser code.

export const SMS_CHANNELS = [
  { value: "off", label: "No SMS" },
  { value: "fallback", label: "SMS if WhatsApp can't send" },
  { value: "both", label: "WhatsApp and SMS" },
  { value: "sms", label: "SMS only" },
] as const

export type SmsChannel = (typeof SMS_CHANNELS)[number]["value"]

export const SMS_EVENTS = [
  { key: "booking_confirmation", group: "booking", label: "Booking confirmation", suggested: "off" },
  { key: "booking_decision", group: "booking", label: "Booking approved or declined", suggested: "off" },
  { key: "booking_reminder", group: "booking", label: "Booking reminder", suggested: "fallback" },
  { key: "booking_cancelled", group: "booking", label: "Booking cancelled", suggested: "off" },
  { key: "booking_moved", group: "booking", label: "Booking moved", suggested: "off" },
  { key: "booking_payment", group: "booking", label: "Payment link", suggested: "off" },
  { key: "queue_joined", group: "queue", label: "Joined the queue", suggested: "off" },
  { key: "queue_almost_turn", group: "queue", label: "Nearly your turn", suggested: "off" },
  { key: "queue_called", group: "queue", label: "Called", suggested: "fallback" },
] as const

export type SmsEventKey = (typeof SMS_EVENTS)[number]["key"]
export type SmsRules = Record<SmsEventKey, SmsChannel>

const isChannel = (v: unknown): v is SmsChannel => SMS_CHANNELS.some((c) => c.value === v)

/** Turns whatever is stored (or sent by a browser) into a complete, valid set of rules. */
export function cleanRules(raw: unknown): SmsRules {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return Object.fromEntries(
    SMS_EVENTS.map((e) => [e.key, isChannel(source[e.key]) ? source[e.key] : e.suggested]),
  ) as SmsRules
}
