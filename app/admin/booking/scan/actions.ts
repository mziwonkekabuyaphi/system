"use server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isProductEnabled } from "@/lib/services/plans"

export type ScannedBooking = {
  id: string
  reference: string
  customer: string
  service: string
  staff: string
  when: string
  checkedInAt: string | null
  /** Why this person can't be checked in; null when they can. */
  blocked: string | null
}
type Result = { ok: true; booking: ScannedBooking } | { ok: false; error: string }

const FAILED = "Couldn't check that booking. Try again."

async function scope() {
  const check = await requireTenantPermission("bookings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isProductEnabled(db, tenantId, "booking"))) return { ok: false as const, error: "Booking isn't switched on for this shop." }
  return { ok: true as const, db, tenantId, userId: check.member.userId }
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

export async function findBooking(code: string): Promise<Result> {
  const c = await scope()
  if (!c.ok) return c
  const ref = String(code ?? "").trim()
  if (!/^[A-Za-z0-9-]{3,40}$/.test(ref)) return { ok: false, error: "That isn't a booking ticket." }

  const [found, settings] = await Promise.all([
    c.db
      .from("bookings")
      .select(
        `id, booking_reference, status, start_time, checked_in_at,
         services!bookings_service_id_fkey ( name ), staff ( name ), tenant_customers ( full_name )`,
      )
      .eq("tenant_id", c.tenantId)
      .ilike("booking_reference", ref)
      .maybeSingle(),
    c.db.from("tenant_settings").select("timezone").eq("tenant_id", c.tenantId).maybeSingle(),
  ])
  if (found.error) {
    console.error("[booking-scan] lookup failed:", found.error.message)
    return { ok: false, error: FAILED }
  }
  const b = found.data as any
  if (!b) return { ok: false, error: "No booking matches that code." }

  const timeZone = (settings.data as { timezone?: string } | null)?.timezone || "Africa/Johannesburg"
  const start = new Date(b.start_time)
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d)
  const when = new Intl.DateTimeFormat("en-ZA", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(start)

  const blocked =
    b.status === "cancelled" ? "This booking was cancelled."
    : b.status === "awaiting_payment" ? "Payment hasn't been received yet."
    : b.status === "pending_approval" ? "The shop hasn't approved this booking yet."
    : b.status === "completed" ? "This appointment is already completed."
    : b.checked_in_at ? "Already checked in."
    : day(start) !== day(new Date()) ? "This booking isn't for today."
    : null

  return {
    ok: true,
    booking: {
      id: b.id,
      reference: b.booking_reference,
      customer: one<any>(b.tenant_customers)?.full_name || "Guest",
      service: one<any>(b.services)?.name ?? "",
      staff: one<any>(b.staff)?.name ?? "",
      when,
      checkedInAt: b.checked_in_at,
      blocked,
    },
  }
}

export async function checkInBooking(reference: string): Promise<Result> {
  const found = await findBooking(reference)
  if (!found.ok || found.booking.blocked) return found
  const c = await scope()
  if (!c.ok) return c
  const at = new Date().toISOString()
  // The "is null" filter means two phones scanning together can only check in once.
  const { data, error } = await c.db
    .from("bookings")
    .update({ checked_in_at: at, checked_in_by: c.userId })
    .eq("tenant_id", c.tenantId)
    .eq("id", found.booking.id)
    .eq("status", "confirmed")
    .is("checked_in_at", null)
    .select("id")
  if (error) {
    console.error("[booking-scan] check-in failed:", error.message)
    return { ok: false, error: FAILED }
  }
  if (!data?.length) return findBooking(reference)
  return { ok: true, booking: { ...found.booking, checkedInAt: at } }
}
