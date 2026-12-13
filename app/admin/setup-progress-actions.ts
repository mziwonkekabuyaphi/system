// app/admin/setup-progress-actions.ts
"use server"

/**
 * Counts for the "Getting started" checklists on the Appointments (Booking) and Live Queue pages.
 * Read-only. Head-only count queries scoped by tenant_id (service-role client, so that filter is the guard),
 * and the caller must hold settings.manage (the checklist is only shown to owners / managers).
 * The pages themselves only render when the module is on, so no module check is repeated here.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

export interface BookingSetupProgress {
  /** Weekdays that are open (business_hours rows that are not closed). */
  openDays: number
  services: number
  staff: number
  whatsappConnected: boolean
  bookings: number
  completedBookings: number
  /** Bookings are held until the customer pays by card. */
  paymentRequired: boolean
}

export interface QueueSetupProgress {
  openDays: number
  services: number
  staff: number
  whatsappConnected: boolean
  entries: number
  /** Entries that were called (still being served, or finished). */
  called: number
  served: number
  /** Queue rules: walk-ins must pick a service. When off, adding services is optional. */
  requireServiceSelection: boolean
}

type Result<T> = { ok: true; progress: T } | { ok: false; error: string }

async function gather() {
  const check = await requireTenantPermission("settings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false as const, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  const count = (table: string, extra?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = supabase.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenantId)
    if (extra) q = extra(q)
    return q
  }
  return { ok: true as const, supabase, tenantId, count }
}

export async function loadBookingSetupProgress(): Promise<Result<BookingSetupProgress>> {
  const g = await gather()
  if (!g.ok) return g
  const { supabase, tenantId, count } = g

  const [hours, services, staff, whatsapp, bookings, completed, settings] = await Promise.all([
    count("business_hours", (q) => q.eq("is_closed", false)),
    count("services", (q) => q.eq("active", true)),
    count("staff", (q) => q.eq("active", true)),
    count("tenant_whatsapp_integrations", (q) => q.eq("status", "active")),
    count("bookings"),
    count("bookings", (q) => q.eq("status", "completed")),
    supabase.from("booking_settings").select("require_payment").eq("tenant_id", tenantId).maybeSingle(),
  ])
  const err = [hours, services, staff, whatsapp, bookings, completed, settings].find((r) => r.error)?.error
  if (err) {
    console.error("[setup] loadBookingSetupProgress failed", { tenantId, error: err.message })
    return { ok: false, error: "Couldn't load the checklist." }
  }
  return {
    ok: true,
    progress: {
      openDays: hours.count ?? 0,
      services: services.count ?? 0,
      staff: staff.count ?? 0,
      whatsappConnected: (whatsapp.count ?? 0) > 0,
      bookings: bookings.count ?? 0,
      completedBookings: completed.count ?? 0,
      paymentRequired: (settings.data as { require_payment?: boolean } | null)?.require_payment === true,
    },
  }
}

export async function loadQueueSetupProgress(): Promise<Result<QueueSetupProgress>> {
  const g = await gather()
  if (!g.ok) return g
  const { supabase, tenantId, count } = g

  const [hours, services, staff, whatsapp, entries, called, served, settings] = await Promise.all([
    count("business_hours", (q) => q.eq("is_closed", false)),
    count("services", (q) => q.eq("active", true)),
    count("staff", (q) => q.eq("active", true)),
    count("tenant_whatsapp_integrations", (q) => q.eq("status", "active")),
    count("queue_entries"),
    count("queue_entries", (q) => q.in("status", ["called", "done"])),
    count("queue_entries", (q) => q.eq("status", "done")),
    supabase.from("queue_settings").select("require_service_selection").eq("tenant_id", tenantId).maybeSingle(),
  ])
  const err = [hours, services, staff, whatsapp, entries, called, served, settings].find((r) => r.error)?.error
  if (err) {
    console.error("[setup] loadQueueSetupProgress failed", { tenantId, error: err.message })
    return { ok: false, error: "Couldn't load the checklist." }
  }
  const requireSel = (settings.data as { require_service_selection?: boolean } | null)?.require_service_selection
  return {
    ok: true,
    progress: {
      openDays: hours.count ?? 0,
      services: services.count ?? 0,
      staff: staff.count ?? 0,
      whatsappConnected: (whatsapp.count ?? 0) > 0,
      entries: entries.count ?? 0,
      called: called.count ?? 0,
      served: served.count ?? 0,
      // A missing row behaves like the default (service selection required).
      requireServiceSelection: requireSel !== false,
    },
  }
}
