// lib/email/resend.ts
// The only file that talks to Resend. Server only. Never logs the key.
// RESEND_API_KEY  required.
// EMAIL_FROM      the sending address once your domain is verified, e.g. notify@yourdomain.co.za.
//                 Without it, Resend's test sender is used, which only reaches your own Resend account address.

const TEST_SENDER = "onboarding@resend.dev"

export const emailIsConfigured = () => Boolean(process.env.RESEND_API_KEY?.trim())
export const emailFromAddress = () => process.env.EMAIL_FROM?.trim() || TEST_SENDER
export const emailIsInTestMode = () => emailFromAddress() === TEST_SENDER

export type ResendResult = { ok: true; messageId: string | null } | { ok: false; error: string }

export async function sendViaResend(message: {
  fromName: string
  to: string
  replyTo?: string
  subject: string
  html: string
  text: string
  /** Resend ignores a repeat with the same key. */
  reference: string
}): Promise<ResendResult> {
  const key = process.env.RESEND_API_KEY?.trim()
  if (!key) return { ok: false, error: "Email sending isn't switched on for this platform yet." }
  // Characters that could break or fake the sender line are removed from the shop's name.
  const name = message.fromName.replace(/[<>"\\\r\n,;:@]/g, " ").replace(/\s+/g, " ").trim().slice(0, 70) || "Notifications"

  let res: Response
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": message.reference },
      body: JSON.stringify({
        from: `"${name}" <${emailFromAddress()}>`,
        to: [message.to],
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
        html: message.html,
        text: message.text,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    })
  } catch {
    return { ok: false, error: "The email service didn't answer. The email may or may not have gone." }
  }

  const body = (await res.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null
  if (res.ok) return { ok: true, messageId: body?.id ?? null }
  if (res.status === 403 && emailIsInTestMode()) {
    return { ok: false, error: "Email is still in test mode: it can only reach the platform owner's own address." }
  }
  if (res.status === 429) return { ok: false, error: "The email sending limit has been reached. Try again later." }
  console.error("[email] Resend refused", { status: res.status, name: body?.name, message: body?.message })
  return { ok: false, error: `The email service refused the message (${res.status}).` }
}
