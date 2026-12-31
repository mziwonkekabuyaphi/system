// lib/email/booking-emails.ts
// Sends the booking emails that are waiting. Server only; run by /api/cron/booking-emails.
// Booking changes are noted by a database trigger, so WhatsApp, kiosk, website and admin bookings are all covered.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getBookingTrackingLink } from "@/lib/services/booking.tracking"
import { planBookingEmails, type BookingChange, type BookingFacts, type PlannedEmail } from "./booking-plan"
import { cleanEmailRules, isEmailAddress, type EmailRules } from "./events"
import { emailIsConfigured } from "./resend"
import { sendEmail } from "./send"

const BATCH = 25
const STALE_MS = 24 * 60 * 60 * 1000
// Resend's free plan accepts only a couple of requests a second.
const pause = () => new Promise((resolve) => setTimeout(resolve, 600))

type Db = ReturnType<typeof getSupabaseServerClient>

interface Loaded {
  tenantId: string
  status: string
  rules: EmailRules
  facts: BookingFacts
  customerEmail: string | null
  ownerEmail: string | null
}

function formatWhen(iso: string, timeZone: string): string {
  const format = (tz: string) => {
    const date = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso))
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso))
    return `${date} at ${time}`
  }
  try {
    return format(timeZone)
  } catch {
    return format("UTC")
  }
}

/** null = nothing to send (email off, or the booking or shop is gone). */
async function loadBooking(db: Db, bookingId: string): Promise<Loaded | null> {
  const { data: b } = await db
    .from("bookings")
    .select("id, tenant_id, customer_id, service_id, status, start_time, series_id, staff_created, booking_reference")
    .eq("id", bookingId)
    .maybeSingle()
  if (!b) return null
  const tenantId = b.tenant_id as string
  const { data: settings } = await db.from("tenant_email_settings").select("enabled, rules").eq("tenant_id", tenantId).maybeSingle()
  if (settings?.enabled !== true) return null

  const [customer, service, shop] = await Promise.all([
    db.from("tenant_customers").select("full_name, phone, email").eq("id", b.customer_id).maybeSingle(),
    b.service_id ? db.from("services").select("name").eq("id", b.service_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("tenant_settings").select("timezone, contact_email").eq("tenant_id", tenantId).maybeSingle(),
  ])

  let email = (customer.data?.email as string | null) ?? null
  const phone = (customer.data?.phone as string | null) ?? null
  const last9 = (phone ?? "").replace(/\D/g, "").slice(-9)
  if (!isEmailAddress(email) && last9.length === 9) {
    // The kiosk keeps the address with the ticket rather than on the customer.
    const { data: kiosk } = await db
      .from("kiosk_checkin_details")
      .select("email")
      .eq("tenant_id", tenantId)
      .ilike("customer_phone", `%${last9}`)
      .not("email", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    email = (kiosk?.email as string | null) ?? null
  }

  const startTime = b.start_time as string
  const owner = (shop.data?.contact_email as string | null) ?? null
  return {
    tenantId,
    status: b.status as string,
    rules: cleanEmailRules(settings.rules),
    customerEmail: isEmailAddress(email) ? email : null,
    ownerEmail: isEmailAddress(owner) ? owner : null,
    facts: {
      bookingId: b.id as string,
      seriesId: (b.series_id as string | null) ?? null,
      staffCreated: b.staff_created === true,
      startTime,
      when: formatWhen(startTime, (shop.data?.timezone as string) || "UTC"),
      service: (service.data?.name as string | null) ?? null,
      customerName: (customer.data?.full_name as string) || "A customer",
      customerPhone: phone,
      reference: (b.booking_reference as string | null) ?? null,
    },
  }
}

async function deliver(db: Db, booking: Loaded, planned: PlannedEmail): Promise<boolean> {
  const to = planned.to === "owner" ? booking.ownerEmail : booking.customerEmail
  if (!to) return false // no address on file
  const link = planned.manageLink ? await getBookingTrackingLink(db, booking.tenantId, booking.facts.bookingId) : null
  const result = await sendEmail({
    tenantId: booking.tenantId,
    to,
    subject: planned.subject,
    heading: planned.heading,
    lines: planned.lines,
    button: link ? { label: "View or change your booking", url: link } : undefined,
    event: planned.event,
    bookingId: booking.facts.bookingId,
    dedupeKey: planned.dedupeKey,
  })
  await pause()
  return result.ok
}

async function sendChanges(db: Db): Promise<number> {
  // The short delay lets the admin screen mark "the shop did this" before the change is read.
  const { data: waiting, error } = await db
    .from("email_booking_events")
    .select("id")
    .is("processed_at", null)
    .lt("created_at", new Date(Date.now() - 45_000).toISOString())
    .order("id")
    .limit(BATCH)
  if (error) throw new Error(`Couldn't read booking email events: ${error.message}`)
  if (!waiting?.length) return 0

  // Claim them first, so two runs can't send the same one.
  const { data: claimed } = await db
    .from("email_booking_events")
    .update({ processed_at: new Date().toISOString() })
    .in("id", waiting.map((w) => w.id))
    .is("processed_at", null)
    .select("id, booking_id, kind, old_status, new_status, start_time, by_shop, created_at")

  let sent = 0
  for (const row of (claimed ?? []).sort((a, b) => Number(a.id) - Number(b.id))) {
    try {
      if (Date.now() - new Date(row.created_at as string).getTime() > STALE_MS) continue
      const booking = await loadBooking(db, row.booking_id as string)
      // The booking has changed again since: the later event will speak for it.
      if (!booking || booking.status !== row.new_status) continue
      if (row.kind === "moved" && new Date(booking.facts.startTime).getTime() !== new Date(row.start_time as string).getTime()) continue
      const change: BookingChange = {
        id: Number(row.id),
        kind: row.kind as BookingChange["kind"],
        oldStatus: (row.old_status as string | null) ?? null,
        newStatus: row.new_status as string,
        byShop: row.by_shop === true,
      }
      for (const planned of planBookingEmails(change, booking.facts, booking.rules)) {
        if (await deliver(db, booking, planned)) sent++
      }
    } catch (error) {
      console.error("[email] booking event failed", { bookingId: row.booking_id, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return sent
}

/** Follows the shop's existing reminder timing: reminder_sent_at is set when a reminder falls due. */
async function sendReminders(db: Db): Promise<number> {
  const { data: shops } = await db.from("tenant_email_settings").select("tenant_id, rules").eq("enabled", true)
  const tenantIds = (shops ?? []).filter((s) => cleanEmailRules(s.rules).booking_reminder).map((s) => s.tenant_id as string)
  if (!tenantIds.length) return 0
  const { data: due } = await db
    .from("bookings")
    .select("id, start_time")
    .in("tenant_id", tenantIds)
    .eq("status", "confirmed")
    .gt("reminder_sent_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .gt("start_time", new Date().toISOString())
    .limit(100)

  let sent = 0
  for (const row of due ?? []) {
    if (sent >= BATCH) break
    try {
      const dedupeKey = `customer:reminder:${row.id}:${row.start_time}`
      // One try only, whatever its outcome.
      const { count } = await db.from("email_send_log").select("id", { count: "exact", head: true }).eq("dedupe_key", dedupeKey)
      if (count) continue
      const booking = await loadBooking(db, row.id as string)
      if (!booking?.customerEmail) continue
      const f = booking.facts
      const planned: PlannedEmail = {
        to: "customer",
        event: "booking_reminder",
        subject: `Reminder: your booking on ${f.when}`,
        heading: "A reminder of your booking",
        lines: [`Booking: ${f.service ? `${f.service}, ` : ""}${f.when}`],
        manageLink: true,
        dedupeKey,
      }
      if (await deliver(db, booking, planned)) sent++
    } catch (error) {
      console.error("[email] reminder failed", { bookingId: row.id, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return sent
}

export async function processBookingEmails(): Promise<{ changes: number; reminders: number; skipped?: string }> {
  // Leave the events waiting until the key is in place.
  if (!emailIsConfigured()) return { changes: 0, reminders: 0, skipped: "RESEND_API_KEY is not set" }
  const db = getSupabaseServerClient()
  const changes = await sendChanges(db)
  const reminders = await sendReminders(db)
  await db.from("email_booking_events").delete().lt("created_at", new Date(Date.now() - 7 * STALE_MS).toISOString())
  return { changes, reminders }
}
