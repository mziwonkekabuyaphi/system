// app/admin/settings-actions.ts
"use server"

/**
 * Settings tab actions — General info / Kiosk / Private Label / Booking /
 * Queue / Messages / Business Hours.
 *
 * Same shape as actions.ts and inbox-actions.ts: requireTenantMember() is
 * the auth+membership gate (redirects to /login if there's no session or
 * no active membership — same call page.tsx's layout already makes, and
 * React's cache() means it's free here), then every query still filters by
 * .eq("tenant_id", tenantId) even though we're on the service-role client.
 * Belt and suspenders on purpose, same reasoning as page.tsx: this bypasses
 * RLS entirely, so the manual filter is the only thing standing between a
 * bug and cross-tenant writes.
 *
 * The one rule that matters most here: remove_powered_by can only be switched
 * ON when the tenant's plan includes the 'remove_powered_by' module (today:
 * Business, via plan_modules). That's checked below AND by a DB trigger on
 * tenant_branding (enforce_remove_powered_by_requires_business, which reads
 * the same plan_modules table), so even a direct SQL write or a future admin
 * tool can't bypass it. Plan contents live ONLY in plan_modules -- never
 * hardcode a plan key here.
 *
 * Logo upload writes to the 'branding' Storage bucket (public read, 2MB
 * limit, image/png|jpeg|webp|svg+xml only — enforced by the bucket itself,
 * checked again below so the UI gets a clean error instead of a raw storage
 * error) at a fixed key per tenant (branding/{tenantId}/logo) so re-uploads
 * overwrite in place rather than accumulating orphaned files.
 *
 * updateBookingSettings (UPDATED): now validates every numeric field
 * server-side before writing — mirroring updateKioskSettings' bounds
 * checks below — rather than relying only on the browser's <input min=…>
 * and the database's own CHECK constraints. The DB constraints
 * (queue_lead_time_minutes >= 0, min_notice_minutes >= 0,
 * max_advance_days >= 0, cancellation_window_minutes >= 0) are unchanged
 * and still the final backstop; this is defense in depth, not a
 * replacement for them. max_advance_days = 0 is a supported value
 * ("same-day booking only" — see MIN_MAX_ADVANCE_DAYS below), not an
 * edge case to reject. These five fields are also now genuinely
 * enforced by the booking flow itself — see
 * lib/services/shared/tenant-scheduling.ts, lib/services/booking.ts, and
 * app/admin/actions.ts's cancelBooking() — this action was already
 * correctly reading/writing the one `booking_settings` row per tenant;
 * it just had no validation of its own and nothing downstream read the
 * values back until now.
 *
 * updateBookingSettings' unifyWithQueue is the on/off switch for booking
 * → queue promotion. Previously described in this comment as being
 * driven by an existing `promote_bookings_to_queue()` pg_cron job — a
 * repo-wide search (is_tenant_open_now, promote_bookings_to_queue,
 * pg_cron, cron.schedule) across every file available for inspection
 * found no such job, migration, or scheduler config, so that was
 * evidently describing an intended design that was never built. The real
 * mechanism is now app/api/cron/promote-bookings/route.ts, a plain Route
 * Handler meant to be invoked on a ~1-minute schedule by whatever
 * external scheduler this deploys with (see that file's header for
 * details) — it reads this exact `booking_settings` row per tenant
 * (unify_with_queue, queue_lead_time_minutes), so flipping the toggle
 * here takes effect on its next invocation, no revalidation needed on
 * the Postgres side, only on the Next.js cache below.
 *
 * updateBusinessHours writes business_hours (one row per day, 0=Sunday..
 * 6=Saturday). These rows are read directly by
 * lib/services/shared/tenant-scheduling.ts's getBusinessHoursForDate(),
 * which lib/services/booking.ts now uses for every availability
 * calculation and booking-creation check — so this form is the real
 * control for what can be booked, not just a label. is_closed=true
 * requires open/close to be null; open<close is enforced by a DB check
 * constraint, validated here first so the error reads cleanly instead of
 * as a raw Postgres message.
 *
 * updateKioskSettings (tagline / idle-refresh / confirmation-refresh /
 * registration-type / screen wording) all live on tenant_branding too (see
 * migration_kiosk_settings.sql and migration_kiosk_wording.sql), read
 * straight back out by app/kiosk/[slug]/page.tsx and handed to KioskApp as
 * props. Bounds on the two timing fields are validated here to match the
 * DB check constraints (idle: 10-600s, confirmation: 3-120s) so a bad
 * value fails with a clean message instead of a raw Postgres constraint
 * error. registrationType is plan-agnostic — unlike remove_powered_by, any
 * tenant can lock their kiosk to booking-only or queue-only regardless of
 * plan.
 *
 * Screen wording (choiceTitle / bookingCardTitle / bookingCardSubtitle /
 * queueCardTitle / queueCardSubtitle / serviceScreenTitle) is the
 * multi-tenant customization layer for copy that used to be hardcoded in
 * components/kiosk/KioskApp.tsx — every tenant can now rename "Book a
 * time" / "Join the queue" / "What are you here for?" (and their
 * subtitles) to match their own business without a code change. Length-
 * capped, not content-validated: this is free-text a tenant controls for
 * their own kiosk, same trust level as tagline. An empty string is
 * normalized to null here so the kiosk route's fallback logic only has
 * one "unset" value to check.
 *
 * registrationType is typed as AdminKioskRegistrationType from ./types,
 * NOT re-imported from app/kiosk/[slug]/page.tsx — this file is
 * "use server" and shouldn't pull in a route's page module (even for a
 * type-only import) just to borrow a string union.
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { getCardOption } from "@/lib/payments/card"
import {
  tenantHasModule,
  isProductEnabled,
  isProductNotEnabledError,
  PRODUCT_NOT_ENABLED,
  MODULE_KEYS,
  type ProductKey,
} from "@/lib/services/plans"
import { detailsFieldsFrom, detailsFieldsProblem } from "@/lib/kiosk/detailsFields"
import type { AdminClockSettings, AdminKioskRegistrationType, AdminQueuePriorityMode } from "./types"
import type { AdminEmployerDetails } from "./payroll-types"

type ActionResult = { success: true } | { success: false; error: string }
type LogoActionResult = { success: true; logoUrl: string } | { success: false; error: string }

const LOGO_BUCKET = "branding"
const MAX_LOGO_BYTES = 2 * 1024 * 1024 // keep in sync with the bucket's file_size_limit
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]

const MIN_IDLE_REFRESH_SECONDS = 10
const MAX_IDLE_REFRESH_SECONDS = 600
const MIN_CONFIRMATION_REFRESH_SECONDS = 3
const MAX_CONFIRMATION_REFRESH_SECONDS = 120

// Kiosk wording bounds — generous enough for translated copy (which often
// runs longer than English) while keeping the choice screen's two cards
// from overflowing a touch layout designed around ~1-2 short lines each.
const MAX_CHOICE_TITLE_LENGTH = 80
const MAX_CARD_TITLE_LENGTH = 40
const MAX_CARD_SUBTITLE_LENGTH = 100
const MAX_SERVICE_SCREEN_TITLE_LENGTH = 80
const MAX_SERVICE_HINT_LENGTH = 100
// Later screens in the kiosk flow (must match the maxLength on the inputs in
// app/admin/panels/KioskPanels.tsx).
const MAX_DATE_SCREEN_TITLE_LENGTH = 80
const MAX_TIME_SCREEN_TITLE_LENGTH = 40
const MAX_DETAILS_SCREEN_TITLE_LENGTH = 80
const MAX_TICKET_EYEBROW_LENGTH = 30
// The kiosk WhatsApp tick box wording (kiosk_whatsapp_optin_label). Same limit as the DB check.
const MAX_WHATSAPP_OPTIN_LABEL_LENGTH = 80
// The custom question on the details screen (kiosk_custom_label). Same limit as the DB check.
const MAX_CUSTOM_FIELD_LABEL_LENGTH = 40
const VALID_REGISTRATION_TYPES: AdminKioskRegistrationType[] = ["booking", "queue", "both"]

// Mirrors booking_settings' own CHECK constraints — validated here too so
// a bad value fails with a clean message instead of a raw Postgres
// constraint error (same reasoning as the kiosk bounds above).
//
// MIN_MAX_ADVANCE_DAYS = 0, not 1: the DB constraint is
// `max_advance_days >= 0` (see booking_settings_max_advance_days_check),
// and 0 is a real, supported value — "same-day booking only", where the
// kiosk/booking flow skips the date picker and goes straight to today's
// available times. This constant previously said 1, silently rejecting
// that value here even though both the DB and the Settings UI (its
// min={0} input and "Set to 0 for same-day booking only" hint) already
// expected 0 to work.
const MIN_QUEUE_LEAD_TIME_MINUTES = 0
const MIN_NOTICE_MINUTES_FLOOR = 0
const MIN_MAX_ADVANCE_DAYS = 0
const MIN_CANCELLATION_WINDOW_MINUTES = 0
// Mirrors booking_settings_default_duration_minutes_check (5-480) and
// max_dates_offered's own check (1-14).
const MIN_BOOKING_DEFAULT_DURATION_MINUTES = 5
const MAX_BOOKING_DEFAULT_DURATION_MINUTES = 480
const MIN_DATES_OFFERED = 1
const MAX_DATES_OFFERED = 14
const VALID_QUEUE_PRIORITY_MODES: AdminQueuePriorityMode[] = ["fifo", "priority", "hybrid"]

// Mirrors booking_settings_reminder_lead_minutes_check (30 minutes to 24 hours).
// Below 30 a reminder lands too close to the start to be useful; above 24h it
// would go out before most customers have even planned their day.
const MIN_REMINDER_LEAD_MINUTES = 30
const MAX_REMINDER_LEAD_MINUTES = 1440

// Mirrors queue_settings.ticket_number_prefix's own CHECK constraint
// (char_length BETWEEN 1 AND 4) — validated here too for a clean error
// message rather than a raw Postgres constraint violation.
const MIN_TICKET_NUMBER_PREFIX_LENGTH = 1
const MAX_TICKET_NUMBER_PREFIX_LENGTH = 4

// Mirrors booking_settings.max_services_per_booking and
// queue_settings.max_services_per_queue_entry CHECK constraints (1-5).
// 1 = single service (the original behaviour). Booking and Queue are
// separate settings on purpose: a shop may let customers book a cut + beard
// trim but keep walk-ins to one service per ticket, or the reverse.
const MIN_SERVICES_PER_VISIT = 1
const MAX_SERVICES_PER_VISIT = 5

function isValidServicesPerVisit(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_SERVICES_PER_VISIT && value <= MAX_SERVICES_PER_VISIT
}

// Mirrors tenant_branding's own display_* CHECK constraints — validated
// here too, same reasoning as every other bounds check in this file.
const MIN_DISPLAY_WELCOME_SECONDS = 2
const MAX_DISPLAY_WELCOME_SECONDS = 30
const MIN_DISPLAY_MENU_BOOKINGS_SECONDS = 3
const MAX_DISPLAY_MENU_BOOKINGS_SECONDS = 120
const MIN_DISPLAY_QUEUE_SECONDS = 3
const MAX_DISPLAY_QUEUE_SECONDS = 300
const MIN_DISPLAY_SPLIT_SECONDS = 3
const MAX_DISPLAY_SPLIT_SECONDS = 300
const MIN_DISPLAY_CALL_ALERT_SECONDS = 3
const MAX_DISPLAY_CALL_ALERT_SECONDS = 60
// Wait-estimate range on the TV (tenant_branding.display_queue_wait_range_minutes).
const MIN_DISPLAY_WAIT_RANGE_MINUTES = 0
const MAX_DISPLAY_WAIT_RANGE_MINUTES = 30
const MAX_DISPLAY_TITLE_LENGTH = 60
const MAX_DISPLAY_LABEL_LENGTH = 40
const MAX_DISPLAY_TAGLINE_LENGTH = 80
const MAX_DISPLAY_EMPTY_TEXT_LENGTH = 100
const MAX_DISPLAY_BADGE_LENGTH = 20

// Staff clock-in pad wording bounds (tenant_branding.clock_* columns, see
// migration_clock_settings.sql). Kept short: the pad is a phone/tablet layout.
const MAX_CLOCK_TITLE_LENGTH = 60
const MAX_CLOCK_PROMPT_LENGTH = 80
const MAX_CLOCK_LABEL_LENGTH = 40
const MAX_CLOCK_TAGLINE_LENGTH = 80
const MAX_CLOCK_INVALID_PIN_LENGTH = 100

async function tenantContext() {
  const { tenantId, roleKey } = await requireTenantMember()
  // tenant_staff has no settings.manage permission; this file uses the
  // service-role client which bypasses RLS entirely, so this role check
  // is the only thing preventing tenant_staff from writing to settings
  // tables.
  if (roleKey !== "tenant_owner") {
    throw new Error("Not authorized")
  }
  const supabase = getSupabaseServerClient()
  if (!supabase) throw new Error("Admin isn't configured")
  return { supabase, tenantId }
}

const PRODUCT_LABELS: Record<ProductKey, string> = { booking: "Booking", queue: "Queue", shisha: "Shisha", staff: "Staff Management" }

/** Module guard for settings saves. Hiding a panel in the UI is not enough (a stale
 *  tab or a forged request can still call the action), so each save for a
 *  module-specific panel calls this. Passes when ANY of `keys` is switched on
 *  (tenant_modules via isProductEnabled); otherwise throws PRODUCT_NOT_ENABLED:<keys>,
 *  which actionError() turns into a friendly message. Fails closed. */
async function requireAnyProduct(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  keys: ProductKey[],
): Promise<void> {
  for (const key of keys) {
    if (await isProductEnabled(supabase, tenantId, key)) return
  }
  throw new Error(`${PRODUCT_NOT_ENABLED}:${keys.join("|")}`)
}

/** Message for a failed action: friendly text for PRODUCT_NOT_ENABLED, the raw message otherwise. */
function actionError(err: unknown): string {
  if (isProductNotEnabledError(err)) {
    const keys = (err as Error).message.slice(PRODUCT_NOT_ENABLED.length + 1).split("|") as ProductKey[]
    return `${keys.map((k) => PRODUCT_LABELS[k] ?? k).join(" or ")} isn't switched on for your shop.`
  }
  return (err as Error).message
}

// ---------------------------------------------------------------------------
// General info — tenant_settings
// ---------------------------------------------------------------------------
export async function updateGeneralInfo(input: {
  timezone: string
  currency: string
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
}): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()

    const { error } = await supabase
      .from("tenant_settings")
      .update({
        timezone: input.timezone,
        currency: input.currency,
        contact_email: input.contactEmail,
        contact_phone: input.contactPhone,
        address: input.address,
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Employer details — tenant_employer_details (printed on payslips)
//
// Gated on the settings.manage PERMISSION (checked against the signed-in
// user's own session, like every payroll action in actions.ts) rather than
// the tenant_owner role check tenantContext() uses above, so it matches the
// RLS policy on the table. Address / phone / email on the payslip come from
// tenant_settings (Shop details), not from here.
// ---------------------------------------------------------------------------
const MAX_EMPLOYER_FIELD_LENGTH = 120

async function employerContext() {
  const check = await requireTenantPermission("settings.manage")
  if (!check.ok) throw new Error(check.error)
  const supabase = getSupabaseServerClient()
  if (!supabase) throw new Error("Admin isn't configured")
  return { supabase, tenantId: check.member.tenantId }
}

export async function getEmployerDetails(): Promise<
  { success: true; details: AdminEmployerDetails } | { success: false; error: string }
> {
  try {
    const { supabase, tenantId } = await employerContext()
    const { data, error } = await supabase
      .from("tenant_employer_details")
      .select("legal_name, trading_name, registration_number, paye_reference, uif_reference, sdl_reference")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (error) return { success: false, error: error.message }
    return {
      success: true,
      details: {
        legalName: data?.legal_name ?? null,
        tradingName: data?.trading_name ?? null,
        registrationNumber: data?.registration_number ?? null,
        payeReference: data?.paye_reference ?? null,
        uifReference: data?.uif_reference ?? null,
        sdlReference: data?.sdl_reference ?? null,
      },
    }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

export async function updateEmployerDetails(input: AdminEmployerDetails): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await employerContext()

    const fields: Array<[keyof AdminEmployerDetails, string]> = [
      ["legalName", "Legal name"],
      ["tradingName", "Trading name"],
      ["registrationNumber", "Registration number"],
      ["payeReference", "PAYE reference"],
      ["uifReference", "UIF reference"],
      ["sdlReference", "SDL reference"],
    ]
    const clean: Record<string, string | null> = {}
    for (const [key, label] of fields) {
      const raw = input?.[key]
      if (raw !== null && raw !== undefined && typeof raw !== "string") return { success: false, error: "Invalid input." }
      const v = (raw ?? "").trim()
      if (v.length > MAX_EMPLOYER_FIELD_LENGTH) {
        return { success: false, error: `${label} must be ${MAX_EMPLOYER_FIELD_LENGTH} characters or fewer.` }
      }
      clean[key] = v || null
    }

    const { error } = await supabase.from("tenant_employer_details").upsert(
      [
        {
          tenant_id: tenantId,
          legal_name: clean.legalName,
          trading_name: clean.tradingName,
          registration_number: clean.registrationNumber,
          paye_reference: clean.payeReference,
          uif_reference: clean.uifReference,
          sdl_reference: clean.sdlReference,
        },
      ],
      { onConflict: "tenant_id" },
    )
    if (error) return { success: false, error: error.message }

    // Same audit trail as the payroll actions; says only that it changed,
    // never the reference numbers themselves.
    const { userId } = await requireTenantMember()
    await supabase.from("staff_activity_logs").insert([
      {
        tenant_id: tenantId,
        staff_id: null,
        actor_profile_id: userId,
        category: "payroll",
        action: "Updated employer details",
      },
    ])

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Kiosk toggle — tenant_modules (module key: 'kiosk')
// ---------------------------------------------------------------------------
export async function setKioskEnabled(enabled: boolean): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()
    await requireAnyProduct(supabase, tenantId, ["booking", "queue"])

    const { data: kioskModule, error: moduleLookupError } = await supabase
      .from("modules")
      .select("id")
      .eq("key", "kiosk")
      .single()

    if (moduleLookupError || !kioskModule) {
      return { success: false, error: "Kiosk module is not registered" }
    }

    // Turning the kiosk OFF is always allowed; turning it ON requires the
    // plan to include it. (The kiosk page and actions re-check this on
    // every request, so this is for a clear message, not the only gate.)
    if (enabled) {
      let allowed = false
      try {
        allowed = await tenantHasModule(supabase, tenantId, MODULE_KEYS.kiosk)
      } catch {
        return { success: false, error: "Could not verify plan" }
      }
      if (!allowed) {
        return { success: false, error: "The self-service kiosk isn't included in your current plan. Upgrade to enable it." }
      }
    }

    // upsert, not update: a tenant has no tenant_modules row for a module
    // until something creates one, and .update() on a missing row changes
    // nothing while still reporting success.
    const { error } = await supabase.from("tenant_modules").upsert(
      {
        tenant_id: tenantId,
        module_id: kioskModule.id,
        enabled,
        enabled_at: enabled ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,module_id" },
    )

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Public display + Staff clock-in on/off switches — tenant_modules
// (module keys: 'display' and 'staff_clock_in'). Unlike the kiosk these are
// NOT plan-gated: it is purely the owner's own on/off switch, and no row
// means "never touched" = ON so existing shops are unaffected.
// ---------------------------------------------------------------------------
const SWITCHABLE_MODULES = { display: "display", clock: "staff_clock_in" } as const
type SwitchableModule = keyof typeof SWITCHABLE_MODULES

function isSwitchable(which: string): which is SwitchableModule {
  return Object.prototype.hasOwnProperty.call(SWITCHABLE_MODULES, which)
}

export async function getModuleSwitch(
  which: SwitchableModule,
): Promise<{ success: true; enabled: boolean } | { success: false; error: string }> {
  try {
    if (!isSwitchable(which)) return { success: false, error: "Unknown module" }
    const { supabase, tenantId } = await tenantContext()

    const { data: moduleRow } = await supabase
      .from("modules")
      .select("id")
      .eq("key", SWITCHABLE_MODULES[which])
      .maybeSingle()
    // Module not registered yet -> nobody has ever switched it, so it is on.
    if (!moduleRow) return { success: true, enabled: true }

    const { data: row, error } = await supabase
      .from("tenant_modules")
      .select("enabled")
      .eq("tenant_id", tenantId)
      .eq("module_id", moduleRow.id)
      .maybeSingle()

    if (error) return { success: false, error: error.message }
    return { success: true, enabled: row ? row.enabled === true : true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

export async function setModuleSwitch(which: SwitchableModule, enabled: boolean): Promise<ActionResult> {
  try {
    if (!isSwitchable(which)) return { success: false, error: "Unknown module" }
    const { supabase, tenantId } = await tenantContext()
    if (which === "display") await requireAnyProduct(supabase, tenantId, ["booking", "queue"])

    const { data: moduleRow, error: moduleLookupError } = await supabase
      .from("modules")
      .select("id")
      .eq("key", SWITCHABLE_MODULES[which])
      .maybeSingle()

    if (moduleLookupError || !moduleRow) {
      return {
        success: false,
        error: "This switch isn't set up in the database yet. Run the SQL file that came with this update first.",
      }
    }

    const { error } = await supabase.from("tenant_modules").upsert(
      {
        tenant_id: tenantId,
        module_id: moduleRow.id,
        enabled,
        enabled_at: enabled ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,module_id" },
    )

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Branding + Private Label — tenant_branding
// ---------------------------------------------------------------------------
export async function updateBranding(input: {
  displayName: string | null
  primaryColor: string | null
  secondaryColor: string | null
  removePoweredBy: boolean
  /** Admin sidebar colours (hex). Omitting a key leaves the stored value
   *  untouched; null/"" clears it back to the built-in look. */
  sidebarColor?: string | null
  sidebarTextColor?: string | null
  accentColor?: string | null
  /** 'cream' (default) or 'dark'. Omitting leaves it as is. Free on every plan. */
  adminTheme?: "cream" | "dark"
}): Promise<ActionResult> {
  try {
    if (input.adminTheme !== undefined && input.adminTheme !== "cream" && input.adminTheme !== "dark") {
      return { success: false, error: "Unknown dashboard look." }
    }
    for (const [label, value] of [
      ["Sidebar colour", input.sidebarColor],
      ["Sidebar text colour", input.sidebarTextColor],
      ["Active item colour", input.accentColor],
    ] as const) {
      if (value && !/^#[0-9A-Fa-f]{6}$/.test(value)) {
        return { success: false, error: `${label} must be a hex value like #1F3A5F.` }
      }
    }

    const { supabase, tenantId } = await tenantContext()

    if (input.removePoweredBy) {
      let allowed = false
      try {
        allowed = await tenantHasModule(supabase, tenantId, MODULE_KEYS.removePoweredBy)
      } catch {
        return { success: false, error: "Could not verify plan" }
      }

      if (!allowed) {
        return {
          success: false,
          error: 'Removing "Powered by" requires the Business plan. Upgrade to enable this.',
        }
      }
    }

    // Custom brand colours (and the logo, see uploadLogo) need the
    // 'branding' module. Display name stays free on every plan. Without the
    // module, colours may be SAVED UNCHANGED (the form always re-sends the
    // current values) but not changed -- and we never write the colour
    // columns at all, so a tampered request can't slip a new colour through.
    let canCustomizeBranding = false
    try {
      canCustomizeBranding = await tenantHasModule(supabase, tenantId, MODULE_KEYS.branding)
    } catch {
      return { success: false, error: "Could not verify plan" }
    }

    const updates: Record<string, unknown> = {
      display_name: input.displayName,
      remove_powered_by: input.removePoweredBy,
      updated_at: new Date().toISOString(),
    }
    if (input.adminTheme !== undefined) updates.admin_theme = input.adminTheme

    if (canCustomizeBranding) {
      updates.primary_color = input.primaryColor
      updates.secondary_color = input.secondaryColor
      if (input.sidebarColor !== undefined) updates.admin_sidebar_color = input.sidebarColor || null
      if (input.sidebarTextColor !== undefined) updates.admin_sidebar_text_color = input.sidebarTextColor || null
      if (input.accentColor !== undefined) updates.admin_accent_color = input.accentColor || null
    } else {
      const { data: current } = await supabase
        .from("tenant_branding")
        .select("primary_color, secondary_color, admin_sidebar_color, admin_sidebar_text_color, admin_accent_color")
        .eq("tenant_id", tenantId)
        .maybeSingle()

      const norm = (v: string | null | undefined) => (v ?? "").toLowerCase()
      // Sidebar colours: without the module a tenant may only clear them or
      // re-send what is stored, never set a new one.
      const sidebarChanged = (sent: string | null | undefined, stored: string | null | undefined) =>
        !!sent && norm(sent) !== norm(stored)
      if (
        norm(input.primaryColor) !== norm(current?.primary_color) ||
        norm(input.secondaryColor) !== norm(current?.secondary_color) ||
        sidebarChanged(input.sidebarColor, current?.admin_sidebar_color) ||
        sidebarChanged(input.sidebarTextColor, current?.admin_sidebar_text_color) ||
        sidebarChanged(input.accentColor, current?.admin_accent_color)
      ) {
        return {
          success: false,
          error: "Custom brand colours aren't included in your current plan. Upgrade to change them.",
        }
      }
    }

    const { error } = await supabase.from("tenant_branding").update(updates).eq("tenant_id", tenantId)

    if (error) {
      if (error.message.includes("remove_powered_by can only be enabled")) {
        return {
          success: false,
          error: 'Removing "Powered by" requires the Business plan. Upgrade to enable this.',
        }
      }
      return { success: false, error: error.message }
    }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

/** The header's light / dark switch. Writes only the look, so nothing else in Branding is touched. */
export async function updateAdminTheme(theme: "cream" | "dark"): Promise<ActionResult> {
  try {
    if (theme !== "cream" && theme !== "dark") return { success: false, error: "Unknown dashboard look." }
    const { supabase, tenantId } = await tenantContext()
    const { error } = await supabase
      .from("tenant_branding")
      .update({ admin_theme: theme, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
    if (error) return { success: false, error: error.message }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Kiosk behavior settings — tenant_branding
// ---------------------------------------------------------------------------
export async function updateKioskSettings(input: {
  tagline: string | null
  idleRefreshSeconds: number
  confirmationRefreshSeconds: number
  registrationType: AdminKioskRegistrationType
  /** First-screen look. OMITTING leaves the stored value untouched. */
  choiceLayout?: "cards" | "rows" | "split"
  // Screen wording — every field optional/nullable. Omitting a key (or
  // sending null/"") clears the override and the kiosk falls back to its
  // hardcoded default, same posture as tagline above.
  choiceTitle?: string | null
  bookingCardTitle?: string | null
  bookingCardSubtitle?: string | null
  queueCardTitle?: string | null
  queueCardSubtitle?: string | null
  /** Heading on the service-picker screen. Optional/nullable, same
   *  clear-to-default posture as the choice-screen wording above. */
  serviceScreenTitle?: string | null
  serviceHint?: string | null
  /** Later kiosk screens. Unlike the fields above, OMITTING one of these
   *  leaves the stored value untouched (so an older caller can't wipe it);
   *  sending null/"" clears it back to the default. */
  dateScreenTitle?: string | null
  timeScreenTitle?: string | null
  detailsScreenTitle?: string | null
  ticketBookingEyebrow?: string | null
  ticketQueueEyebrow?: string | null
  /** Details-screen fields (see lib/kiosk/detailsFields.ts). Like the screens above,
   *  OMITTING one leaves the stored value untouched. */
  showName?: boolean
  showSurname?: boolean
  showPhone?: boolean
  showEmail?: boolean
  emailRequired?: boolean
  showCustom?: boolean
  customLabel?: string | null
  customRequired?: boolean
  /** Show the "Send me WhatsApp updates" tick box on the kiosk. OMITTING leaves it untouched. */
  showWhatsAppOptIn?: boolean
  /** Wording next to the tick box. OMITTING leaves it untouched; null/"" resets it to the default. */
  whatsAppOptInLabel?: string | null
}): Promise<ActionResult> {
  try {
    // Bookings and the queue identify every customer by their cellphone number (and the
    // "already in the queue" checks work off it), so it can't be switched off yet.
    if (input.showPhone === false) {
      return {
        success: false,
        error: "Cellphone number can't be switched off yet: bookings and the queue identify each customer by their number.",
      }
    }
    if (input.customLabel && input.customLabel.trim().length > MAX_CUSTOM_FIELD_LABEL_LENGTH) {
      return { success: false, error: `Custom question must be ${MAX_CUSTOM_FIELD_LABEL_LENGTH} characters or fewer.` }
    }
    const detailsProblem = detailsFieldsProblem(detailsFieldsFrom(input))
    if (detailsProblem) return { success: false, error: detailsProblem }

    if (
      !Number.isFinite(input.idleRefreshSeconds) ||
      input.idleRefreshSeconds < MIN_IDLE_REFRESH_SECONDS ||
      input.idleRefreshSeconds > MAX_IDLE_REFRESH_SECONDS
    ) {
      return {
        success: false,
        error: `Idle refresh time must be between ${MIN_IDLE_REFRESH_SECONDS} and ${MAX_IDLE_REFRESH_SECONDS} seconds.`,
      }
    }

    if (
      !Number.isFinite(input.confirmationRefreshSeconds) ||
      input.confirmationRefreshSeconds < MIN_CONFIRMATION_REFRESH_SECONDS ||
      input.confirmationRefreshSeconds > MAX_CONFIRMATION_REFRESH_SECONDS
    ) {
      return {
        success: false,
        error: `Confirmation refresh time must be between ${MIN_CONFIRMATION_REFRESH_SECONDS} and ${MAX_CONFIRMATION_REFRESH_SECONDS} seconds.`,
      }
    }

    if (!VALID_REGISTRATION_TYPES.includes(input.registrationType)) {
      return { success: false, error: "Choose a valid registration type." }
    }

    if (input.choiceLayout !== undefined && !["cards", "rows", "split"].includes(input.choiceLayout)) {
      return { success: false, error: "Choose a valid first-screen layout." }
    }

    const wordingFields: Array<{ label: string; value: string | null | undefined; max: number }> = [
      { label: "Choice screen title", value: input.choiceTitle, max: MAX_CHOICE_TITLE_LENGTH },
      { label: "Booking card title", value: input.bookingCardTitle, max: MAX_CARD_TITLE_LENGTH },
      { label: "Booking card subtitle", value: input.bookingCardSubtitle, max: MAX_CARD_SUBTITLE_LENGTH },
      { label: "Queue card title", value: input.queueCardTitle, max: MAX_CARD_TITLE_LENGTH },
      { label: "Queue card subtitle", value: input.queueCardSubtitle, max: MAX_CARD_SUBTITLE_LENGTH },
      { label: "Service screen title", value: input.serviceScreenTitle, max: MAX_SERVICE_SCREEN_TITLE_LENGTH },
      { label: "Service screen hint", value: input.serviceHint, max: MAX_SERVICE_HINT_LENGTH },
      { label: "Date screen title", value: input.dateScreenTitle, max: MAX_DATE_SCREEN_TITLE_LENGTH },
      { label: "Time screen title", value: input.timeScreenTitle, max: MAX_TIME_SCREEN_TITLE_LENGTH },
      { label: "Details screen title", value: input.detailsScreenTitle, max: MAX_DETAILS_SCREEN_TITLE_LENGTH },
      { label: "WhatsApp tick box wording", value: input.whatsAppOptInLabel, max: MAX_WHATSAPP_OPTIN_LABEL_LENGTH },
      { label: "Booking ticket label", value: input.ticketBookingEyebrow, max: MAX_TICKET_EYEBROW_LENGTH },
      { label: "Queue ticket label", value: input.ticketQueueEyebrow, max: MAX_TICKET_EYEBROW_LENGTH },
    ]
    for (const field of wordingFields) {
      if (field.value && field.value.trim().length > field.max) {
        return { success: false, error: `${field.label} must be ${field.max} characters or fewer.` }
      }
    }

    const { supabase, tenantId } = await tenantContext()
    await requireAnyProduct(supabase, tenantId, ["booking", "queue"])

    const { error } = await supabase
      .from("tenant_branding")
      .update({
        tagline: input.tagline?.trim() || null,
        idle_refresh_seconds: input.idleRefreshSeconds,
        confirmation_refresh_seconds: input.confirmationRefreshSeconds,
        registration_type: input.registrationType,
        ...(input.choiceLayout !== undefined ? { choice_layout: input.choiceLayout } : {}),
        choice_title: input.choiceTitle?.trim() || null,
        booking_card_title: input.bookingCardTitle?.trim() || null,
        booking_card_subtitle: input.bookingCardSubtitle?.trim() || null,
        queue_card_title: input.queueCardTitle?.trim() || null,
        queue_card_subtitle: input.queueCardSubtitle?.trim() || null,
        service_screen_title: input.serviceScreenTitle?.trim() || null,
        ...(input.serviceHint !== undefined ? { service_hint: input.serviceHint?.trim() || null } : {}),
        ...(input.dateScreenTitle !== undefined ? { date_screen_title: input.dateScreenTitle?.trim() || null } : {}),
        ...(input.timeScreenTitle !== undefined ? { time_screen_title: input.timeScreenTitle?.trim() || null } : {}),
        ...(input.detailsScreenTitle !== undefined
          ? { details_screen_title: input.detailsScreenTitle?.trim() || null }
          : {}),
        ...(input.ticketBookingEyebrow !== undefined
          ? { ticket_booking_eyebrow: input.ticketBookingEyebrow?.trim() || null }
          : {}),
        ...(input.ticketQueueEyebrow !== undefined
          ? { ticket_queue_eyebrow: input.ticketQueueEyebrow?.trim() || null }
          : {}),
        // Details-screen fields: only written when the caller sent them.
        ...(input.showName !== undefined ? { kiosk_show_name: input.showName === true } : {}),
        ...(input.showSurname !== undefined ? { kiosk_show_surname: input.showSurname === true } : {}),
        ...(input.showPhone !== undefined ? { kiosk_show_phone: true } : {}),
        ...(input.showEmail !== undefined ? { kiosk_show_email: input.showEmail === true } : {}),
        ...(input.emailRequired !== undefined ? { kiosk_email_required: input.emailRequired === true } : {}),
        ...(input.showCustom !== undefined ? { kiosk_show_custom: input.showCustom === true } : {}),
        ...(input.customLabel !== undefined ? { kiosk_custom_label: input.customLabel?.trim() || null } : {}),
        ...(input.customRequired !== undefined ? { kiosk_custom_required: input.customRequired === true } : {}),
        ...(input.showWhatsAppOptIn !== undefined ? { kiosk_show_whatsapp_optin: input.showWhatsAppOptIn === true } : {}),
        ...(input.whatsAppOptInLabel !== undefined ? { kiosk_whatsapp_optin_label: input.whatsAppOptInLabel?.trim() || null } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Logo — Storage ('branding' bucket) + tenant_branding.logo_url
// ---------------------------------------------------------------------------
function extensionFor(mimeType: string): string {
  switch (mimeType) {
    case "image/png":
      return "png"
    case "image/jpeg":
      return "jpg"
    case "image/webp":
      return "webp"
    case "image/svg+xml":
      return "svg"
    default:
      return "bin"
  }
}

export async function uploadLogo(formData: FormData): Promise<LogoActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()

    // Logo is part of the 'branding' module. removeLogo() below is
    // deliberately NOT gated: a tenant that downgrades must always be able
    // to take their logo down.
    let canCustomizeBranding = false
    try {
      canCustomizeBranding = await tenantHasModule(supabase, tenantId, MODULE_KEYS.branding)
    } catch {
      return { success: false, error: "Could not verify plan" }
    }
    if (!canCustomizeBranding) {
      return { success: false, error: "A custom logo isn't included in your current plan. Upgrade to add one." }
    }

    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return { success: false, error: "No file provided" }
    }

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      return { success: false, error: "Logo must be a PNG, JPEG, WebP, or SVG image" }
    }

    if (file.size > MAX_LOGO_BYTES) {
      return { success: false, error: "Logo must be 2MB or smaller" }
    }

    const path = `${tenantId}/logo.${extensionFor(file.type)}`

    const { error: uploadError } = await supabase.storage
      .from(LOGO_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadError) return { success: false, error: uploadError.message }

    const { data: publicUrlData } = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path)
    const logoUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`

    const { error: updateError } = await supabase
      .from("tenant_branding")
      .update({ logo_url: logoUrl, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)

    if (updateError) return { success: false, error: updateError.message }

    revalidatePath("/admin")
    return { success: true, logoUrl }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

export async function removeLogo(): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()

    const paths = ALLOWED_LOGO_TYPES.map((type) => `${tenantId}/logo.${extensionFor(type)}`)
    const { error: removeError } = await supabase.storage.from(LOGO_BUCKET).remove(paths)
    if (removeError) return { success: false, error: removeError.message }

    const { error: updateError } = await supabase
      .from("tenant_branding")
      .update({ logo_url: null, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)

    if (updateError) return { success: false, error: updateError.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Booking settings — booking_settings
// ---------------------------------------------------------------------------
export async function updateBookingSettings(input: {
  unifyWithQueue: boolean
  queueLeadTimeMinutes: number
  minNoticeMinutes: number
  maxAdvanceDays: number
  cancellationWindowMinutes: number
  queuePriorityMode: AdminQueuePriorityMode
  maxServicesPerBooking: number
  // Optional so an older caller / loader that doesn't send them can't make a
  // save fail or overwrite the stored value with garbage.
  /** false = bookings skip the service step (see booking_settings.require_service_selection). */
  requireServiceSelection?: boolean
  /** Appointment length used when no service is chosen (5-480). */
  defaultDurationMinutes?: number
  /** How many date buttons the kiosk/WhatsApp list (1-14). */
  maxDatesOffered?: number
  /** Send customers a WhatsApp reminder before their appointment. */
  bookingRemindersEnabled?: boolean
  /** How long before the start the reminder goes out (30-1440 minutes). */
  bookingReminderLeadMinutes?: number
  /** true = WhatsApp customers may ask for a named staff member (booking_settings.allow_customer_staff_choice). */
  allowCustomerStaffChoice?: boolean
  /** Prefix for booking ticket numbers (B -> B0001). 1-4 characters; omitted = unchanged. */
  bookingNumberPrefix?: string
  /** false = no printed slip at the kiosk for bookings; omitted = unchanged. */
  kioskPrintTicket?: boolean
  /** true = WhatsApp and kiosk bookings are held until the customer pays by card; omitted = unchanged. */
  requirePayment?: boolean
  /** false = customers can book on WhatsApp without giving a name; omitted = unchanged. */
  requireCustomerName?: boolean
  /** false = customers can't cancel their own booking on WhatsApp; omitted = unchanged. */
  allowCustomerCancel?: boolean
  /** false = customers can't move their own booking; omitted = unchanged. */
  allowCustomerReschedule?: boolean
  /** Minutes before the start that moving is still allowed. null = same as the cancellation window; omitted = unchanged. */
  rescheduleDeadlineMinutes?: number | null
  /** false = customers can't book for today; omitted = unchanged. */
  allowSameDayBookings?: boolean
  /** true = staff can add repeating appointments; omitted = unchanged. */
  allowRecurringBookings?: boolean
  /** true = bookings customers make wait for staff approval; omitted = unchanged. */
  requireApproval?: boolean
  /** null = no limit (1-20 otherwise); omitted = unchanged. */
  maxBookingsPerCustomerPerDay?: number | null
  /** Upcoming bookings one customer may hold (1-20); omitted = unchanged. */
  maxActiveBookingsPerCustomer?: number
}): Promise<ActionResult> {
  try {
    const bookingNumberPrefix = input.bookingNumberPrefix?.trim().toUpperCase()
    if (
      bookingNumberPrefix !== undefined &&
      (bookingNumberPrefix.length < MIN_TICKET_NUMBER_PREFIX_LENGTH ||
        bookingNumberPrefix.length > MAX_TICKET_NUMBER_PREFIX_LENGTH)
    ) {
      return {
        success: false,
        error: `Booking number prefix must be ${MIN_TICKET_NUMBER_PREFIX_LENGTH}-${MAX_TICKET_NUMBER_PREFIX_LENGTH} characters.`,
      }
    }

    if (!isValidServicesPerVisit(input.maxServicesPerBooking)) {
      return {
        success: false,
        error: `Services per booking must be a whole number from ${MIN_SERVICES_PER_VISIT} to ${MAX_SERVICES_PER_VISIT}.`,
      }
    }

    if (!Number.isFinite(input.queueLeadTimeMinutes) || input.queueLeadTimeMinutes < MIN_QUEUE_LEAD_TIME_MINUTES) {
      return { success: false, error: "Queue lead time must be 0 or more minutes." }
    }

    if (!Number.isFinite(input.minNoticeMinutes) || input.minNoticeMinutes < MIN_NOTICE_MINUTES_FLOOR) {
      return { success: false, error: "Minimum notice must be 0 or more minutes." }
    }

    if (!Number.isFinite(input.maxAdvanceDays) || input.maxAdvanceDays < MIN_MAX_ADVANCE_DAYS) {
      return { success: false, error: "Advance booking window can't be negative." }
    }

    if (
      !Number.isFinite(input.cancellationWindowMinutes) ||
      input.cancellationWindowMinutes < MIN_CANCELLATION_WINDOW_MINUTES
    ) {
      return { success: false, error: "Cancellation window must be 0 or more minutes." }
    }

    if (!VALID_QUEUE_PRIORITY_MODES.includes(input.queuePriorityMode)) {
      return { success: false, error: "Choose a valid queue priority mode." }
    }

    if (
      input.rescheduleDeadlineMinutes != null &&
      (!Number.isInteger(input.rescheduleDeadlineMinutes) || input.rescheduleDeadlineMinutes < 0)
    ) {
      return { success: false, error: "Rescheduling deadline must be a whole number of minutes, 0 or more." }
    }

    if (
      input.maxBookingsPerCustomerPerDay != null &&
      (!Number.isInteger(input.maxBookingsPerCustomerPerDay) ||
        input.maxBookingsPerCustomerPerDay < 1 ||
        input.maxBookingsPerCustomerPerDay > 20)
    ) {
      return { success: false, error: "Bookings per customer per day must be a whole number from 1 to 20, or empty for no limit." }
    }

    if (
      input.maxActiveBookingsPerCustomer !== undefined &&
      (!Number.isInteger(input.maxActiveBookingsPerCustomer) ||
        input.maxActiveBookingsPerCustomer < 1 ||
        input.maxActiveBookingsPerCustomer > 20)
    ) {
      return { success: false, error: "Upcoming bookings per customer must be a whole number from 1 to 20." }
    }

    // Customers couldn't book at all: no same-day AND no days ahead.
    if (input.allowSameDayBookings === false && input.maxAdvanceDays < 1) {
      return {
        success: false,
        error: "Same-day bookings are off, so customers need at least 1 day of advance booking. Raise “How far ahead customers can book” or allow same-day bookings.",
      }
    }

    if (
      input.defaultDurationMinutes !== undefined &&
      (!Number.isInteger(input.defaultDurationMinutes) ||
        input.defaultDurationMinutes < MIN_BOOKING_DEFAULT_DURATION_MINUTES ||
        input.defaultDurationMinutes > MAX_BOOKING_DEFAULT_DURATION_MINUTES)
    ) {
      return {
        success: false,
        error: `Default appointment length must be a whole number between ${MIN_BOOKING_DEFAULT_DURATION_MINUTES} and ${MAX_BOOKING_DEFAULT_DURATION_MINUTES} minutes.`,
      }
    }

    if (
      input.maxDatesOffered !== undefined &&
      (!Number.isInteger(input.maxDatesOffered) ||
        input.maxDatesOffered < MIN_DATES_OFFERED ||
        input.maxDatesOffered > MAX_DATES_OFFERED)
    ) {
      return { success: false, error: `Dates shown must be a whole number between ${MIN_DATES_OFFERED} and ${MAX_DATES_OFFERED}.` }
    }

    if (
      input.bookingReminderLeadMinutes !== undefined &&
      (!Number.isInteger(input.bookingReminderLeadMinutes) ||
        input.bookingReminderLeadMinutes < MIN_REMINDER_LEAD_MINUTES ||
        input.bookingReminderLeadMinutes > MAX_REMINDER_LEAD_MINUTES)
    ) {
      return {
        success: false,
        error: `Reminder time must be a whole number of minutes between ${MIN_REMINDER_LEAD_MINUTES} and ${MAX_REMINDER_LEAD_MINUTES}.`,
      }
    }

    const { supabase, tenantId } = await tenantContext()
    await requireAnyProduct(supabase, tenantId, ["booking"])

    // Switching payment ON needs a card provider that can take payments right now; otherwise customers
    // would be told to pay with no way to do so. (Switching it off is always allowed.)
    if (input.requirePayment === true && !(await getCardOption(supabase, tenantId))) {
      return {
        success: false,
        error: "Connect a card payment provider in Settings > Payments before asking customers to pay when they book.",
      }
    }

    const { error } = await supabase
      .from("booking_settings")
      .update({
        unify_with_queue: input.unifyWithQueue,
        queue_lead_time_minutes: input.queueLeadTimeMinutes,
        min_notice_minutes: input.minNoticeMinutes,
        max_advance_days: input.maxAdvanceDays,
        cancellation_window_minutes: input.cancellationWindowMinutes,
        queue_priority_mode: input.queuePriorityMode,
        max_services_per_booking: input.maxServicesPerBooking,
        // Only written when the caller sent them (see the optional fields above).
        ...(input.requireServiceSelection !== undefined
          ? { require_service_selection: input.requireServiceSelection }
          : {}),
        ...(input.defaultDurationMinutes !== undefined
          ? { default_duration_minutes: input.defaultDurationMinutes }
          : {}),
        ...(input.maxDatesOffered !== undefined ? { max_dates_offered: input.maxDatesOffered } : {}),
        ...(input.bookingRemindersEnabled !== undefined
          ? { booking_reminders_enabled: input.bookingRemindersEnabled }
          : {}),
        ...(input.bookingReminderLeadMinutes !== undefined
          ? { booking_reminder_lead_minutes: input.bookingReminderLeadMinutes }
          : {}),
        ...(bookingNumberPrefix !== undefined ? { booking_number_prefix: bookingNumberPrefix } : {}),
        ...(input.kioskPrintTicket !== undefined ? { kiosk_print_ticket: input.kioskPrintTicket === true } : {}),
        ...(input.requirePayment !== undefined ? { require_payment: input.requirePayment === true } : {}),
        ...(input.requireCustomerName !== undefined ? { require_customer_name: input.requireCustomerName === true } : {}),
        ...(input.allowCustomerStaffChoice !== undefined
          ? { allow_customer_staff_choice: input.allowCustomerStaffChoice === true }
          : {}),
        ...(input.allowCustomerCancel !== undefined ? { allow_customer_cancel: input.allowCustomerCancel === true } : {}),
        ...(input.allowCustomerReschedule !== undefined ? { allow_customer_reschedule: input.allowCustomerReschedule === true } : {}),
        ...(input.rescheduleDeadlineMinutes !== undefined ? { reschedule_deadline_minutes: input.rescheduleDeadlineMinutes } : {}),
        ...(input.allowSameDayBookings !== undefined ? { allow_same_day_bookings: input.allowSameDayBookings === true } : {}),
        ...(input.allowRecurringBookings !== undefined ? { allow_recurring_bookings: input.allowRecurringBookings === true } : {}),
        ...(input.requireApproval !== undefined ? { require_approval: input.requireApproval === true } : {}),
        ...(input.maxBookingsPerCustomerPerDay !== undefined ? { max_bookings_per_customer_per_day: input.maxBookingsPerCustomerPerDay } : {}),
        ...(input.maxActiveBookingsPerCustomer !== undefined ? { max_active_bookings_per_customer: input.maxActiveBookingsPerCustomer } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Queue settings — queue_settings
// ---------------------------------------------------------------------------
export async function updateQueueSettings(input: {
  autoCallNext: boolean
  maxQueueSize: number | null
  notifyBeforeTurnPosition: number
  allowWalkinWhatsapp: boolean
  allowWalkinKiosk: boolean
  requireServiceSelection: boolean
  defaultServiceDurationMinutes: number
  ticketNumberPrefix: string
  maxServicesPerQueueEntry: number
  /** false = no printed slip at the kiosk for walk-ins; omitted = unchanged. */
  kioskPrintTicket?: boolean
  /** false = customers can join the queue on WhatsApp without giving a name; omitted = unchanged. */
  requireCustomerName?: boolean
  /** Customer rules for the walk-in queue; omitted = unchanged. */
  allowCustomersLeave?: boolean
  allowPositionCheck?: boolean
  showEstimatedWait?: boolean
}): Promise<ActionResult> {
  try {
    if (!isValidServicesPerVisit(input.maxServicesPerQueueEntry)) {
      return {
        success: false,
        error: `Services per queue ticket must be a whole number from ${MIN_SERVICES_PER_VISIT} to ${MAX_SERVICES_PER_VISIT}.`,
      }
    }

    const { supabase, tenantId } = await tenantContext()
    await requireAnyProduct(supabase, tenantId, ["queue"])

    const ticketNumberPrefix = input.ticketNumberPrefix.trim().toUpperCase()
    if (
      ticketNumberPrefix.length < MIN_TICKET_NUMBER_PREFIX_LENGTH ||
      ticketNumberPrefix.length > MAX_TICKET_NUMBER_PREFIX_LENGTH
    ) {
      return { success: false, error: `Ticket prefix must be ${MIN_TICKET_NUMBER_PREFIX_LENGTH}-${MAX_TICKET_NUMBER_PREFIX_LENGTH} characters.` }
    }

    const { error } = await supabase
      .from("queue_settings")
      .update({
        auto_call_next: input.autoCallNext,
        max_queue_size: input.maxQueueSize,
        notify_before_turn_position: input.notifyBeforeTurnPosition,
        allow_walkin_whatsapp: input.allowWalkinWhatsapp,
        allow_walkin_kiosk: input.allowWalkinKiosk,
        require_service_selection: input.requireServiceSelection,
        default_service_duration_minutes: input.defaultServiceDurationMinutes,
        ticket_number_prefix: ticketNumberPrefix,
        max_services_per_queue_entry: input.maxServicesPerQueueEntry,
        ...(input.kioskPrintTicket !== undefined ? { kiosk_print_ticket: input.kioskPrintTicket === true } : {}),
        ...(input.requireCustomerName !== undefined ? { require_customer_name: input.requireCustomerName === true } : {}),
        ...(input.allowCustomersLeave !== undefined ? { allow_customers_leave: input.allowCustomersLeave === true } : {}),
        ...(input.allowPositionCheck !== undefined ? { allow_position_check: input.allowPositionCheck === true } : {}),
        ...(input.showEstimatedWait !== undefined ? { show_estimated_wait: input.showEstimatedWait === true } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Display settings — tenant_branding's display_* columns (the ambient
// waiting-area TV at /display/[slug], separate from the kiosk's own
// tenant_branding columns above).
// ---------------------------------------------------------------------------
export async function updateDisplaySettings(input: {
  theme: "dark" | "light" | "custom"
  layout: "rotation" | "board" | "split"
  /** Hex (#RRGGBB), or null. Only meaningful when theme === "custom", but
   *  accepted regardless -- same "store whatever was sent, resolve at
   *  read-time" posture as the rest of this action. */
  backgroundColor: string | null
  /** Welcome-slide tagline. Separate column from the kiosk's own tagline
   *  -- see AdminDisplaySettings.tagline's comment in types.ts. */
  tagline?: string | null
  showServices: boolean
  showBookings: boolean
  showQueue: boolean
  welcomeSeconds: number
  menuBookingsSeconds: number
  queueSeconds: number
  /** Rotation only: Split screen as a slide, and how long it stays up. */
  showSplit: boolean
  splitSeconds: number
  /** Full-screen "customer called" takeover. Applies to both layouts. */
  callAlertEnabled: boolean
  callAlertSeconds: number
  menuTitle?: string | null
  bookingsTitle?: string | null
  queueTitle?: string | null
  nowServingLabel?: string | null
  waitingLabel?: string | null
  waitingEmptyText?: string | null
  servingEmptyText?: string | null
  bookingsEmptyText?: string | null
  walkInBadgeLabel?: string | null
  bookingBadgeLabel?: string | null
  liveLabel?: string | null
  offlineLabel?: string | null
  nextUpLabel?: string | null
  guestLabel?: string | null
  servingTimerLabel?: string | null
  waitingTimerLabel?: string | null
  // Per-field toggles for the queue slide specifically -- independent of
  // showQueue above. showQueuePhone is the one worth flagging: the
  // display route is public and unauthenticated, so app/display/[slug]/
  // actions.ts always masks the number before it ever leaves the server,
  // regardless of this flag -- this only controls whether that masked
  // string is sent at all.
  showQueueTicketNumber: boolean
  showQueueService: boolean
  showQueuePhone: boolean
  showQueueWaitEstimate: boolean
  showQueueDuration: boolean
  showQueueReference: boolean
  // Customer details on the queue slide. Optional: OMITTING one leaves the stored value
  // untouched, so a browser tab opened before these existed can't reset them.
  showQueueSurname?: boolean
  showQueueEmail?: boolean
  showQueueCustom?: boolean
  /** 0 = one estimate ("~19 min"); 2-30 = a window of that many minutes ending at the
   *  estimate. OMITTING it leaves the stored value untouched. */
  waitRangeMinutes?: number
}): Promise<ActionResult> {
  try {
    if (!["dark", "light", "custom"].includes(input.theme)) {
      return { success: false, error: "Invalid theme." }
    }
    if (!["rotation", "board", "split"].includes(input.layout)) {
      return { success: false, error: "Invalid layout." }
    }
    if (input.backgroundColor !== null && !/^#[0-9A-Fa-f]{6}$/.test(input.backgroundColor)) {
      return { success: false, error: "Background colour must be a hex value like #15110D." }
    }
    if (input.tagline && input.tagline.trim().length > MAX_DISPLAY_TAGLINE_LENGTH) {
      return { success: false, error: `Tagline must be ${MAX_DISPLAY_TAGLINE_LENGTH} characters or fewer.` }
    }

    if (
      !Number.isFinite(input.welcomeSeconds) ||
      input.welcomeSeconds < MIN_DISPLAY_WELCOME_SECONDS ||
      input.welcomeSeconds > MAX_DISPLAY_WELCOME_SECONDS
    ) {
      return {
        success: false,
        error: `Welcome slide duration must be between ${MIN_DISPLAY_WELCOME_SECONDS} and ${MAX_DISPLAY_WELCOME_SECONDS} seconds.`,
      }
    }

    if (
      !Number.isFinite(input.menuBookingsSeconds) ||
      input.menuBookingsSeconds < MIN_DISPLAY_MENU_BOOKINGS_SECONDS ||
      input.menuBookingsSeconds > MAX_DISPLAY_MENU_BOOKINGS_SECONDS
    ) {
      return {
        success: false,
        error: `Menu / bookings duration must be between ${MIN_DISPLAY_MENU_BOOKINGS_SECONDS} and ${MAX_DISPLAY_MENU_BOOKINGS_SECONDS} seconds.`,
      }
    }

    if (
      !Number.isFinite(input.queueSeconds) ||
      input.queueSeconds < MIN_DISPLAY_QUEUE_SECONDS ||
      input.queueSeconds > MAX_DISPLAY_QUEUE_SECONDS
    ) {
      return {
        success: false,
        error: `Live queue duration must be between ${MIN_DISPLAY_QUEUE_SECONDS} and ${MAX_DISPLAY_QUEUE_SECONDS} seconds.`,
      }
    }

    if (
      !Number.isFinite(input.splitSeconds) ||
      input.splitSeconds < MIN_DISPLAY_SPLIT_SECONDS ||
      input.splitSeconds > MAX_DISPLAY_SPLIT_SECONDS
    ) {
      return {
        success: false,
        error: `Split screen duration must be between ${MIN_DISPLAY_SPLIT_SECONDS} and ${MAX_DISPLAY_SPLIT_SECONDS} seconds.`,
      }
    }

    if (
      !Number.isFinite(input.callAlertSeconds) ||
      input.callAlertSeconds < MIN_DISPLAY_CALL_ALERT_SECONDS ||
      input.callAlertSeconds > MAX_DISPLAY_CALL_ALERT_SECONDS
    ) {
      return {
        success: false,
        error: `Call alert duration must be between ${MIN_DISPLAY_CALL_ALERT_SECONDS} and ${MAX_DISPLAY_CALL_ALERT_SECONDS} seconds.`,
      }
    }

    if (
      input.waitRangeMinutes !== undefined &&
      (!Number.isInteger(input.waitRangeMinutes) ||
        input.waitRangeMinutes < MIN_DISPLAY_WAIT_RANGE_MINUTES ||
        input.waitRangeMinutes > MAX_DISPLAY_WAIT_RANGE_MINUTES)
    ) {
      return {
        success: false,
        error: `Wait range must be a whole number between ${MIN_DISPLAY_WAIT_RANGE_MINUTES} and ${MAX_DISPLAY_WAIT_RANGE_MINUTES} minutes.`,
      }
    }

    const titleFields: Array<{ label: string; value: string | null | undefined }> = [
      { label: "Menu screen heading", value: input.menuTitle },
      { label: "Bookings screen heading", value: input.bookingsTitle },
      { label: "Queue screen heading", value: input.queueTitle },
    ]
    for (const field of titleFields) {
      if (field.value && field.value.trim().length > MAX_DISPLAY_TITLE_LENGTH) {
        return { success: false, error: `${field.label} must be ${MAX_DISPLAY_TITLE_LENGTH} characters or fewer.` }
      }
    }
    if (input.nowServingLabel && input.nowServingLabel.trim().length > MAX_DISPLAY_LABEL_LENGTH) {
      return { success: false, error: `"Now serving" label must be ${MAX_DISPLAY_LABEL_LENGTH} characters or fewer.` }
    }
    if (input.waitingLabel && input.waitingLabel.trim().length > MAX_DISPLAY_LABEL_LENGTH) {
      return { success: false, error: `"Waiting" label must be ${MAX_DISPLAY_LABEL_LENGTH} characters or fewer.` }
    }
    const emptyTextFields: Array<{ label: string; value: string | null | undefined }> = [
      { label: "Waiting column empty message", value: input.waitingEmptyText },
      { label: "Now serving column empty message", value: input.servingEmptyText },
      { label: "Bookings column empty message", value: input.bookingsEmptyText },
    ]
    for (const field of emptyTextFields) {
      if (field.value && field.value.trim().length > MAX_DISPLAY_EMPTY_TEXT_LENGTH) {
        return { success: false, error: `${field.label} must be ${MAX_DISPLAY_EMPTY_TEXT_LENGTH} characters or fewer.` }
      }
    }
    const badgeFields: Array<{ label: string; value: string | null | undefined }> = [
      { label: "Walk-in badge", value: input.walkInBadgeLabel },
      { label: "Booking badge", value: input.bookingBadgeLabel },
    ]
    for (const field of badgeFields) {
      if (field.value && field.value.trim().length > MAX_DISPLAY_BADGE_LENGTH) {
        return { success: false, error: `${field.label} must be ${MAX_DISPLAY_BADGE_LENGTH} characters or fewer.` }
      }
    }

    const splitWordingFields: Array<{ label: string; value: string | null | undefined }> = [
      { label: "Live label", value: input.liveLabel },
      { label: "Offline label", value: input.offlineLabel },
      { label: "Next-up label", value: input.nextUpLabel },
      { label: "Guest label", value: input.guestLabel },
      { label: "Serving timer label", value: input.servingTimerLabel },
      { label: "Waiting timer label", value: input.waitingTimerLabel },
    ]
    for (const field of splitWordingFields) {
      if (field.value && field.value.trim().length > MAX_DISPLAY_BADGE_LENGTH) {
        return { success: false, error: `${field.label} must be ${MAX_DISPLAY_BADGE_LENGTH} characters or fewer.` }
      }
    }

    const { supabase, tenantId } = await tenantContext()
    await requireAnyProduct(supabase, tenantId, ["booking", "queue"])

    // The "custom" theme (your own background colour) is part of the
    // 'branding' module. Dark and Light stay free on every plan. Without the
    // module: choosing "custom" is only accepted if it is exactly what is
    // already stored (a re-save), and display_background_color is never
    // written, so a tampered request can't slip a new colour in.
    let canCustomizeBranding = false
    try {
      canCustomizeBranding = await tenantHasModule(supabase, tenantId, MODULE_KEYS.branding)
    } catch {
      return { success: false, error: "Could not verify plan" }
    }

    if (!canCustomizeBranding && input.theme === "custom") {
      const { data: current } = await supabase
        .from("tenant_branding")
        .select("display_theme, display_background_color")
        .eq("tenant_id", tenantId)
        .maybeSingle()

      const unchanged =
        current?.display_theme === "custom" &&
        (current.display_background_color ?? "").toLowerCase() === (input.backgroundColor ?? "").toLowerCase()

      if (!unchanged) {
        return {
          success: false,
          error: "A custom display background colour isn't included in your current plan. Upgrade to use it.",
        }
      }
    }

    const { error } = await supabase
      .from("tenant_branding")
      .update({
        display_show_services: input.showServices,
        display_show_bookings: input.showBookings,
        display_show_queue: input.showQueue,
        display_welcome_seconds: input.welcomeSeconds,
        display_menu_bookings_seconds: input.menuBookingsSeconds,
        display_queue_seconds: input.queueSeconds,
        display_show_split: input.showSplit,
        display_split_seconds: input.splitSeconds,
        display_call_alert_enabled: input.callAlertEnabled,
        display_call_alert_seconds: input.callAlertSeconds,
        display_theme: input.theme,
        display_layout: input.layout,
        ...(canCustomizeBranding ? { display_background_color: input.backgroundColor } : {}),
        display_tagline: input.tagline?.trim() || null,
        display_waiting_label: input.waitingLabel?.trim() || null,
        display_waiting_empty_text: input.waitingEmptyText?.trim() || null,
        display_serving_empty_text: input.servingEmptyText?.trim() || null,
        display_bookings_empty_text: input.bookingsEmptyText?.trim() || null,
        display_walkin_badge_label: input.walkInBadgeLabel?.trim() || null,
        display_booking_badge_label: input.bookingBadgeLabel?.trim() || null,
        display_live_label: input.liveLabel?.trim() || null,
        display_offline_label: input.offlineLabel?.trim() || null,
        display_next_up_label: input.nextUpLabel?.trim() || null,
        display_guest_label: input.guestLabel?.trim() || null,
        display_serving_timer_label: input.servingTimerLabel?.trim() || null,
        display_waiting_timer_label: input.waitingTimerLabel?.trim() || null,
        display_menu_title: input.menuTitle?.trim() || null,
        display_bookings_title: input.bookingsTitle?.trim() || null,
        display_queue_title: input.queueTitle?.trim() || null,
        display_now_serving_label: input.nowServingLabel?.trim() || null,
        display_queue_show_ticket_number: input.showQueueTicketNumber,
        display_queue_show_service: input.showQueueService,
        display_queue_show_phone: input.showQueuePhone,
        display_queue_show_wait_estimate: input.showQueueWaitEstimate,
        display_queue_show_duration: input.showQueueDuration,
        display_queue_show_reference: input.showQueueReference,
        ...(input.showQueueSurname !== undefined ? { display_queue_show_surname: input.showQueueSurname === true } : {}),
        ...(input.showQueueEmail !== undefined ? { display_queue_show_email: input.showQueueEmail === true } : {}),
        ...(input.showQueueCustom !== undefined ? { display_queue_show_custom: input.showQueueCustom === true } : {}),
        ...(input.waitRangeMinutes !== undefined ? { display_queue_wait_range_minutes: input.waitRangeMinutes } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: actionError(err) }
  }
}

// ---------------------------------------------------------------------------
// Clock-in settings — tenant_branding's clock_* columns (the public staff
// PIN pad at /clock/[slug], components/clock/ClockApp.tsx). Same rules as
// the display theme: dark/light are free, a "custom" background needs the
// 'branding' module, and wording is free-text with length caps (empty -> null
// so the pad falls back to its default copy).
// ---------------------------------------------------------------------------
export async function updateClockSettings(input: AdminClockSettings): Promise<ActionResult> {
  try {
    if (!["dark", "light", "custom"].includes(input.theme)) {
      return { success: false, error: "Invalid theme." }
    }
    if (input.backgroundColor !== null && !/^#[0-9A-Fa-f]{6}$/.test(input.backgroundColor)) {
      return { success: false, error: "Background colour must be a hex value like #15110D." }
    }

    const fields: Array<{ label: string; value: string | null; max: number }> = [
      { label: "Tagline", value: input.tagline, max: MAX_CLOCK_TAGLINE_LENGTH },
      { label: "Heading", value: input.title, max: MAX_CLOCK_TITLE_LENGTH },
      { label: "PIN prompt", value: input.prompt, max: MAX_CLOCK_PROMPT_LENGTH },
      { label: "Clock-in confirmation", value: input.clockedInLabel, max: MAX_CLOCK_LABEL_LENGTH },
      { label: "Clock-out confirmation", value: input.clockedOutLabel, max: MAX_CLOCK_LABEL_LENGTH },
      { label: "Wrong PIN message", value: input.invalidPinText, max: MAX_CLOCK_INVALID_PIN_LENGTH },
    ]
    for (const f of fields) {
      if (f.value && f.value.trim().length > f.max) {
        return { success: false, error: `${f.label} must be ${f.max} characters or fewer.` }
      }
    }

    const { supabase, tenantId } = await tenantContext()

    let canCustomizeBranding = false
    try {
      canCustomizeBranding = await tenantHasModule(supabase, tenantId, MODULE_KEYS.branding)
    } catch {
      return { success: false, error: "Could not verify plan" }
    }

    // Without the module, "custom" is only accepted as an unchanged re-save,
    // and clock_background_color is never written (same as updateDisplaySettings).
    if (!canCustomizeBranding && input.theme === "custom") {
      const { data: current } = await supabase
        .from("tenant_branding")
        .select("clock_theme, clock_background_color")
        .eq("tenant_id", tenantId)
        .maybeSingle()

      const unchanged =
        current?.clock_theme === "custom" &&
        (current.clock_background_color ?? "").toLowerCase() === (input.backgroundColor ?? "").toLowerCase()

      if (!unchanged) {
        return {
          success: false,
          error: "A custom clock-in background colour isn't included in your current plan. Upgrade to use it.",
        }
      }
    }

    const { error } = await supabase
      .from("tenant_branding")
      .update({
        clock_theme: input.theme,
        ...(canCustomizeBranding ? { clock_background_color: input.backgroundColor } : {}),
        clock_tagline: input.tagline?.trim() || null,
        clock_title: input.title?.trim() || null,
        clock_prompt: input.prompt?.trim() || null,
        clock_clocked_in_label: input.clockedInLabel?.trim() || null,
        clock_clocked_out_label: input.clockedOutLabel?.trim() || null,
        clock_invalid_pin_text: input.invalidPinText?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Message settings — message_settings
// ---------------------------------------------------------------------------
export async function updateMessageSettings(input: {
  aiEnabledDefault: boolean
  bookingConfirmationTemplate: string | null
  bookingReminderTemplate: string | null
  queueJoinedTemplate: string | null
  queueAlmostTurnTemplate: string | null
  queueCalledTemplate: string | null
}): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()

    const { error } = await supabase
      .from("message_settings")
      .update({
        ai_enabled_default: input.aiEnabledDefault,
        booking_confirmation_template: input.bookingConfirmationTemplate,
        booking_reminder_template: input.bookingReminderTemplate,
        queue_joined_template: input.queueJoinedTemplate,
        queue_almost_turn_template: input.queueAlmostTurnTemplate,
        queue_called_template: input.queueCalledTemplate,
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

// ---------------------------------------------------------------------------
// Business hours — business_hours (one row per day_of_week, 0=Sunday..6=Saturday)
// ---------------------------------------------------------------------------
export async function updateBusinessHours(
  days: Array<{
    dayOfWeek: number
    isClosed: boolean
    openTime: string | null
    closeTime: string | null
  }>
): Promise<ActionResult> {
  try {
    const { supabase, tenantId } = await tenantContext()

    for (const day of days) {
      if (!day.isClosed) {
        if (!day.openTime || !day.closeTime) {
          return { success: false, error: "Enter both an open and close time for every open day." }
        }
        if (day.openTime >= day.closeTime) {
          return { success: false, error: "Open time must be before close time." }
        }
      }
    }

    const rows = days.map((day) => ({
      tenant_id: tenantId,
      day_of_week: day.dayOfWeek,
      is_closed: day.isClosed,
      open_time: day.isClosed ? null : day.openTime,
      close_time: day.isClosed ? null : day.closeTime,
      updated_at: new Date().toISOString(),
    }))

    const { error } = await supabase.from("business_hours").upsert(rows, { onConflict: "tenant_id,day_of_week" })

    if (error) return { success: false, error: error.message }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}
