// lib/sms/send.ts
// The ONE way the app sends an SMS. Server only.
// It records every attempt in sms_send_log, and a dedupeKey stops the same message being paid for twice.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isPlausiblePhoneNumber, normalizePhoneNumber } from "@/lib/utils/phone"
import { sendViaBulkSms } from "./bulksms"
import { sendViaSmsPortal } from "./smsportal"
import { plainSmsText, smsSegments } from "./text"
import type { SmsEventKey } from "./events"

export interface SendSmsInput {
  tenantId: string
  to: string
  text: string
  event: SmsEventKey | "test"
  bookingId?: string
  queueEntryId?: string
  /** e.g. "queue_called:<entry id>". A second send with the same key is skipped. */
  dedupeKey?: string
  /** Checks the account without sending or charging anything. */
  testMode?: boolean
}

export type SendSmsResult = { ok: true; segments: number } | { ok: false; skipped: boolean; error: string; duplicate?: boolean }

/** Never throws, so a failed SMS can't break a booking or a queue. */
export async function sendSms(input: SendSmsInput): Promise<SendSmsResult> {
  const fail = (error: string, skipped = false): SendSmsResult => ({ ok: false, skipped, error })
  try {
    const db = getSupabaseServerClient()
    const text = plainSmsText(input.text)
    if (!text) return fail("The message is empty.", true)
    if (!isPlausiblePhoneNumber(input.to)) return fail("That isn't a valid South African number.", true)
    const to = normalizePhoneNumber(input.to)

    const { data: creds, error: credsError } = await db
      .rpc("get_tenant_sms_account", { p_tenant_id: input.tenantId })
      .maybeSingle<{ provider: string; client_id: string; api_secret: string }>()
    if (credsError) return fail("Couldn't load your SMS account.")
    if (!creds) return fail("No SMS account is connected.", true)

    // An unknown provider must never receive another company's secret.
    const sender = creds.provider === "bulksms" ? sendViaBulkSms : creds.provider === "smsportal" ? sendViaSmsPortal : null
    if (!sender) return fail("This SMS provider isn't supported.")

    const segments = smsSegments(text)
    const { data: log, error: logError } = await db
      .from("sms_send_log")
      .insert({
        tenant_id: input.tenantId,
        event: input.event,
        recipient_hint: to.slice(-4),
        status: "sending",
        segments,
        booking_id: input.bookingId ?? null,
        queue_entry_id: input.queueEntryId ?? null,
        dedupe_key: input.testMode ? null : (input.dedupeKey ?? null),
      })
      .select("id")
      .single()
    if (logError || !log) {
      if (logError?.code === "23505") return { ok: false, skipped: true, duplicate: true, error: "This message was already sent." }
      return fail("Couldn't record the message, so it wasn't sent.")
    }

    const result = await sender(
      { clientId: creds.client_id, apiSecret: creds.api_secret },
      { to, text, reference: log.id as string, testMode: input.testMode },
    )

    await db
      .from("sms_send_log")
      .update(
        result.ok
          ? { status: "sent", provider_message_id: result.messageId, detail: input.testMode ? "check only, nothing sent" : null }
          : { status: "failed", detail: result.error.slice(0, 500) },
      )
      .eq("id", log.id)
    await db
      .from("tenant_sms_integrations")
      .update({ last_error: result.ok ? null : result.error.slice(0, 500), last_error_at: result.ok ? null : new Date().toISOString() })
      .eq("tenant_id", input.tenantId)

    return result.ok ? { ok: true, segments } : fail(result.error)
  } catch (error) {
    console.error("[sms] send failed", { tenantId: input.tenantId, error: error instanceof Error ? error.message : String(error) })
    return fail("The SMS couldn't be sent.")
  }
}
