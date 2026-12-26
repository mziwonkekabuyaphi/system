"use server"

// Staff phone appointments (read only). Re-checks on every call: paired phone, active staff member,
// "appointments" ticked, Booking and Staff Management switched on. "Own or all" is read from the
// database, never from the browser.
import { joinServiceLabels } from "@/app/admin/admin-data"
import { addDaysKey, dateKeyInTz, formatDateShort, formatTime, safeTimezone, startOfDayUtc } from "@/app/admin/tz"
import { formatBookingTicketNumber } from "@/lib/services/ticket-format"
import { findStaffAccess, staffBranches } from "@/lib/staff-access"
import { findStaffShop } from "../data"
import type { DayReply, StaffBooking } from "./types"

const one = (v: any) => (Array.isArray(v) ? v[0] : v)

export async function loadStaffDay(slug: string): Promise<DayReply> {
  try {
    const shop = await findStaffShop(String(slug))
    const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
    if (!shop || !staff || !staff.screens.includes("appointments")) {
      return { ok: false, error: "You don't have appointments any more.", signedOut: true }
    }
    const { db, tenantId } = shop
    const everyone = staff.allAppointments

    const [settings, prefix, branches] = await Promise.all([
      db.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle(),
      db.from("booking_settings").select("booking_number_prefix").eq("tenant_id", tenantId).maybeSingle(),
      everyone ? staffBranches(db, tenantId, staff.staffId) : Promise.resolve([] as string[]),
    ])
    const tz = safeTimezone(settings.data?.timezone)
    const today = dateKeyInTz(new Date(), tz)

    let query = db
      .from("bookings")
      .select(
        `id, start_time, end_time, status, checked_in_at, ticket_number, booking_reference,
         services!bookings_service_id_fkey ( name ),
         booking_services ( position, services ( name ) ),
         staff ( name ),
         tenant_customers ( full_name )`,
      )
      .eq("tenant_id", tenantId)
      .in("status", ["confirmed", "awaiting_payment", "pending_approval", "completed"])
      .gte("start_time", startOfDayUtc(today, tz).toISOString())
      .lt("start_time", startOfDayUtc(addDaysKey(today, 1), tz).toISOString())
    // Their own bookings wherever they are; everyone's is limited to their branches.
    if (!everyone) query = query.eq("staff_id", staff.staffId)
    else if (branches.length) query = query.in("location_id", branches)
    const { data, error } = await query.order("start_time", { ascending: true }).limit(500)
    if (error) throw new Error(error.message)

    const ticketPrefix = String(prefix.data?.booking_number_prefix ?? "").trim() || "B"
    const bookings: StaffBooking[] = ((data ?? []) as any[]).map((b) => ({
      id: String(b.id),
      time: formatTime(b.start_time, tz),
      end: formatTime(b.end_time, tz),
      name: one(b.tenant_customers)?.full_name || "No name",
      service: joinServiceLabels(one(b.services)?.name, b.booking_services) ?? "Appointment",
      ticket: b.ticket_number == null ? String(b.booking_reference) : formatBookingTicketNumber(b.ticket_number, ticketPrefix),
      staff: everyone ? one(b.staff)?.name || "Unassigned" : "",
      state:
        b.status === "completed" ? "completed"
        : b.status === "awaiting_payment" ? "unpaid"
        : b.status === "pending_approval" ? "unapproved"
        : b.checked_in_at ? "checked_in"
        : "confirmed",
    }))
    return { ok: true, day: { everyone, date: formatDateShort(today), bookings } }
  } catch (error) {
    console.error("[staff-appointments] load failed:", error)
    return { ok: false, error: "Couldn't load today's bookings." }
  }
}
