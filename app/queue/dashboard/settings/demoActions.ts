import { useEffect, useSyncExternalStore } from "react"
// Stand-ins for every server action the demo's Settings pages call. Nothing leaves the browser tab:
// no database, uploads or payment provider, and typed-in payment keys are thrown away.
import type { AdminDisplaySettings, AdminKioskSettings, AdminBranding, AdminBusinessHours, AdminClockSettings, AdminLocation, AdminLocationStaff, AdminTenantSettings } from "../../../admin/types"
import type { AdminEmployerDetails } from "../../../admin/payroll-types"
import type { LocationsData } from "../../../admin/locations-actions"
import type { PaymentSettings } from "../../../admin/payments/actions"
import { DEFAULT_PAYMENT_POLICY, type PaymentPolicies, type PaymentPolicy, type PaymentScope } from "../../../admin/payments/policy-types"
import type { AdminMessageSettings } from "../../../admin/types"
import type { AiSettingsDto } from "../../../admin/ai-settings-actions"
import type { WhatsAppTemplateDto } from "../../../admin/whatsapp-template-actions"
import type { SmsSettings } from "../../../admin/settings/sms-actions"
import type { EmailSettings } from "../../../admin/settings/email-actions"
import type { ConnectionPanelData } from "../../../onboarding/whatsapp/actions"
import { SMS_EVENTS, type SmsRules } from "../../../../lib/sms/events"
import type { SmsProvider } from "../../../../lib/sms/providers"
import { EMAIL_EVENTS, type EmailRules } from "../../../../lib/email/events"
import { demoServices, servicesChanged } from "../services"

const hoursSeed = (): AdminBusinessHours =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, isClosed: dayOfWeek === 0, openTime: "09:00", closeTime: dayOfWeek === 6 ? "16:00" : "18:00" }))

function aiSeed(): AiSettingsDto {
  const models = [{ id: "standard", label: "Standard model", inputUsdPer1m: 0.4, outputUsdPer1m: 1.6 }]
  const keyPlaceholder = "demo only, never paste a real key"
  return {
    mode: "managed", enabled: true, provider: "demo", providerLabel: "Demo AI provider", keyHelpUrl: "#", model: "standard", models,
    providers: [{ id: "demo", label: "Demo AI provider", keyHelpUrl: "#", keyPlaceholder, models }],
    keyStatus: "none", keyLast4: null, keySavedAt: null, monthlyLimitZar: 100, warnAtPercent: 80,
    lastError: null, lastErrorAt: null, blockedReason: null, managedMarkupPercent: 0,
    month: { periodStart: new Date().toISOString().slice(0, 8) + "01", requests: 38, errors: 0, inputTokens: 52000, outputTokens: 9000, costZar: 0.6, percentUsed: 0.6 },
    breakdown: [{ purpose: "WhatsApp replies", model: "standard", requests: 38, errors: 0, inputTokens: 52000, outputTokens: 9000, costZar: 0.6 }],
  }
}

function templateSeed(): WhatsAppTemplateDto[] {
  return (
    [
      ["booking_confirmation", "Hi {{1}}, your {{2}} is booked."],
      ["booking_reminder", "Hi {{1}}, a reminder of your {{2}}."],
      ["queue_joined", "Hi {{1}}, you are in the queue with ticket {{2}}."],
      ["queue_almost_turn", "Hi {{1}}, ticket {{2}} is almost up."],
      ["queue_called", "Hi {{1}}, it is your turn. Ticket {{2}}."],
    ] as const
  ).map(([key, body]) => ({ key, metaName: `demo_${key}`, body, variables: ["name", "detail"], exampleValues: ["Sam", "Haircut"], status: "approved" as const, rejectionReason: null, enabled: true }))
}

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
    messages: { aiEnabledDefault: true, bookingConfirmationTemplate: null, bookingReminderTemplate: null, queueJoinedTemplate: null, queueAlmostTurnTemplate: null, queueCalledTemplate: null } as AdminMessageSettings,
    ai: aiSeed(),
    templates: templateSeed(),
    sms: { connected: null, enabled: false, rules: Object.fromEntries(SMS_EVENTS.map((e) => [e.key, "fallback"])) as SmsRules, shopName: "Mzido’s Barbershop", products: { booking: true, queue: true }, recent: [] } as SmsSettings,
    email: { configured: true, testMode: false, contactEmail: "hello@mzido.example", enabled: true, rules: Object.fromEntries(EMAIL_EVENTS.map((e) => [e.key, true])) as EmailRules, products: { booking: true, queue: true }, recent: [] } as EmailSettings,
    widget: { enabled: false, websites: "" },
    next: 2,
  }
}
// Another demo (shisha lounge, or an industry pack) can use the same pages under its own shop name.
let shop: { name: string; email: string; loungeHours?: boolean } | undefined
function fresh() {
  const next = seed()
  if (shop) {
    next.info.contactEmail = shop.email
    next.employer = { ...next.employer, legalName: `${shop.name} (sample)`, tradingName: shop.name }
    next.branding.displayName = shop.name
    next.email.contactEmail = shop.email
    next.sms.shopName = shop.name
    next.locations[0].name = shop.name
    if (shop.loungeHours) {
      next.hours = next.hours.map((d) => ({ ...d, isClosed: false, openTime: "12:00", closeTime: "23:00" }))
    }
  }
  return next
}
let db = fresh()

// Settings > Branding > Dark dashboard. The whole demo listens and repaints when it is saved or reset.
const themeListeners = new Set<() => void>()
const themeChanged = () => themeListeners.forEach((l) => l())
const onTheme = (l: () => void) => {
  themeListeners.add(l)
  return () => void themeListeners.delete(l)
}
const theme = (): "cream" | "dark" => (db.branding.adminTheme === "dark" ? "dark" : "cream")
export function setDemoTheme(next: "cream" | "dark") {
  db.branding = { ...db.branding, adminTheme: next }
  themeChanged()
}
export function useDemoTheme() {
  const now = useSyncExternalStore(onTheme, theme, () => "cream" as const)
  // Pop-ups live outside the page, so <body> carries the theme too, as in the real admin.
  useEffect(() => {
    document.body.dataset.adminTheme = now
    return () => void delete document.body.dataset.adminTheme
  }, [now])
  return now
}
export const resetDemoSettings = () => {
  const chosen = db.branding.adminTheme // Reset keeps the visitor's light or dark choice
  db = fresh()
  db.branding.adminTheme = chosen
  themeChanged()
}
export function setDemoSettingsShop(next?: { name: string; email: string; loungeHours?: boolean }) {
  shop = next
  resetDemoSettings()
}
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
export async function updateBranding(input: Partial<AdminBranding>): Promise<Saved> { db.branding = { ...db.branding, ...input }; themeChanged(); return ok }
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

// Message wording, AI assistant, WhatsApp, SMS, email and booking widget. Nothing is ever sent.
export async function updateMessageSettings(input: AdminMessageSettings): Promise<Saved> { db.messages = { ...input }; return ok }

type Result<T = object> = ({ success: true } & T) | Fail

// AI assistant (a typed key is never read or kept)
export async function getAiSettings(): Promise<Result<{ settings: AiSettingsDto }>> { return { success: true, settings: { ...db.ai } } }
export async function updateAiSettings(input: { enabled: boolean; model: string; monthlyLimitZar: number | null; warnAtPercent: number }): Promise<Result> { db.ai = { ...db.ai, ...input }; return { success: true } }
export async function saveAiKey(_key: string, _provider?: string, _model?: string): Promise<Result> { db.ai = { ...db.ai, mode: "byok", keyStatus: "active", keyLast4: "demo", keySavedAt: new Date().toISOString() }; return { success: true } }
export async function switchToManagedAi(): Promise<Result> { db.ai = { ...db.ai, mode: "managed", keyStatus: "none", keyLast4: null }; return { success: true } }
export async function removeAiKey(): Promise<Result> { return switchToManagedAi() }

// WhatsApp number and templates
export async function getWhatsAppConnectionPanelAction(): Promise<ConnectionPanelData> {
  return {
    success: true, block: null, config: { appId: "", configId: "", graphVersion: "" },
    status: { state: "connected", displayPhone: "+27 00 000 0000", displayPhoneVerified: true, phoneNumberId: null, connectedVia: "embedded_signup", lastError: null, lastErrorAt: null },
  }
}
const template = (key: string, patch: Partial<WhatsAppTemplateDto>): Result<{ template: WhatsAppTemplateDto }> => {
  db.templates = db.templates.map((t) => (t.key === key ? { ...t, ...patch } : t))
  const found = db.templates.find((t) => t.key === key)
  return found ? { success: true, template: found } : fail("Template not found.")
}
export async function loadWhatsAppTemplates(): Promise<Result<{ templates: WhatsAppTemplateDto[]; connected: boolean }>> { return { success: true, templates: db.templates, connected: true } }
export async function seedWhatsAppTemplates(): Promise<Result> { return { success: true } }
export async function saveWhatsAppTemplateBody(key: string, body: string) { return template(key, { body, status: "draft" }) }
export async function submitWhatsAppTemplate(key: string) { return template(key, { status: "pending" }) }
export async function setWhatsAppTemplateEnabled(key: string, enabled: boolean): Promise<Result> { template(key, { enabled }); return { success: true } }
export async function syncWhatsAppTemplateStatuses(): Promise<Result<{ templates: WhatsAppTemplateDto[] }>> {
  db.templates = db.templates.map((t) => (t.status === "pending" ? { ...t, status: "approved" } : t))
  return { success: true, templates: db.templates }
}

// SMS and email: nothing is ever sent
const sent = { ok: true as const, data: undefined }
export async function loadSmsSettings(): Promise<Payment<SmsSettings>> { return { ok: true, data: { ...db.sms } } }
export async function connectSms(provider: SmsProvider, _id: string, _secret: string): Promise<Payment<undefined>> { db.sms.connected = { provider, clientId: "demo", keyHint: "demo", lastError: null }; return sent }
export async function disconnectSms(): Promise<Payment<undefined>> { db.sms.connected = null; db.sms.enabled = false; return sent }
export async function saveSmsSettings(enabled: boolean, rules: SmsRules): Promise<Payment<undefined>> { db.sms.enabled = enabled; db.sms.rules = { ...rules }; return sent }
export async function sendTestSms(_phone: string, _checkOnly: boolean): Promise<Payment<{ segments: number }>> { return { ok: false, error: "This is a demo, so no SMS is sent." } }
export async function loadEmailSettings(): Promise<Payment<EmailSettings>> { return { ok: true, data: { ...db.email } } }
export async function saveEmailSettings(enabled: boolean, rules: EmailRules): Promise<Payment<undefined>> { db.email.enabled = enabled; db.email.rules = { ...rules }; return sent }
export async function sendTestEmail(_address: string): Promise<Payment<undefined>> { return { ok: false, error: "This is a demo, so no email is sent." } }

// Booking widget
export async function getWidget(): Promise<{ ok: true; enabled: boolean; websites: string; snippet: string } | { ok: false; error: string }> {
  return { ok: true as const, ...db.widget, snippet: '<script src="https://example.com/widget.js" data-shop="mzidos-barbershop"></script>' }
}
export async function saveWidget(enabled: boolean, websites: string) {
  db.widget = { enabled, websites }
  return { ok: true as const, message: "Saved." }
}
