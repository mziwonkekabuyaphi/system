"use server"

// Public actions for the booking widget. Nothing from the browser is trusted: the shop comes from the
// slug, the widget must be switched on, and the time is looked up again before booking.
import { headers } from "next/headers"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getBookableServices } from "@/lib/services/shared/services-catalog"
import { buildDateOptions, createBooking, getAvailableSlots, getBookingServiceMode } from "@/lib/services/booking"
import { updateCustomer } from "@/lib/services/tenant-customer"
import { saveCustomerEmail } from "@/lib/email/customer-email"
import { isEmailAddress } from "@/lib/email/events"
import { isProductEnabled } from "@/lib/services/plans"
import { isPlausiblePhoneNumber } from "@/lib/utils/phone"

async function shop(slug: string) {
  const db = getSupabaseServerClient()
  const { data: tenant } = await db.from("tenants").select("id").eq("slug", String(slug)).eq("status", "active").maybeSingle()
  if (!tenant) throw new Error("closed")
  const id = String(tenant.id)
  const [widget, rules, enabled] = await Promise.all([
    db.from("tenant_widget_settings").select("enabled").eq("tenant_id", id).maybeSingle(),
    db.from("booking_settings").select("require_payment").eq("tenant_id", id).maybeSingle(),
    isProductEnabled(db, id, "booking"),
  ])
  // A failed read must never turn into a free booking.
  if (rules.error || !widget.data?.enabled || !enabled) throw new Error("closed")
  return { db, id, paid: rules.data?.require_payment === true }
}

async function slotsFor(tenantId: string, serviceId: string, date: string) {
  const [services, mode, dates] = await Promise.all([getBookableServices(tenantId), getBookingServiceMode(tenantId), buildDateOptions(tenantId)])
  const service = services.find((s) => s.id === serviceId) ?? null
  if ((!service && (serviceId || mode.requireService)) || !dates.some((d) => d.date === date)) return { service, slots: [] }
  const minutes = service?.durationMinutes ?? mode.defaultDurationMinutes
  return { service, slots: await getAvailableSlots(tenantId, date, minutes) }
}

export async function loadSlots(slug: string, serviceId: string, date: string) {
  try {
    const { id } = await shop(slug)
    return (await slotsFor(id, serviceId, date)).slots
  } catch {
    return []
  }
}

export async function book(slug: string, input: { serviceId: string; date: string; start: string; name: string; phone: string; email?: string; website: string }) {
  const fail = (error: string) => ({ ok: false as const, error })
  try {
    const { db, id, paid } = await shop(slug)
    if (paid) return fail("This shop takes payment when you book, which isn’t available here yet.")
    const name = String(input.name).trim().slice(0, 80)
    const phone = String(input.phone).trim()
    // "website" is a hidden field people never see; only bots fill it in.
    if (input.website || !name || !isPlausiblePhoneNumber(phone)) return fail("Check your name and cellphone number.")
    const email = String(input.email ?? "").trim()
    if (email && !isEmailAddress(email)) return fail("Check your email address, or leave it empty.")

    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown"
    const limits = [
      { p_key: `widget:${id}:ip:${ip}`, p_limit: 5, p_window_seconds: 3600 },
      { p_key: `widget:${id}:phone:${phone.replace(/\D/g, "").slice(-9)}`, p_limit: 3, p_window_seconds: 86400 },
      { p_key: `widget:${id}:all`, p_limit: 60, p_window_seconds: 3600 },
    ]
    for (const limit of limits) {
      const limited = await db.rpc("is_rate_limited", limit)
      if (limited.error || limited.data) return fail("Too many tries. Please try again later.")
      await db.rpc("check_rate_limit", limit)
    }

    const { service, slots } = await slotsFor(id, input.serviceId, input.date)
    const slot = slots.find((s) => s.start === input.start)
    if (!slot) return fail("That time was just taken. Please pick another.")

    // "auto" so that a payment rule switched on a moment ago still holds the time instead of booking free.
    const result = await createBooking(id, { service, extraServices: [], dateISO: input.date, slot, phone, payment: "auto", channel: "kiosk" })
    // Never rename an existing customer from a public form.
    if (!result.customer.name) await updateCustomer(id, phone, { name })
    await saveCustomerEmail(id, { id: result.customer.id }, email)
    if (result.status === "awaiting_payment") return fail("This shop takes payment when you book. Please contact them.")
    return { ok: true as const, reference: result.bookingReference, pending: result.status === "pending_approval", time: slot.label }
  } catch (error) {
    console.error("[widget] booking failed", { slug, error })
    return fail("We couldn’t make that booking. Please contact the shop.")
  }
}
