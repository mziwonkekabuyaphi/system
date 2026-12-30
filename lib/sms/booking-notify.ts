// lib/sms/booking-notify.ts
// Decides whether a booking message goes by WhatsApp, SMS or both, following Settings > SMS Settings. Server only.
//
//   off       WhatsApp only, exactly as before
//   fallback  WhatsApp if the customer messaged the shop in the last 24h and the send works, otherwise SMS
//   both      WhatsApp and SMS
//   sms       SMS only (WhatsApp is used only if the SMS can't go, so the customer still hears something)

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getBookingTrackingLink } from "@/lib/services/booking.tracking"
import { normalizePhoneNumber } from "@/lib/utils/phone"
import { cleanRules, type SmsChannel, type SmsEventKey } from "./events"
import { sendSms } from "./send"

const WINDOW_MS = 23.5 * 60 * 60 * 1000

export interface BookingNotice {
  tenantId: string
  phone: string
  event: Extract<SmsEventKey, `booking_${string}`>
  bookingId?: string
  /** The message WITHOUT the shop name; it is added here. */
  sms: string
  /** Add the customer's booking page link (they can change or cancel there). */
  includeLink?: boolean
  /** Sends the usual WhatsApp message and throws if it fails. null = WhatsApp isn't used for this one. */
  whatsapp: (() => Promise<unknown>) | null
}

/** "off" whenever anything is unclear (not set up, switched off, database file not run), so WhatsApp carries on. */
export async function smsChannelFor(tenantId: string, event: SmsEventKey): Promise<SmsChannel> {
  try {
    const { data, error } = await getSupabaseServerClient()
      .from("tenant_sms_settings")
      .select("enabled, rules")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (error || !data || data.enabled !== true) return "off"
    return cleanRules(data.rules)[event]
  } catch {
    return "off"
  }
}

/** WhatsApp only delivers an ordinary message within 24h of the customer's last one, even when Meta "accepts" it. */
async function inWhatsAppWindow(tenantId: string, phone: string): Promise<boolean> {
  const { data, error } = await getSupabaseServerClient()
    .from("messages")
    .select("created_at")
    .eq("tenant_id", tenantId)
    .eq("direction", "incoming")
    .ilike("sender_phone", `%${normalizePhoneNumber(phone).slice(-9)}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) return false
  return Date.now() - new Date(data.created_at as string).getTime() < WINDOW_MS
}

async function sendBookingSms(notice: BookingNotice): Promise<boolean> {
  try {
    const db = getSupabaseServerClient()
    const [branding, tenant, link] = await Promise.all([
      db.from("tenant_branding").select("display_name").eq("tenant_id", notice.tenantId).maybeSingle(),
      db.from("tenants").select("name").eq("id", notice.tenantId).maybeSingle(),
      notice.includeLink && notice.bookingId ? getBookingTrackingLink(db, notice.tenantId, notice.bookingId) : null,
    ])
    const shop = (branding.data?.display_name as string) || (tenant.data?.name as string) || "Your booking"
    const result = await sendSms({
      tenantId: notice.tenantId,
      to: notice.phone,
      text: `${shop}: ${notice.sms}${link ? ` ${link}` : ""}`,
      event: notice.event,
      bookingId: notice.bookingId,
      dedupeKey: notice.bookingId ? `${notice.event}:${notice.bookingId}` : undefined,
    })
    return result.ok || result.duplicate === true
  } catch (error) {
    console.error("[sms] booking message failed", { tenantId: notice.tenantId, error: error instanceof Error ? error.message : String(error) })
    return false
  }
}

/** Throws only when WhatsApp failed AND no SMS went, so callers log failures the way they always have. */
export async function notifyBooking(notice: BookingNotice): Promise<{ whatsappSent: boolean; smsSent: boolean }> {
  const channel = await smsChannelFor(notice.tenantId, notice.event)
  let whatsappError: unknown = null
  const tryWhatsApp = async (): Promise<boolean> => {
    if (!notice.whatsapp) return false
    try {
      await notice.whatsapp()
      return true
    } catch (error) {
      whatsappError = error
      return false
    }
  }

  let whatsappSent = false
  let smsSent = false
  if (channel === "off") {
    whatsappSent = await tryWhatsApp()
  } else if (channel === "both") {
    whatsappSent = await tryWhatsApp()
    smsSent = await sendBookingSms(notice)
  } else if (channel === "sms" || !notice.whatsapp || !(await inWhatsAppWindow(notice.tenantId, notice.phone))) {
    smsSent = await sendBookingSms(notice)
    if (!smsSent) whatsappSent = await tryWhatsApp()
  } else {
    whatsappSent = await tryWhatsApp()
    if (!whatsappSent) smsSent = await sendBookingSms(notice)
  }

  if (whatsappError && !smsSent) throw whatsappError
  return { whatsappSent, smsSent }
}
