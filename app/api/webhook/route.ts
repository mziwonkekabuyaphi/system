// app/api/webhook/route.ts
/**
 * Meta WhatsApp Cloud API webhook (multi-tenant).
 * ---------------------------------------------------
 * Tenant-scoped rewrite of the single-tenant original. The critical new
 * step is TENANT RESOLUTION: every inbound message carries Meta's
 * `phone_number_id` (which WhatsApp Business number it arrived on, parsed
 * by parse-webhook.ts into `message.phoneNumberId`). Before any other
 * processing happens, that's resolved to a tenant via the live
 * `whatsapp_resolve_tenant_id(p_phone_number_id)` Postgres function
 * already deployed on this project (see phase1_whatsapp_tenant_resolution_
 * function migration) — NOT reimplemented here, to avoid two sources of
 * truth for tenant resolution logic.
 *
 * A message that can't be resolved to a tenant (unknown/inactive
 * phone_number_id) is logged and skipped entirely — it is NOT stored,
 * since messages.tenant_id is NOT NULL and there's nothing valid to put
 * there. Still always returns 200 to Meta regardless.
 *
 * Tenant resolution correctly identifies WHICH shop a message belongs to,
 * and every outbound send below now goes through that resolved tenant's
 * OWN WhatsApp credentials (send-message.ts resolves phone_number_id +
 * access token per tenantId via get_tenant_whatsapp_credentials(), not a
 * global env var pair). Two tenants live at once now route correctly to
 * their own numbers.
 */
import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { parseIncomingMessages, type IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import { processIncomingMessage } from "@/lib/whatsapp/reply"
import { sendWhatsAppTextMessage } from "@/lib/whatsapp/send-message"
import { sendActionResult } from "@/lib/whatsapp/send-action-result"
import { storeIncomingMessage, storeOutboundMessage } from "@/lib/whatsapp/store"
import { isAIEnabled, shouldEscalate, escalateToHumanAndNotify } from "@/lib/handover"
import { getSignatureMode, verifyMetaSignature } from "@/lib/whatsapp/verify-signature"
import { handleTemplateStatusUpdates } from "@/lib/whatsapp/template-status-webhook"
import { logDeliveryStatuses } from "@/lib/whatsapp/delivery-status-webhook"
import { prepareVoiceNote } from "@/lib/whatsapp/voice-note"

export const runtime = "nodejs"
// Ticket images are drawn and sent AFTER this webhook has answered Meta (see lib/whatsapp/ticket-image.ts);
// this is how long that background work may run.
export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(request: Request): Promise<NextResponse | Response> {
  const url = new URL(request.url)
  const mode = url.searchParams.get("hub.mode")
  const token = url.searchParams.get("hub.verify_token")
  const challenge = url.searchParams.get("hub.challenge")

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim()

  if (mode === "subscribe" && expectedToken && token === expectedToken && challenge) {
    console.log("[webhook] Verification succeeded")
    return new Response(challenge, { status: 200 })
  }

  console.error("[webhook] Verification failed", { mode, tokenMatches: token === expectedToken })
  return NextResponse.json({ error: "Verification failed" }, { status: 403 })
}

/**
 * Resolves a Meta phone_number_id to an active tenant_id via the platform's
 * own whatsapp_resolve_tenant_id() function. Returns null (never throws)
 * on missing phoneNumberId, an RPC error, or no matching active tenant —
 * every case the caller should treat identically: skip this message.
 */
async function resolveTenantId(phoneNumberId: string | null): Promise<string | null> {
  if (!phoneNumberId) {
    console.error("[webhook] Message carried no phone_number_id, cannot resolve tenant")
    return null
  }

  const { data, error } = await supabase.rpc("whatsapp_resolve_tenant_id", {
    p_phone_number_id: phoneNumberId,
  })

  if (error) {
    console.error("[webhook] whatsapp_resolve_tenant_id RPC failed", { phoneNumberId, error: error.message })
    return null
  }

  if (!data) {
    console.error("[webhook] No active tenant found for phone_number_id", { phoneNumberId })
    return null
  }

  return data as string
}

export async function POST(request: Request): Promise<NextResponse> {
  let payload: unknown

  // ─── SIGNATURE CHECK (added) ───
  // Meta signs the exact bytes it sends, so read the RAW body first and check
  // it before parsing. WHATSAPP_SIGNATURE_MODE decides what a bad signature
  // does: "log" (default) only logs it and carries on exactly as before;
  // "enforce" rejects it with 401. See lib/whatsapp/verify-signature.ts.
  let rawBody: Buffer
  try {
    rawBody = Buffer.from(await request.arrayBuffer())
  } catch (error) {
    console.error("[webhook] Failed to read request body", error)
    return NextResponse.json({ received: true })
  }

  const signatureMode = getSignatureMode()
  const signature = verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"))
  if (signature.ok) {
    console.log("[webhook] Signature OK")
  } else {
    console.error("[webhook] Signature check failed", { mode: signatureMode, reason: signature.reason })
    if (signatureMode === "enforce") {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
  }

  try {
    payload = JSON.parse(rawBody.toString("utf8"))
  } catch (error) {
    console.error("[webhook] Failed to parse request body as JSON", error)
    return NextResponse.json({ received: true })
  }

  // Template approvals/rejections from Meta. Never throws; does not affect message handling below.
  await handleTemplateStatusUpdates(supabase, payload)

  // Delivery receipts (sent / delivered / read / failed). Logs them, and raises/clears the settings-page alert when Meta
  // blocks the whole account (e.g. unpaid balance). Never throws; awaited so the database write isn't cut off.
  await logDeliveryStatuses(supabase, payload)

  const messages = parseIncomingMessages(payload)

  for (const message of messages) {
    // ─── TENANT RESOLUTION ───
    // Must happen before anything else — every subsequent step (storage,
    // handover gate, state, reply, escalation) is scoped to this tenant.
    const tenantId = await resolveTenantId(message.phoneNumberId)
    if (!tenantId) {
      // Cannot store, cannot process, cannot reply — there is nothing
      // valid to scope any of that to. Skip entirely; still 200 to Meta.
      continue
    }

    const stored = await storeIncomingMessage(tenantId, message)
    if (!stored.ok) {
      console.error("[webhook] Failed to store incoming message", {
        tenantId,
        waMessageId: message.waMessageId,
        from: message.from,
        error: stored.error,
      })
    }

    // ─── DUPLICATE DELIVERY ───
    // Meta retries a webhook when it doesn't get a fast 200. The message was
    // already stored (and is being or was processed) on the first delivery,
    // so skip it: no second AI call, no second reply to the customer.
    if (stored.ok && stored.duplicate) {
      console.log("[webhook] Duplicate delivery, skipping", { tenantId, waMessageId: message.waMessageId })
      continue
    }

    // ─── HANDOVER GATE ───
    try {
      const aiEnabled = await isAIEnabled(supabase, tenantId, message.from)
      if (!aiEnabled) {
        console.log("[webhook] Skipping AI — human owns this conversation", { tenantId, from: message.from })
        continue
      }
    } catch (gateError) {
      console.error("[webhook] Handover gate check failed, defaulting to AI ON", {
        tenantId,
        from: message.from,
        error: gateError instanceof Error ? gateError.message : "Unknown error",
      })
    }

    try {
      // ─── VOICE NOTES ───
      // Turn the voice note into text FIRST (download -> transcribe, behind the shop's voice switch), then
      // everything below works exactly as if the customer had typed it. This runs after the duplicate check and
      // the handover gate, so a retried or human-owned message never costs a transcription. It never throws and
      // never escalates: any problem becomes a friendly "please type" reply (see lib/whatsapp/voice-note.ts).
      let incoming: IncomingMessage = message
      if (message.type === "audio") {
        const voice = await prepareVoiceNote({
          supabase,
          tenantId,
          message,
          conversationId: stored.ok ? (stored.conversationId ?? null) : null,
        })

        const sendAndStore = async (text: string) => {
          await sendWhatsAppTextMessage(tenantId, message.from, text)
          if (stored.ok && stored.conversationId) {
            const outboundStore = await storeOutboundMessage(tenantId, stored.conversationId, text, null)
            if (!outboundStore.ok) {
              console.error("[webhook] Failed to store voice reply", { tenantId, waMessageId: message.waMessageId, error: outboundStore.error })
            }
          }
        }

        if (voice.kind === "reply") {
          await sendAndStore(voice.text)
          continue
        }
        incoming = voice.message
        await sendAndStore(voice.echo) // "🎙️ I heard: ..." so the customer can catch a mis-hearing
      }

      const result = await processIncomingMessage(tenantId, incoming)

      const messageText = incoming.type === "text" ? incoming.text : incoming.contentSummary
      const escalate = shouldEscalate({
        userMessage: messageText ?? undefined,
        aiResponse: result.reply,
        intentConfidence: result.intentConfidence,
        unhandled: result.unhandled,
      })

      if (escalate) {
        console.log("[webhook] Escalating to human", {
          tenantId,
          from: message.from,
          intent: result.intent,
          intentConfidence: result.intentConfidence,
          intentReasoning: result.intentReasoning,
          unhandled: result.unhandled,
        })
        const teamPhones = (process.env.TEAM_NOTIFICATION_PHONES ?? "")
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean)

        await escalateToHumanAndNotify(supabase, tenantId, message.from, "ai_low_confidence_or_explicit_request", {
          teamPhones,
          // handover.ts's notifyAgentViaWhatsApp callback is tenant-agnostic
          // by design — bind tenantId here rather than teaching that file
          // about credentials.
          sendWhatsAppTextMessage: (to: string, text: string) => sendWhatsAppTextMessage(tenantId, to, text),
        })

        const handoffText = "I'm looping in a team member to help with this — they'll be with you shortly."
        await sendWhatsAppTextMessage(tenantId, message.from, handoffText)

        if (stored.ok && stored.conversationId) {
          const handoffStore = await storeOutboundMessage(tenantId, stored.conversationId, handoffText, null)
          if (!handoffStore.ok) {
            console.error("[webhook] Failed to store handoff message", {
              tenantId,
              waMessageId: message.waMessageId,
              from: message.from,
              error: handoffStore.error,
            })
          }
        }

        continue
      }

      // Main reply -> media -> follow-ups, in order. Blank messages are skipped
      // inside sendActionResult; every successful send is stored via onSent.
      await sendActionResult(tenantId, message.from, result, {
        onSent: async (summary) => {
          if (!stored.ok || !stored.conversationId) return
          const outboundStore = await storeOutboundMessage(tenantId, stored.conversationId, summary, null)
          if (!outboundStore.ok) {
            console.error("[webhook] Failed to store outbound message", {
              tenantId,
              waMessageId: message.waMessageId,
              from: message.from,
              error: outboundStore.error,
            })
          }
        },
      })
    } catch (error) {
      console.error("[webhook] Error processing message", {
        tenantId,
        waMessageId: message.waMessageId,
        from: message.from,
        error: error instanceof Error ? error.message : "Unknown error",
      })
    }
  }

  return NextResponse.json({ received: true })
}
