// lib/services/messages/shisha.ts
/**
 * Customer-facing copy for the Shisha Lounge WhatsApp flow (multi-tenant).
 *
 * Differences from the single-business (Rands) version:
 *   - No wallet / Passport / top-up copy. Payment is handled by staff when
 *     they approve the request, so nothing here promises a wallet deduction.
 *   - No brand name anywhere (white-label).
 *   - No FALLBACK_SESSION_PRICE: a price that can't be read is an error, not
 *     a silent R250 for a tenant that charges something else.
 *   - SHISHA_NEXT_STEPS_BUTTONS no longer offers "Order Menu" (that module
 *     doesn't exist here).
 *
 * "Location" vs "Station": `shisha_locations` is the table name, but every
 * string a customer reads calls it a "Station".
 */

/** Formats a rand amount without a redundant ".00" for whole numbers. */
export function formatRands(amount: number): string {
  return Number.isInteger(amount) ? `R${amount}` : `R${amount.toFixed(2)}`
}

export const WELCOME_MENU =
  "💨 *Shisha Lounge*\n\n" +
  "What would you like to do?\n\n" +
  "1️⃣ Start a new session (Smoke Now)\n" +
  "2️⃣ Request a coal refill\n" +
  "3️⃣ End my session\n" +
  "4️⃣ Report an issue\n" +
  "5️⃣ Track my session\n\n" +
  "Reply with a number."

export const MENU_CHOICE_INVALID =
  "I didn't catch that. Please tap *Choose option* on the list above, or reply 'menu' to start over."

export const NO_LOCATIONS = "There aren't any shisha stations available right now. Please check with staff."

export const NO_FLAVOURS = "There aren't any flavours available right now. Please check with staff."

export const LOCATION_REQUEST = "📍 Which station would you like?"

export function invalidLocation(_count: number): string {
  return "Please pick a station from the list above (tap *Choose station*)."
}

export const FLAVOUR_REQUEST = "🍃 Which flavour would you like?"

export function invalidFlavour(_count: number): string {
  return "Please pick a flavour from the list above (tap *Choose flavour*)."
}

/** `station` is null when the tenant doesn't use stations (shisha_settings.require_station = false). */
export function sessionConfirmation(station: string | null, flavour: string, price: number): string {
  const stationLine = station ? `📍 Station: ${station}\n` : ""
  return `${stationLine}🍃 Flavour: ${flavour}\n💰 Price: ${formatRands(price)}\n\nSend this request to staff?`
}

export const SESSION_CONFIRM_BUTTONS = ["✅ Yes", "❌ No"]

export const SESSION_CONFIRMATION_INVALID = "Please tap ✅ Yes or ❌ No below to confirm your session."

/** The flavour and price were just shown on the confirmation, so they are not repeated here. */
export function sessionRequestSent(_price?: number): string {
  return "🆕 Sent to staff! They'll approve your request shortly and you'll hear back right here."
}

export const PRICE_UNAVAILABLE =
  "I couldn't load the price for that flavour right now. Please try again in a moment, or ask a staff member."

/** Shown after a request is sent, and on any other shisha screen that would otherwise dead-end.
 *  "🏠 Main Menu" deliberately contains the word "menu" for action-router's global reset match. */
export const SHISHA_NEXT_STEPS_BUTTONS = ["📡 Track My Hookah", "🏠 Main Menu"]

export const SESSION_REQUEST_CANCELLED = "No problem, I've cancelled that. Anything else?"

export const NO_ACTIVE_SESSION =
  "You don't have an active shisha session right now, so there's nothing to update. Want to start one? Reply 'shisha'."

export const PENDING_REQUEST_EXISTS =
  "⏳ You already have a request with staff — they're on it. Please wait for that to be handled before sending another."

// ============================================================================
// SESSION TRACKING
// ============================================================================

export interface ActiveSessionSummary {
  locationName: string | null
  flavourName: string
  deviceCode: string | null
  remainingTimeSeconds: number
  refillCount: number
  status: "active" | "refill" | "paused" | "expired"
}

function formatRemainingTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`
}

const SESSION_STATUS_LABEL: Record<ActiveSessionSummary["status"], string> = {
  active: "🟢 Active",
  refill: "🔥 Refilling",
  paused: "⏸️ Paused",
  expired: "🔴 Expired",
}

export function sessionStatusMessage(session: ActiveSessionSummary): string {
  const stationLine = session.locationName ? `📍 Station: ${session.locationName}\n` : ""
  const deviceLine = session.deviceCode ? `\n🔌 Device: ${session.deviceCode}` : ""
  return (
    `💨 *Your Hookah Session*\n\n` +
    stationLine +
    `🍃 Flavour: ${session.flavourName}${deviceLine}\n` +
    `${SESSION_STATUS_LABEL[session.status]}\n` +
    `⏳ Time remaining: ${formatRemainingTime(session.remainingTimeSeconds)}\n` +
    `🔥 Refills so far: ${session.refillCount}`
  )
}

export const NO_SESSION_TO_TRACK =
  "You don't have an active shisha session to track right now. Want to start one? Reply 'shisha'."

/** Kept for any caller that still imports it. The refill flow now uses coalRefillRequested(). */
export const COAL_REFILL_SENT = "🔥 Coal refill requested — staff have been notified and are on their way."

/** `price` = what staff will charge for the refill (null/0 = no charge to mention). */
export function coalRefillRequested(price: number | null): string {
  const priceLine = price !== null && price > 0 ? `\n💰 Refill: ${formatRands(price)} (staff will confirm payment with you)` : ""
  return `${COAL_REFILL_SENT}${priceLine}`
}

/** Buttons under the "coal almost done" reminder. Both titles are understood by the shisha menu parser
 *  (parseMenuChoice: "refill" / "end my"), and both fit WhatsApp's 20-character button limit. */
export const COAL_REMINDER_BUTTONS = ["🔥 Coal refill", "⏹️ End my session"]

/** Sent by the reminder job a few minutes before the coal runs out. `price` = the flavour's refill price (null/0 = free or unknown). */
export function coalReminder(minutesLeft: number, flavour: string | null, price: number | null): string {
  const mins = Math.max(1, Math.round(minutesLeft))
  const flavourLine = flavour ? ` (${flavour})` : ""
  const priceLine = price !== null && price > 0 ? ` A refill is ${formatRands(price)}.` : ""
  return (
    `🔥 Your coal${flavourLine} is almost done: about ${mins} min left.${priceLine}\n\n` +
    "Tap *Coal refill* and we'll bring fresh coals, or *End my session* if you're finished."
  )
}

export const END_SESSION_SENT = "⏹️ Got it — I've asked staff to come close out your session."

export const ISSUE_TYPES = [
  { key: "iyatsarha", label: "Iyatsarha" },
  { key: "weak_smoke", label: "Weak / No Smoke" },
  { key: "hose", label: "Hose Problem" },
  { key: "water", label: "Water Needs Changing" },
  { key: "coal_cold", label: "Coal Not Hot Enough" },
  { key: "other", label: "Other" },
] as const

export function issueMenu(): string {
  const lines = ISSUE_TYPES.map((t, i) => `${i + 1}️⃣ ${t.label}`).join("\n")
  return `What's the issue? Reply with a number.\n\n${lines}`
}

export const ISSUE_SELECTION_INVALID = "Please pick an issue from the list above (tap *Choose issue*)."

export const ISSUE_PROMPT = "⚠️ What's the issue?"

export const ISSUE_OTHER_REQUEST = "Please describe the issue in a few words."

export function issueReportSent(label: string): string {
  return `⚠️ Thanks — I've reported "${label}" to staff. Someone will be over shortly.`
}

// ============================================================================
// STAFF DECISIONS (sent when staff accept or reject a request in the dashboard)
// ============================================================================

export function requestAcceptedSession(details: {
  station: string | null
  flavour: string
  deviceCode: string
  price: number
}): string {
  const stationLine = details.station ? `📍 Station: ${details.station}\n` : ""
  // Flavour and price were already shown (request, approval, payment), so only the new facts are sent.
  return "✅ Your shisha session is confirmed — enjoy!\n\n" + stationLine + `🔌 Device: ${details.deviceCode}`
}

/**
 * Sent when staff approve a session request and the shop takes payment online:
 * the customer pays first, then staff pick the hookah and start the session.
 * `testMode` = the shop's Yoco is in test mode (no real money moves).
 */
export function requestApprovedPleasePay(details: {
  station: string | null
  flavour: string
  price: number
  url: string
  testMode: boolean
}): string {
  const stationLine = details.station ? `📍 Station: ${details.station}\n` : ""
  const testNote = details.testMode ? "\n\n_Test mode: no real money is charged._" : ""
  return (
    "✅ Approved!\n\n" +
    stationLine +
    `🍃 ${details.flavour} · ${formatRands(details.price)}\n\n` +
    "💳 Tap the link to pay securely:\n" +
    `${details.url}\n\n` +
    "Your session starts as soon as the payment goes through. Please pay within 10 minutes, or the request will be closed." +
    testNote
  )
}

/** Sent by the payment webhook once the customer's online payment is confirmed. */
export function paymentReceivedSession(details: { flavour: string | null; price: number }): string {
  return `✅ *Payment received* (${formatRands(details.price)}), thank you! Staff will start your session shortly.`
}

/** Sent by the expiry job (runs every minute) when a payment link was not paid within 10 minutes and the request was closed. */
export const PAYMENT_LINK_EXPIRED =
  "⏰ Your shisha request was closed because the payment wasn't made within 10 minutes. Please don't pay that link. You can send a new request any time — reply 'shisha'."

/** Staff cancelled a request that was waiting for the customer's payment. */
export function requestCancelledBeforePayment(reason: string | null): string {
  const reasonLine = reason ? `\n\nReason: ${reason}` : ""
  return (
    `Sorry, staff couldn't take that request after all.${reasonLine}\n\n` +
    "Please don't pay the payment link you were sent. You can send a new request any time — reply 'shisha'."
  )
}

/** Staff rejected a request the customer had already paid for. `refund`: refunded = money returned through
 *  the card provider; manual = the shop will return it; in_person = it was paid at the counter. */
export function requestRejectedAfterPayment(reason: string | null, refund: "refunded" | "manual" | "in_person"): string {
  const reasonLine = reason ? `\n\nReason: ${reason}` : ""
  const refundLine =
    refund === "refunded"
      ? "Your payment has been refunded in full. It can take a few days to show on your statement."
      : refund === "in_person"
        ? "Staff will return your payment."
        : "You will be refunded in full. The shop will sort it out with you."
  return `Sorry, staff couldn't take that request.${reasonLine}\n\n${refundLine}\n\nYou can send a new request any time — reply 'shisha'.`
}

/** Sent when an online payment came in but the request can no longer be served (it was closed meanwhile). */
export function paymentRefundedSession(refunded: boolean): string {
  return refunded
    ? "Sorry, we couldn't take your shisha request after all. Your payment has been refunded in full. It can take a few days to show on your statement."
    : "Sorry, we couldn't take your shisha request after all. You will be refunded in full. The shop has been told and will sort it out with you."
}

/** `charge` = what was added to the session for this refill (0 = free). */
export function requestAcceptedRefill(charge: number): string {
  return charge > 0
    ? `🔥 Your coal refill is on its way.\n💰 Refill: ${formatRands(charge)}`
    : "🔥 Your coal refill is on its way."
}

export function requestAcceptedEnd(total: number, tip = 0): string {
  const tipLine = tip > 0 ? `\n🙏 Tip: ${formatRands(tip)}, thank you!` : ""
  return `⏹️ Your session is closed. Thanks for visiting!\n💰 Total: ${formatRands(total)}${tipLine}`
}

export const REQUEST_ACCEPTED_ISSUE = "🛠️ Thanks for letting us know — staff have seen your report and are on it."

export function requestRejected(reason: string | null): string {
  const reasonLine = reason ? `\n\nReason: ${reason}` : ""
  return `Sorry, staff couldn't take that request right now.${reasonLine}\n\nYou can send a new request any time — reply 'shisha'.`
}

export const TECHNICAL_DIFFICULTY =
  "Sorry, I'm having a technical issue right now. Please try again in a moment, or ask a staff member for help."

export const UNEXPECTED_ERROR = "Something went wrong on my end. Please try again, or reply 'menu' to start over."

/** Shown when the shop has switched the Shisha module off (stale menu tap, or mid-flow toggle). */
export const SHISHA_UNAVAILABLE = "Sorry, that service isn't available right now. What would you like to do instead?"
