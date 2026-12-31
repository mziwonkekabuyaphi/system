// lib/email/send.ts
// The ONE way the app sends a notification email. Server only.
// It records every attempt in email_send_log, and a dedupeKey stops the same email going twice.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isEmailAddress, type EmailEventKey } from "./events"
import { emailIsConfigured, sendViaResend } from "./resend"
import { renderEmail } from "./template"

export interface SendEmailInput {
  tenantId: string
  to: string
  subject: string
  heading: string
  lines: string[]
  button?: { label: string; url: string }
  event: EmailEventKey | "test"
  bookingId?: string
  queueEntryId?: string
  dedupeKey?: string
}

export type SendEmailResult = { ok: true } | { ok: false; skipped: boolean; error: string; duplicate?: boolean }

const mask = (email: string) => email.replace(/^(.{0,2})[^@]*/, "$1***")

/** Never throws, so a failed email can't break a booking or a queue. */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const fail = (error: string, skipped = false): SendEmailResult => ({ ok: false, skipped, error })
  try {
    const to = input.to.trim()
    if (!isEmailAddress(to)) return fail("That isn't a valid email address.", true)
    if (!emailIsConfigured()) return fail("Email sending isn't switched on for this platform yet.", true)

    const db = getSupabaseServerClient()
    const [branding, tenant, settings] = await Promise.all([
      db.from("tenant_branding").select("display_name").eq("tenant_id", input.tenantId).maybeSingle(),
      db.from("tenants").select("name").eq("id", input.tenantId).maybeSingle(),
      db.from("tenant_settings").select("contact_email").eq("tenant_id", input.tenantId).maybeSingle(),
    ])
    const shop = (branding.data?.display_name as string) || (tenant.data?.name as string) || "Your shop"
    const contact = settings.data?.contact_email as string | null | undefined

    const { data: log, error: logError } = await db
      .from("email_send_log")
      .insert({
        tenant_id: input.tenantId,
        event: input.event,
        recipient_hint: mask(to),
        status: "sending",
        booking_id: input.bookingId ?? null,
        queue_entry_id: input.queueEntryId ?? null,
        dedupe_key: input.dedupeKey ?? null,
      })
      .select("id")
      .single()
    if (logError || !log) {
      if (logError?.code === "23505") return { ok: false, skipped: true, duplicate: true, error: "This email was already sent." }
      return fail("Couldn't record the email, so it wasn't sent.")
    }

    const { html, text } = renderEmail({ shop, heading: input.heading, lines: input.lines, button: input.button })
    const result = await sendViaResend({
      fromName: shop,
      to,
      replyTo: isEmailAddress(contact) ? contact : undefined,
      subject: input.subject,
      html,
      text,
      reference: log.id as string,
    })

    await db
      .from("email_send_log")
      .update(result.ok ? { status: "sent", provider_message_id: result.messageId } : { status: "failed", detail: result.error.slice(0, 500) })
      .eq("id", log.id)

    return result.ok ? { ok: true } : fail(result.error)
  } catch (error) {
    console.error("[email] send failed", { tenantId: input.tenantId, error: error instanceof Error ? error.message : String(error) })
    return fail("The email couldn't be sent.")
  }
}
