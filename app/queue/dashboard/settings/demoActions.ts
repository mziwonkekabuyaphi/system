// Stand-ins for every server action the demo's Settings pages call. Nothing leaves the browser tab:
// no database, uploads or payment provider, and typed-in payment keys are thrown away.
import type { AdminDisplaySettings, AdminKioskSettings, AdminBranding, AdminBusinessHours, AdminClockSettings, AdminLocation, AdminLocationStaff, AdminTenantSettings } from "../../../admin/types"
import type { AdminEmployerDetails } from "../../../admin/payroll-types"
import type { LocationsData } from "../../../admin/locations-actions"
import type { PaymentSettings } from "../../../admin/payments/actions"
import { DEFAULT_PAYMENT_POLICY, type PaymentPolicies, type PaymentPolicy, type PaymentScope } from "../../../admin/payments/policy-types"
import { demoServices, servicesChanged } from "../services"

const hoursSeed = (): AdminBusinessHours =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, isClosed: dayOfWeek === 0, openTime: "09:00", closeTime: dayOfWeek === 6 ? "16:00" : "18:00" }))

function seed() {
  return {
    info: { timezone: "Africa/Johannesburg", currency: "ZAR", contactEmail: "hello@mzido.example", contactPhone: "+27 00 000 0000", address: "12 Sample Street, Cape Town" } as AdminTenantSettings,
    hours: hoursSeed(),
    employer: { legalName: "Mzido’s Barbershop (sample)", tradingName: "Mzido’s Barbershop", registrationNumber: null, payeReference: null, uifReference: null, sdlReference: null } as AdminEmployerDetails,
    branding: { displayName: "Mzido’s Barbershop", logoUrl: null, primaryColor: null, secondaryColor: null, removePoweredBy: false, sidebarColor: null, sidebarTextColor: null, accentColor: null, adminTheme: "cream" } as AdminBranding,
    clock: { theme: "dark", backgroundColor: null, tagline: null, title: null, prompt: null, clockedInLabel: null, clockedOutLabel: null, invalidPinText: null } as AdminClockSettings,
    kioskEnabled: true,
    kiosk: { tagline: null, idleRefreshSeconds: 60, confirmationRefreshSeconds: 10, registrationType: "both", choiceLayout: "cards", choiceTitle: null, bookingCardTitle: null, bookingCardSubtitle: null, queueCardTitle: null, queueCardSubtitle: null, serviceScreenTitle: null } as AdminKioskSettings,
    display: { theme: "dark", layout: "rotation", welcomeSeconds: 5, menuBookingsSeconds: 10, queueSeconds: 20, splitSeconds: 15, callAlertSeconds: 8, waitRangeMinutes: 0, showServices: true, showBookings: true, showQueue: true, callAlertEnabled: true, showQueueTicketNumber: true, showQueueService: true, showQueueWaitEstimate: true, showQueueReference: true, showQueueSurname: true, showSplit: false, showQueuePhone: false, showQueueDuration: false, showQueueEmail: false, showQueueCustom: false, backgroundColor: null, tagline: null, menuTitle: null, bookingsTitle: null, queueTitle: null, nowServingLabel: null, waitingLabel: null, waitingEmptyText: null, servingEmptyText: null, bookingsEmptyText: null, walkInBadgeLabel: null, bookingBadgeLabel: null, liveLabel: null, offlineLabel: null, nextUpLabel: null, guestLabel: null, servingTimerLabel: null, waitingTimerLabel: null } as AdminDisplaySettings,
    switches: {} as Record<string, boolean>,
    staff: ["Sipho", "Thandi", "Lwazi"].map((name, i) => ({ id: `staff-${i}`, name, active: true })) as AdminLocationStaff[],
    locations: [
      { id: "loc-1", name: "Main shop", slug: "main", address: "12 Sample Street, Cape Town", phone: "+27 00 000 0000", timezone: null, isDefault: true, archived: false, staffIds: ["staff-0", "staff-1", "staff-2"], hours: null },
    ] as AdminLocation[],
    payment: null as PaymentSettings["active"],
    policies: { booking: DEFAULT_PAYMENT_POLICY, order: DEFAULT_PAYMENT_POLICY } as Record<PaymentScope, PaymentPolicy>,
    next: 2,
  }
}
let db = seed()
export const resetDemoSettings = () => void (db = seed())
export const getDemoSettings = () => db

// Same result shapes as the real actions.
type Fail = { success: false; error: string }
type Saved = { success: true } | Fail
type Payment<T> = { ok: true; data: T } | { ok: false; error: string }
const ok: Saved = { success: true }
const fail = (error: string): Fail => ({ success: false, error })

// Shop details
export async function updateGeneralInfo(input: AdminTenantSettings): Promise<Saved> { db.info = { ...input }; return ok }
export async function updateBusinessHours(days: AdminBusinessHours): Promise<Saved> { db.hours = days.map((d) => ({ ...d })); return ok }
export async function getEmployerDetails(): Promise<{ success: true; details: AdminEmployerDetails } | Fail> { return { success: true as const, details: db.employer } }
export async function updateEmployerDetails(input: AdminEmployerDetails): Promise<Saved> { db.employer = { ...input }; return ok }

// Branding
export async function updateBranding(input: Partial<AdminBranding>): Promise<Saved> { db.branding = { ...db.branding, ...input }; return ok }
export async function uploadLogo(_form: FormData): Promise<{ success: true; logoUrl: string } | Fail> { return fail("Logo uploads are switched off in the demo.") }
export async function removeLogo(): Promise<Saved> { db.branding.logoUrl = null; return ok }

// Kiosk
export async function setKioskEnabled(enabled: boolean): Promise<Saved> { db.kioskEnabled = enabled; return ok }
export async function updateKioskSettings(input: Partial<AdminKioskSettings>): Promise<Saved> {
  const within = (n: number | undefined, min: number, max: number) => n === undefined || (n >= min && n <= max)
  if (!within(input.idleRefreshSeconds, 10, 600)) return fail("Idle refresh must be between 10 and 600 seconds.")
  if (!within(input.confirmationRefreshSeconds, 3, 120)) return fail("Confirmation refresh must be between 3 and 120 seconds.")
  if (input.showPhone === false) return fail("Cellphone number can't be switched off: bookings and the queue identify each customer by their number.")
  db.kiosk = { ...db.kiosk, ...input }
  return ok
}

// Public display
export async function updateDisplaySettings(input: Partial<AdminDisplaySettings>): Promise<Saved> {
  const next = { ...db.display, ...input }
  const limits = [["Welcome slide", next.welcomeSeconds, 2, 30], ["Services and bookings slides", next.menuBookingsSeconds, 3, 120], ["Queue slide", next.queueSeconds, 3, 300], ["Split screen slide", next.splitSeconds, 3, 300], ["Call alert", next.callAlertSeconds, 3, 60]] as const
  for (const [label, value, min, max] of limits) if (!(value >= min && value <= max)) return fail(`${label} duration must be between ${min} and ${max} seconds.`)
  if (next.backgroundColor && !/^#[0-9a-f]{6}$/i.test(next.backgroundColor)) return fail("Background colour must be a hex value like #15110D.")
  db.display = next
  return ok
}

// Staff settings
export async function updateClockSettings(input: AdminClockSettings): Promise<Saved> { db.clock = { ...input }; return ok }
export async function getModuleSwitch(which: string): Promise<{ success: true; enabled: boolean } | Fail> { return { success: true as const, enabled: db.switches[which] ?? true } }
export async function setModuleSwitch(which: string, enabled: boolean): Promise<Saved> { db.switches[which] = enabled; return ok }

// Services
type ServiceResult = { ok: true } | { ok: false; error: string }
const done: ServiceResult = { ok: true }
type ServiceInput = { name: string; price: number; durationMinutes: number }
function check(input: ServiceInput) {
  if (!input.name.trim()) return "Enter a service name."
  if (!(input.price >= 0)) return "Enter a valid price."
  if (!(input.durationMinutes > 0)) return "Enter how many minutes it takes."
  return null
}
export async function addService(input: ServiceInput): Promise<ServiceResult> {
  const error = check(input)
  if (error) return { ok: false, error }
  demoServices.push({ ...input, name: input.name.trim(), id: `service-${db.next++}`, active: true })
  servicesChanged()
  return done
}
export async function updateService(id: string, input: ServiceInput): Promise<ServiceResult> {
  const error = check(input)
  const service = demoServices.find((s) => s.id === id)
  if (error || !service) return { ok: false, error: error ?? "Service not found." }
  Object.assign(service, { ...input, name: input.name.trim() })
  servicesChanged()
  return done
}
export async function toggleServiceActive(id: string, active: boolean): Promise<ServiceResult> {
  const service = demoServices.find((s) => s.id === id)
  if (service) service.active = active
  servicesChanged()
  return done
}
export async function deleteService(id: string): Promise<ServiceResult> {
  const i = demoServices.findIndex((s) => s.id === id)
  if (i >= 0) demoServices.splice(i, 1)
  servicesChanged()
  return done
}

// Locations
type Locations = { success: true; data: LocationsData } | Fail
const locations = (): Locations => ({
  success: true,
  data: { allowed: true, locations: db.locations.map((l) => ({ ...l })), staff: db.staff, shopHours: db.hours },
})
const change = (id: string, patch: Partial<AdminLocation>) => {
  db.locations = db.locations.map((l) => (l.id === id ? { ...l, ...patch } : l))
  return locations()
}
type LocationFields = { name: string; address: string | null; phone: string | null; timezone: string | null }
export async function getLocationsData(): Promise<Locations> { return locations() }
export async function createLocation(input: LocationFields & { staffIds: string[] }): Promise<Locations> {
  if (!input.name.trim()) return fail("Enter a name for the location.")
  const id = `loc-${db.next++}`
  db.locations.push({ ...input, name: input.name.trim(), id, slug: id, isDefault: false, archived: false, hours: null })
  return locations()
}
export async function updateLocation(id: string, input: LocationFields): Promise<Locations> { return change(id, input) }
export async function archiveLocation(id: string): Promise<Locations> { return change(id, { archived: true }) }
export async function restoreLocation(id: string): Promise<Locations> { return change(id, { archived: false }) }
export async function saveLocationHours(id: string, hours: AdminBusinessHours | null): Promise<Locations> { return change(id, { hours }) }
export async function setLocationStaff(id: string, staffIds: string[]): Promise<Locations> { return change(id, { staffIds }) }
export async function setDefaultLocation(id: string): Promise<Locations> {
  db.locations = db.locations.map((l) => ({ ...l, isDefault: l.id === id }))
  return locations()
}

// Payments (pretend Yoco: the keys are never read or kept)
export async function loadPaymentSettings(): Promise<Payment<PaymentSettings>> {
  const data: PaymentSettings = {
    providers: [
      {
        id: "yoco", label: "Yoco", description: "Take card payments into your own Yoco account. This is a demo: any made-up text will do.",
        disconnectNote: "Card payments stop until you connect again.", prerequisite: null,
        fields: [{ name: "secretKey", label: "Secret key", secret: true, placeholder: "demo only, never paste a real key" }],
      },
    ],
    active: db.payment,
    lastError: null,
    refunds: [],
  }
  return { ok: true as const, data }
}
export async function connectProvider(_providerId: string, _fields: Record<string, string>): Promise<Payment<{ mode: "test" | "live"; label: string }>> {
  db.payment = { provider: "yoco", label: "Yoco", mode: "test", keyHint: "demo", lastEventAt: null, webhookSetup: null }
  return { ok: true as const, data: { mode: "test" as const, label: "Yoco" } }
}
export async function disconnectProvider(): Promise<Payment<undefined>> { db.payment = null; return { ok: true as const, data: undefined } }
export async function markRefunded(_id: string): Promise<Payment<undefined>> { return { ok: true as const, data: undefined } }
export async function loadPaymentPolicies(): Promise<Payment<PaymentPolicies>> { return { ok: true as const, data: { ...db.policies, cardConnected: !!db.payment } } }
export async function updatePaymentPolicy(scope: PaymentScope, input: PaymentPolicy): Promise<Payment<PaymentPolicy>> {
  db.policies = { ...db.policies, [scope]: input }
  return { ok: true as const, data: input }
}
