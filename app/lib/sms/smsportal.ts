// lib/sms/smsportal.ts
// The only file that talks to SMSPortal. Server only. Never logs the secret.

const BASE = "https://rest.smsportal.com"
const TIMEOUT_MS = 10_000

export interface SmsCredentials {
  clientId: string
  apiSecret: string
}

const authHeader = (c: SmsCredentials) => `Basic ${Buffer.from(`${c.clientId}:${c.apiSecret}`).toString("base64")}`

/** true = the details work, false = SMSPortal rejected them. Throws if SMSPortal can't be reached. */
export async function checkSmsPortalCredentials(c: SmsCredentials): Promise<boolean> {
  const res = await fetch(`${BASE}/v1/Authentication`, {
    headers: { Authorization: authHeader(c) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  })
  if (res.status === 401 || res.status === 403) return false
  if (!res.ok) throw new Error(`SMSPortal authentication failed (${res.status})`)
  return true
}

export type SmsPortalResult = { ok: true; messageId: string | null } | { ok: false; error: string }

export async function sendViaSmsPortal(
  c: SmsCredentials,
  message: { to: string; text: string; reference: string; testMode?: boolean },
): Promise<SmsPortalResult> {
  let res: Response
  try {
    res = await fetch(`${BASE}/v3/BulkMessages`, {
      method: "POST",
      headers: { Authorization: authHeader(c), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sendOptions: { testMode: message.testMode === true },
        messages: [{ destination: message.to, content: message.text, customerId: message.reference }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch {
    return { ok: false, error: "SMSPortal didn't answer. The message may or may not have gone; check your SMSPortal reports." }
  }

  if (res.status === 401 || res.status === 403) return { ok: false, error: "SMSPortal rejected the API details. Reconnect your account." }

  const body = (await res.json().catch(() => null)) as {
    eventId?: number | string
    messages?: number
    errorReport?: { faults?: unknown[]; optedOuts?: number; noNetwork?: number }
    errors?: Array<{ errorMessage?: string }>
  } | null

  if (!res.ok) {
    const reason = body?.errors?.[0]?.errorMessage
    return { ok: false, error: `SMSPortal refused the message (${res.status})${reason ? `: ${reason}` : ""}` }
  }
  if (!body) return { ok: false, error: "SMSPortal sent a reply we couldn't read. Check your SMSPortal reports." }
  if (body.messages === 0 || (body.errorReport?.faults?.length ?? 0) > 0) {
    const why = body.errorReport?.optedOuts
      ? "this number has opted out"
      : body.errorReport?.noNetwork
        ? "no mobile network matches this number"
        : "check the number and your credit balance"
    return { ok: false, error: `SMSPortal didn't accept the message: ${why}.` }
  }
  return { ok: true, messageId: body.eventId == null ? null : String(body.eventId) }
}
