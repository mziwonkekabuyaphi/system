// lib/site/signup.ts
//
// "Join our list" on a shop's landing page: what we accept and how we record it. Pure functions (no I/O).
//
// PERSONAL DATA, so the rules are deliberately narrow:
//   - we collect a WhatsApp number, an optional first name, and the visitor's explicit consent (an unticked box). Nothing else:
//     no address, no device details, no IP address is stored;
//   - the exact wording the visitor agreed to is stored with the sign-up, with a version number, so consent can always be shown;
//   - numbers are normalised to international form so the same person can't be listed twice;
//   - the CSV the owner downloads can't carry spreadsheet formulas out of a hostile "name".

export const CONSENT_VERSION = 1
export const DEFAULT_COUNTRY_CODE = "27"
export const NAME_MAX = 60

/** The sentence beside the tick box. Fixed on purpose (the owner can't weaken it) and stored word for word with each sign-up. */
export function consentText(shopName: string): string {
  return `Yes, send me news and offers from ${shopName} on WhatsApp. I can reply STOP at any time to opt out.`
}

/** The line under the form about what happens to the number. */
export function privacyLine(shopName: string): string {
  return `${shopName} will use your number only to send you its updates. You can ask to have it deleted at any time.`
}

export interface NormalizedPhone {
  /** "+27821234567" */
  phone: string
  /** The last 9 digits: the same lookup key the kiosk's WhatsApp opt-ins use. */
  key: string
}

/**
 * Turns what a person types into an international number, or null when it can't be a real one.
 * "082 123 4567", "+27 82 123 4567", "0027821234567" and "27821234567" are all +27821234567. A South African number must be exactly
 * 9 digits after the 27; other countries are accepted from 9 to 15 digits in total.
 */
export function normalizePhone(input: unknown, defaultCountry: string = DEFAULT_COUNTRY_CODE): NormalizedPhone | null {
  if (typeof input !== "string") return null
  const raw = input.trim()
  if (raw.length === 0 || raw.length > 40) return null
  if (!/^[+\d\s().-]+$/.test(raw)) return null // letters and symbols mean it isn't a phone number
  let digits = raw.replace(/\D/g, "")
  if (raw.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) digits = digits.slice(2)
  else if (digits.startsWith("0")) digits = defaultCountry + digits.slice(1)
  else if (digits.length === 9) digits = defaultCountry + digits // 821234567 (a local number typed without its leading 0)
  if (!/^[1-9]\d{8,14}$/.test(digits)) return null
  if (digits.startsWith("27") && digits.length !== 11) return null
  if (new Set(digits).size < 3) return null // 11111111111, 12121212121...
  return { phone: `+${digits}`, key: digits.slice(-9) }
}

/** A first name or nickname: control characters removed, spaces tidied, capped. "" when nothing usable is left. */
export function cleanSignupName(input: unknown): string {
  if (typeof input !== "string") return ""
  return input.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX)
}

export interface SignupRow {
  id: string
  name: string | null
  phone: string
  status: "subscribed" | "unsubscribed"
  source: string
  consentedAt: string
  createdAt: string
}

/** A cell that starts with = + - @ or a tab/return would be read as a formula by a spreadsheet: neutralise it. */
function cell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return `"${safe.replace(/"/g, '""')}"`
}

/**
 * The owner's download. Only people who are currently subscribed, so an exported list never includes someone who said STOP.
 * Phone numbers are written as "+" and digits only (our own normalised form), so they can't carry a formula.
 */
export function signupsCsv(rows: readonly SignupRow[]): string {
  const head = ["Name", "WhatsApp number", "Source", "Agreed to updates on"].map((h) => `"${h}"`).join(",")
  const body = rows
    .filter((r) => r.status === "subscribed")
    .map((r) => [cell(r.name ?? ""), `"${/^\+\d+$/.test(r.phone) ? r.phone : ""}"`, cell(r.source), cell(r.consentedAt.slice(0, 10))].join(","))
  return "\ufeff" + [head, ...body].join("\r\n") + "\r\n"
}

/** "+27 ••• ••• 4567": for places that mention a number but must not show all of it (logs, confirmations). */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "")
  return d.length < 5 ? "••••" : `+${d.slice(0, 2)} ••• ••• ${d.slice(-4)}`
}
