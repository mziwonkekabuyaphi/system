// lib/whatsapp/delivery-status-webhook.ts
/**
 * Logs Meta's delivery receipts ("statuses" in the webhook payload): sent, delivered, read, failed.
 *
 * WHY: Meta can accept a send (HTTP 200) and fail the delivery afterwards. Without this, that failure is
 * invisible. A failed receipt is logged with console.error and Meta's error code, so it shows up in Vercel
 * runtime logs as an error. Common codes: 131047 (24-hour window closed), 131026 (undeliverable),
 * 131049 (Meta limited the message), 131042 (payment problem on the WhatsApp Business account),
 * 130472/131030 (recipient not allowed in test mode).
 *
 * Logging only. It never throws, never touches the database and never changes how messages are handled.
 */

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

function maskPhone(value: string | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "")
  return digits.length > 4 ? `***${digits.slice(-4)}` : "***"
}

export function logDeliveryStatuses(payload: unknown): void {
  try {
    const entries = (payload as { entry?: Array<{ changes?: Array<{ value?: { statuses?: MetaStatus[]; metadata?: { phone_number_id?: string } } }> }> })?.entry
    if (!Array.isArray(entries)) return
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
          } else {
            console.log("[wa-status]", base)
          }
        }
      }
    }
  } catch (error) {
    console.error("[wa-status] could not read statuses", error instanceof Error ? error.message : error)
  }
}
