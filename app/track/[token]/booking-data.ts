// app/track/[token]/booking-data.ts
//
// Server-only loader for the public BOOKING tracker (same route as orders and queue). The token IS the credential: it is matched exactly (32 hex
// chars, 122 random bits) and the service-role client reads this ONE booking plus a few display settings.
// Everything goes through buildBookingTrackingModel before it reaches the page: first name only, no phone numbers.

import { cache } from "react"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { sendsCustomerBookingEmails } from "@/lib/email/customer-email"
import { TRACKING_TOKEN_RE } from "@/lib/services/orders/orders.tracking"
import { buildBookingTrackingModel, type BookingTrackingModel, type BookingTrackingRow } from "@/lib/services/booking.tracking-model"
import { buildGoogleCalendarUrl } from "@/lib/services/shared/calendar-link"
import { formatBookingTicketNumber, DEFAULT_BOOKING_NUMBER_PREFIX } from "@/lib/services/ticket-format"
import { readableOn, safeTimezone, text, waDigits, type TrackingShop } from "./data"

export type BookingTrackingLookup =
  | { status: "ok"; model: BookingTrackingModel; shop: TrackingShop; calendarUrl: string | null; serverNow: string; askEmail: boolean }
  | { status: "not_found" }
  | { status: "error" }

const BOOKING_SELECT = `id, tenant_id, status, start_time, end_time, created_at, reminder_sent_at, customer_confirmed_at,
  ticket_number, booking_reference, customer_id, staff_id, location_id,
  services!bookings_service_id_fkey ( name, price ),
  booking_services ( position, services ( name, price ) )`

const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && v != null ? Number(v) : fallback)

/** One lookup per request (page + metadata share it). */
export const loadBookingTracking = cache(async (token: string): Promise<BookingTrackingLookup> => {
  if (!TRACKING_TOKEN_RE.test(token)) return { status: "not_found" }
  const db = getSupabaseServerClient()
  if (!db) return { status: "error" }

  const { data: booking, error } = await db.from("bookings").select(BOOKING_SELECT).eq("tracking_token", token).maybeSingle()
  if (error) {
    console.error("[track] booking lookup failed:", error.message)
    return { status: "error" }
  }
  if (!booking) return { status: "not_found" }

  const row = booking as unknown as BookingTrackingRow & {
    tenant_id: string
    customer_id: string | null
    staff_id: string | null
    location_id: string | null
    ticket_number: number | null
  }
  const tenantId = row.tenant_id
  const now = new Date()

  const [tenant, branding, settings, bookingSettings, integrations, customer, staff, location] = await Promise.all([
    db.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    db.from("tenant_branding").select("display_name,logo_url,primary_color,remove_powered_by").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_settings").select("timezone,brand_name,currency,contact_phone").eq("tenant_id", tenantId).maybeSingle(),
    db.from("booking_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_whatsapp_integrations").select("display_phone_number,status").eq("tenant_id", tenantId).limit(5),
    row.customer_id ? db.from("tenant_customers").select("full_name, email").eq("tenant_id", tenantId).eq("id", row.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    row.staff_id ? db.from("staff").select("name").eq("tenant_id", tenantId).eq("id", row.staff_id).maybeSingle() : Promise.resolve({ data: null }),
    row.location_id ? db.from("tenant_locations").select("name,address").eq("tenant_id", tenantId).eq("id", row.location_id).maybeSingle() : Promise.resolve({ data: null }),
  ])

  const b = (branding.data ?? {}) as Record<string, unknown>
  const s = (settings.data ?? {}) as Record<string, unknown>
  const bs = (bookingSettings.data ?? {}) as Record<string, unknown>
  const logo = text(b.logo_url)
  const accent = text(b.primary_color)
  const accentOk = accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : null
  const timezone = safeTimezone(s.timezone)
  const shopName = text(b.display_name) ?? text(s.brand_name) ?? text((tenant.data as { name?: string } | null)?.name) ?? "Your booking"

  // The number customers already chat to on WhatsApp first; the shop's contact phone as a fallback.
  const integ = ((integrations.data ?? []) as Array<{ display_phone_number: string | null; status: unknown }>).find((r) => String(r.status) === "active")
  const contactPhone = waDigits(integ?.display_phone_number) ?? waDigits(s.contact_phone)

  const prefix = text(bs.booking_number_prefix) ?? DEFAULT_BOOKING_NUMBER_PREFIX
  const ticketLabel = row.ticket_number == null ? null : formatBookingTicketNumber(row.ticket_number, prefix)

  const model = buildBookingTrackingModel(
    row,
    {
      customerName: text((customer.data as { full_name?: string } | null)?.full_name),
      staffName: text((staff.data as { name?: string } | null)?.name),
      ticketLabel,
      location: location.data ? { name: text((location.data as { name?: string }).name), address: text((location.data as { address?: string }).address) } : null,
    },
    {
      timezone,
      currency: text(s.currency) ?? "ZAR",
      allowCancel: bs.allow_customer_cancel !== false,
      allowReschedule: bs.allow_customer_reschedule !== false,
      cancelWindowMinutes: num(bs.cancellation_window_minutes, 0),
      rescheduleDeadlineMinutes: num(bs.reschedule_deadline_minutes, 0),
    },
    now,
  )

  const calendarUrl = model.calendar
    ? buildGoogleCalendarUrl({
        title: `${model.calendar.serviceNames.join(" + ") || "Appointment"} at ${shopName}`,
        startISO: model.calendar.startISO,
        endISO: model.calendar.endISO,
        details: model.calendar.reference ? `Booking reference: ${model.calendar.reference}` : undefined,
        location: model.location?.address ?? undefined,
      })
    : null

  const onFile = text((customer.data as { email?: string } | null)?.email)
  const askEmail = !!row.customer_id && !!customer.data && !onFile && !model.terminal && (await sendsCustomerBookingEmails(tenantId))

  return {
    status: "ok",
    model,
    askEmail,
    calendarUrl,
    serverNow: now.toISOString(),
    shop: {
      name: shopName,
      logoUrl: logo && /^https:\/\//i.test(logo) ? logo : null,
      accent: accentOk,
      onAccent: readableOn(accentOk),
      showPoweredBy: b.remove_powered_by !== true,
      timezone,
      contactPhone,
    },
  }
})
