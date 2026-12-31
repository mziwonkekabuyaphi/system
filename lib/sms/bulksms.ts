// lib/sms/bulksms.ts
// The only file in the app that talks to BulkSMS. Server only. Never logs the secret.
// In SmsCredentials, clientId is the BulkSMS Token ID and apiSecret is the Token Secret.

import type { SmsCredentials } from "./smsportal"

const BASE = "https://api.bulksms.com/v1"
const TIMEOUT_MS = 10_000

const authHeader = (c: SmsCredentials) => `Basic ${Buffer.from(`${c.clientId}:${c.apiSecret}`).toString("base64")}`

const getProfile = (c: SmsCredentials) =>
  fetch(`${BASE}/profile`, {
    headers: { Authorization: authHeader(c), Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  })

/** true = the token works, false = BulkSMS rejected it. Throws if BulkSMS can't be reached. */
export async function checkBulkSmsCredentials(c: SmsCredentials): Promise<boolean> {
  const res = await getProfile(c)
  if (res.status === 401 || res.status === 403) return false
  if (!res.ok) throw new Error(`BulkSMS authentication failed (${res.status})`)
  return true
}

export type BulkSmsResult = { ok: true; messageId: string | null } | { ok: false; error: string }

/** BulkSMS has no test mode, so a check only reads the account. It never calls /messages. */
async function checkAccount(c: SmsCredentials): Promise<BulkSmsResult> {
  try {
    const res = await getProfile(c)
    if (res.status === 401 || res.status === 403) return { ok: false, error: "BulkSMS rejected the API token. Reconnect your account." }
    if (!res.ok) return { ok: false, error: `BulkSMS couldn't check the account (${res.status}).` }
    const profile = (await res.json().catch(() => null)) as { credits?: { balance?: number; limit?: number } } | null
    const balance = profile?.credits?.balance
    // An account with a credit limit may go below zero.
    if (typeof balance === "number" && balance + (profile?.credits?.limit ?? 0) <= 0) {
      return { ok: false, error: "Your BulkSMS account has no credits left." }
    }
    return { ok: true, messageId: null }
  } catch {
    return { ok: false, error: "Couldn't reach BulkSMS. Please try again in a moment." }
  }
}

export async function sendViaBulkSms(
  c: SmsCredentials,
  message: { to: string; text: string; reference: string; testMode?: boolean },
): Promise<BulkSmsResult> {
  if (message.testMode) return checkAccount(c)

  let res: Response
  try {
    // auto-unicode: a name with unusual letters is sent properly instead of turning into "?".
    res = await fetch(`${BASE}/messages?auto-unicode=true`, {
      method: "POST",
      headers: { Authorization: authHeader(c), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        to: `+${message.to.replace(/^\+/, "")}`,
        body: message.text,
        userSuppliedId: message.reference.replace(/-/g, "").slice(0, 20),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch {
    return { ok: false, error: "BulkSMS didn't answer. The message may or may not have gone; check your BulkSMS message history." }
  }

  if (res.status === 401) return { ok: false, error: "BulkSMS rejected the API token. Reconnect your account." }

  const body = (await res.json().catch(() => null)) as unknown

  if (!res.ok) {
    const e = body as { title?: string; detail?: string } | null
    const reason = e?.detail || e?.title
    return { ok: false, error: `BulkSMS refused the message (${res.status})${reason ? `: ${reason}` : ""}` }
  }
  const first = Array.isArray(body)
    ? (body[0] as { id?: string; status?: { type?: string; subtype?: string } } | undefined)
    : undefined
  if (!first) return { ok: false, error: "BulkSMS sent a reply we couldn't read. Check your BulkSMS message history." }
  if (first.status?.type === "FAILED") {
    const why =
      first.status.subtype === "BLOCKED"
        ? "this number has opted out or is blocked"
        : "check the number and your credit balance"
    return { ok: false, error: `BulkSMS didn't accept the message: ${why}.` }
  }
  return { ok: true, messageId: first.id == null ? null : String(first.id) }
}
