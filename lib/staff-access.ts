// Server-only: what the person holding a paired staff phone may open right now.
// Asked again on every request, so unticking, unpairing or switching a module off is immediate.
import { isProductEnabled, isTenantModuleEnabled, MODULE_KEYS } from "@/lib/services/plans"
import { findStaffDevice } from "@/lib/staff-devices"
import { STAFF_SCREENS, type StaffScreen } from "@/lib/staff-screen-list"
import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export type StaffAccess = {
  staffId: string
  name: string
  screens: StaffScreen[]
  /** Appointments: everyone's bookings rather than only their own. */
  allAppointments: boolean
}

/** The screens whose module this shop has switched on. */
export async function shopScreens(db: ServerClient, tenantId: string): Promise<StaffScreen[]> {
  const shisha = await isTenantModuleEnabled(db, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false })
  const on: Record<StaffScreen, boolean> = {
    appointments: await isProductEnabled(db, tenantId, "booking"),
    door: await isTenantModuleEnabled(db, tenantId, MODULE_KEYS.lounge, { defaultOn: false, requirePlan: false }),
    queue: await isProductEnabled(db, tenantId, "queue"),
    floor: shisha && (await isModuleEnabled(tenantId, "shisha_pos")),
    counter: shisha,
    boxoffice: (await isModuleEnabled(tenantId, "events")) && (await isModuleEnabled(tenantId, "box_office")),
    gate: await isModuleEnabled(tenantId, "events"),
    checkin: await isProductEnabled(db, tenantId, "booking"),
  }
  return STAFF_SCREENS.map((s) => s.key).filter((key) => on[key])
}

/** Null when this isn't a staff phone (or the shop no longer has Staff Management). */
export async function findStaffAccess(db: ServerClient, tenantId: string): Promise<StaffAccess | null> {
  const device = await findStaffDevice(db, tenantId)
  if (!device || !(await isProductEnabled(db, tenantId, "staff"))) return null
  const { data, error } = await db.from("staff_screen_access").select("*").eq("tenant_id", tenantId).eq("staff_id", device.staffId)
  // Table not there yet: nothing is ticked.
  if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) throw new Error(error.message)
  const ticked = new Set((data ?? []).map((row) => String(row.screen)))
  const allAppointments = (data ?? []).some((row) => row.screen === "appointments" && row.everyone === true)
  return { ...device, screens: (await shopScreens(db, tenantId)).filter((key) => ticked.has(key)), allAppointments }
}

/** The branches this person is assigned to. Empty = not tied to a branch. */
export async function staffBranches(db: ServerClient, tenantId: string, staffId: string): Promise<string[]> {
  const { data, error } = await db.from("staff_locations").select("location_id").eq("tenant_id", tenantId).eq("staff_id", staffId)
  if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) throw new Error(error.message)
  return (data ?? []).map((r) => String(r.location_id))
}
