// lib/whatsapp/delivery-status-webhook.ts
/**
 * Handles Meta's delivery receipts ("statuses" in the webhook payload): sent, delivered, read, failed.
 *
 * WHY: Meta can accept a send (HTTP 200) and fail the delivery afterwards. Without this, that failure is
 * invisible. A failed receipt is logged with console.error and Meta's error code, so it shows up in Vercel
 * runtime logs as an error. Common codes: 131047 (24-hour window closed), 131026 (undeliverable),
 * 131049 (Meta limited the message), 131042 (payment problem on the WhatsApp Business account),
 * 130472/131030 (recipient not allowed in test mode).
 *
 * NEW: ACCOUNT-LEVEL ALERT. Some failure codes mean EVERY message from the shop is being blocked, not just
 * one (131042 = unpaid WhatsApp balance, 131031 = account locked). When one arrives, a plain-English warning
 * is saved on the shop's WhatsApp connection (tenant_whatsapp_integrations.last_error), and the WhatsApp
 * settings page shows it in red. It is cleared automatically the next time Meta reports a message as
 * delivered/read. The alert is stored in the database on purpose: it can't be sent over WhatsApp itself,
 * because WhatsApp is exactly what is blocked.
 *
 * It never throws and never changes how messages are handled. Callers must `await` it (serverless functions
 * can stop right after the response, which would cut off the database write).
 */

import type { SupabaseClient } from "@supabase/supabase-js"

interface MetaStatusError {
  code?: number
  title?: string
  message?: string
  error_data?: { details?: string }
}

interface MetaStatus {
  id?: string
  status?: string
  recipient_id?: string
  timestamp?: string
  errors?: MetaStatusError[]
}

/** Every alert this file writes starts with this text; the settings page and the auto-clear both rely on it. */
export const DELIVERY_ALERT_PREFIX = "Delivery blocked"

const ACCOUNT_LEVEL_ALERTS: Record<number, string> = {
  131042:
    `${DELIVERY_ALERT_PREFIX}: customers are NOT receiving your WhatsApp replies because your WhatsApp Business account has an unpaid balance. ` +
    "Open WhatsApp Manager > Billing in Meta Business Suite, pay the balance or fix the payment method, then send a test message.",
  131031:
    `${DELIVERY_ALERT_PREFIX}: Meta has locked your WhatsApp Business account, so customers are NOT receiving your replies. ` +
    "Open Meta Business Suite > Account quality / Business Support Home to see why and how to unlock it.",
}

function maskPhone(value: string | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "")
  return digits.length > 4 ? `***${digits.slice(-4)}` : "***"
}

export async function logDeliveryStatuses(supabase: SupabaseClient, payload: unknown): Promise<void> {
  try {
    const entries = (payload as { entry?: Array<{ changes?: Array<{ value?: { statuses?: MetaStatus[]; metadata?: { phone_number_id?: string } } }> }> })?.entry
    if (!Array.isArray(entries)) return

    // phone_number_id -> alert text (one write per number per webhook call, even if 6 messages failed together)
    const alerts = new Map<string, string>()
    // phone_number_ids that had a successful delivery in this call
    const healthy = new Set<string>()

    for (const entry of entries) {
      for (const change of entry.changes ?? []) {
        const phoneNumberId = change.value?.metadata?.phone_number_id ?? null
        for (const st of change.value?.statuses ?? []) {
          const base = { wamid: st.id ?? null, status: st.status ?? null, to: maskPhone(st.recipient_id), phoneNumberId }
          if (st.status === "failed") {
            console.error("[wa-status] FAILED", {
              ...base,
              errors: (st.errors ?? []).map((e) => ({ code: e.code, title: e.title, message: e.message, details: e.error_data?.details })),
            })
            if (phoneNumberId) {
              for (const e of st.errors ?? []) {
                const alert = e.code !== undefined ? ACCOUNT_LEVEL_ALERTS[e.code] : undefined
                if (alert) alerts.set(phoneNumberId, alert)
              }
            }
          } else {
            console.log("[wa-status]", base)
            if (phoneNumberId && (st.status === "delivered" || st.status === "read")) healthy.add(phoneNumberId)
          }
        }
      }
    }

    // Save alerts. A failure wins over a success in the same call.
    for (const [phoneNumberId, alert] of alerts) {
      const { error } = await supabase
        .from("tenant_whatsapp_integrations")
        .update({ last_error: alert, last_error_at: new Date().toISOString() })
        .eq("phone_number_id", phoneNumberId)
        .eq("status", "active")
      if (error) console.error("[wa-status] couldn't save the delivery alert", { phoneNumberId, error: error.message })
    }

    // Clear an old delivery alert once messages are being delivered again.
    for (const phoneNumberId of healthy) {
      if (alerts.has(phoneNumberId)) continue
      const { error } = await supabase
        .from("tenant_whatsapp_integrations")
        .update({ last_error: null, last_error_at: null })
        .eq("phone_number_id", phoneNumberId)
        .like("last_error", `${DELIVERY_ALERT_PREFIX}%`)
      if (error) console.error("[wa-status] couldn't clear the delivery alert", { phoneNumberId, error: error.message })
    }
  } catch (error) {
    console.error("[wa-status] could not read statuses", error instanceof Error ? error.message : error)
  }
}
