// app/admin/page.tsx
//
// Access protection lives in layout.tsx (requireTenantMember) — every
// query below additionally filters by .eq("tenant_id", tenantId) as a
// second, independent guard: even if a bug ever let this Server
// Component render without the layout's check, it still couldn't return
// another shop's data. Belt and suspenders on purpose, since this reads
// through the service-role client and bypasses RLS entirely.
//
// Schema fix vs the previous version: bookings.customer_id and
// queue_entries.customer_id point at tenant_customers, not profiles —
// profiles is the platform-wide identity (1:1 with auth.users);
// tenant_customers is the per-shop customer record (name/phone/email as
// given to *this* shop). The two can diverge, and a booking may not even
// have a linked profiles row. This now joins tenant_customers, which
// also means no more splitting a nonexistent name/surname pair — it's
// one full_name column.
//
// Settings tab: plan lives on tenants (manually flipped in Supabase until
// billing is wired up), general info on tenant_settings, and branding
// (incl. remove_powered_by, gated to plan = 'business', plus the kiosk
// config fields — tagline / idle+confirmation refresh / registration
// type) on tenant_branding. The kiosk toggle reads/writes tenant_modules
// for the 'kiosk' module row. Booking / Queue / Messages tabs read
// booking_settings / queue_settings / message_settings — one row per
// tenant, same shape as tenant_settings. booking_settings.unify_with_queue
// is what the promote_bookings_to_queue() pg_cron job (runs every minute
// in Postgres) checks per tenant before promoting a confirmed booking
// into queue_entries.
//
// DISPLAY TAB: the TV screen's own tenant_branding columns (display_*)
// are read in the SAME query as the rest of branding/kiosk below, not a
// separate round trip — same reasoning as kioskSettings already sharing
// brandingResult. See AdminDisplaySettings in ./types and
// app/display/[slug]/actions.ts's DisplaySettings, which mirrors this
// shape field-for-field (that route re-derives its own copy server-side
// rather than importing this admin-only file).
//
// business_hours (Settings > Business Info) is one row per day_of_week
// (0=Sunday..6=Saturday). These aren't just displayed — DB triggers on
// bookings and queue_entries enforce them (see the business_hours_
// enforcement migration), so this is the actual gate on what the kiosk and
// WhatsApp bot are allowed to accept, not only a label shown to customers.
//
// tenants.slug is now also fetched here (alongside plan) purely so the
// Settings > Kiosk tab can render the public Kiosk URL and its QR code —
// it's the exact same slug app/kiosk/[slug]/page.tsx resolves tenants by.

import { isLoungeEnabled } from "@/lib/services/plans"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { VoiceNotesSetting } from "./voice-notes/VoiceNotesSetting"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"
import { getTenantPermissions, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { formatBookingTicketNumber } from "@/lib/services/ticket-format"
import { last4 } from "@/lib/payroll/staff-details"
import { getEffectiveModules } from "@/lib/tenant/effective-modules"
import { getCardOption } from "@/lib/payments/card"
import { tenantHasModule, isTenantModuleEnabled, getEnabledProducts, MODULE_KEYS } from "@/lib/services/plans"

import { AdminView } from "./AdminView"
import type { EventsPermissions } from "./events/types"
import type { VvipPermissions } from "./vvip/types"
import { NO_ORDERS_PERMISSIONS, type OrdersData, type OrdersPermissions } from "./orders/types"
import { loadOrdersData } from "./orders/orders-data"
import { NO_LOUNGE_PERMISSIONS, type LoungePermissions } from "./lounge/lounge-types"
import { joinServiceLabels, loadDisplayContext, loadQueueEntries } from "./admin-data"
import { BOOKING_WINDOW_DAYS_AHEAD, BOOKING_WINDOW_DAYS_BACK, addDaysKey, dateKeyInTz, startOfDayUtc } from "./tz"
import type {
  AdminBooking,
  AdminBookingSettings,
  AdminBranding,
  AdminBusinessHours,
  AdminClockSettings,
  AdminConversationSummary,
  AdminDisplaySettings,
  AdminInboxStats,
  AdminKioskSettings,
  AdminMessageSettings,
  AdminPlan,
  AdminQueueEntry,
  AdminQueueSettings,
  AdminService,
  AdminStaff,
  AdminStaffPermissions,
  AdminStaffShift,
  AdminTenantSettings,
} from "./types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

// Appointments window: the shop's own calendar days (tenant_settings.timezone,
// NOT UTC days) from BOOKING_WINDOW_DAYS_BACK ago to BOOKING_WINDOW_DAYS_AHEAD
// ahead. TodayBookings.tsx does day/week navigation, search and filtering
// client-side inside this window; the date picker is clamped to it. Tenant
// isolation is still enforced here, server-side, by .eq("tenant_id", ...).
async function getBookingsWindow(
  supabase: ServerClient,
  tenantId: string,
  timezone: string,
): Promise<AdminBooking[]> {
  const todayKey = dateKeyInTz(new Date(), timezone)
  const start = startOfDayUtc(addDaysKey(todayKey, -BOOKING_WINDOW_DAYS_BACK), timezone).toISOString()
  // exclusive upper bound: the start of the day after the last loaded day
  const end = startOfDayUtc(addDaysKey(todayKey, BOOKING_WINDOW_DAYS_AHEAD + 1), timezone).toISOString()

  const { data, error } = await supabase
    .from("bookings")
    .select(
      `id, service_id, staff_id, start_time, end_time, status, booking_reference, ticket_number,
       services!bookings_service_id_fkey ( name ),
       booking_services ( position, services ( name ) ),
       staff ( name ),
       tenant_customers ( full_name, phone )`,
    )
    .eq("tenant_id", tenantId)
    .gte("start_time", start)
    .lt("start_time", end)
    .order("start_time", { ascending: true })
    .limit(2000)

  if (error) throw new Error(`Failed to load bookings: ${error.message}`)

  // Prefix for the running ticket number (B0001). A failed read just means "B".
  const { data: prefixRow } = await supabase
    .from("booking_settings")
    .select("booking_number_prefix")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  const bookingPrefix = (prefixRow?.booking_number_prefix as string | undefined)?.trim() || "B"

  return (data ?? []).map((b: any) => ({
    id: b.id,
    serviceId: b.service_id,
    staffId: b.staff_id,
    startTime: b.start_time,
    endTime: b.end_time,
    status: b.status,
    bookingReference: b.booking_reference,
    ticketLabel: b.ticket_number == null ? null : formatBookingTicketNumber(b.ticket_number, bookingPrefix),
    serviceName: joinServiceLabels(b.services?.name, b.booking_services) ?? "Unknown service",
    staffName: b.staff?.name ?? "Unassigned",
    customerName: b.tenant_customers?.full_name ?? null,
    customerPhone: b.tenant_customers?.phone ?? "",
  }))
}

async function getAllServices(supabase: ServerClient, tenantId: string): Promise<AdminService[]> {
  const { data, error } = await supabase
    .from("services")
    .select("id, name, price, duration_minutes, active")
    .eq("tenant_id", tenantId)
    .order("name", { ascending: true })

  if (error) throw new Error(`Failed to load services: ${error.message}`)

  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    price: Number(s.price),
    durationMinutes: s.duration_minutes,
    active: s.active,
  }))
}

// AdminStaff requires jobTitle/phone/email/clockInPin always, and
// hourlyRate + payrollDetails ONLY as present-or-absent keys gated on
// payroll.view (see those fields' doc comments in types.ts) — never sent as
// `null` to signal "no permission", since a real value can legitimately be
// null too.
//
// CONTACT DETAILS: phone, email, employee number, start date and "can sign in"
// are HR/contact data. They are only queried, and only sent to the browser,
// when includeContactDetails is true (staff.manage or payroll.view). Everyone
// else (tenant_staff, tenant_manager, queue/shisha operators) gets the
// directory view: id, name, active and job title. This runs on the
// service-role client, so the columns are never even selected for them. The
// names stay available because the queue "served by" and booking pickers, and
// the shift-swap screens, need to show who a colleague is.
//
// payrollDetails comes from staff_payroll_details (a separate table, because
// RLS is row-level and a column on `staff` would be readable by every
// staff.view user). The query is only issued when includeHourlyRate
// (payroll.view) is true, and ID / bank account numbers are cut down to their
// last 4 characters HERE, so the full values never reach the browser.
async function getAllStaff(
  supabase: ServerClient,
  tenantId: string,
  includeHourlyRate: boolean,
  includeClockInPin: boolean,
  includeContactDetails: boolean,
): Promise<AdminStaff[]> {
  const directoryColumns = "id, name, active, job_title"
  const contactColumns =
    "phone, email, clock_in_pin_hash, profile_id, employee_number, start_date, whatsapp_opt_in, whatsapp_verified_at, whatsapp_verified_number, whatsapp_verification_requested_at"
  const baseColumns = includeContactDetails ? `${directoryColumns}, ${contactColumns}` : directoryColumns
  const columns = includeHourlyRate ? `${baseColumns}, hourly_rate` : baseColumns

  const [staffResult, detailsResult] = await Promise.all([
    supabase.from("staff").select(columns).eq("tenant_id", tenantId).order("name", { ascending: true }),
    includeHourlyRate
      ? supabase
          .from("staff_payroll_details")
          .select("staff_id, id_number, tax_number, bank_name, bank_account_number, bank_branch_code, bank_account_type")
          .eq("tenant_id", tenantId)
      : Promise.resolve({ data: null, error: null }),
  ])

  if (staffResult.error) throw new Error(`Failed to load staff: ${staffResult.error.message}`)
  if (detailsResult.error) throw new Error(`Failed to load staff payroll details: ${detailsResult.error.message}`)

  const detailsByStaff = new Map<string, any>((detailsResult.data ?? []).map((d: any) => [d.staff_id, d]))

  return (staffResult.data ?? []).map((s: any) => {
    const base = {
      id: s.id,
      name: s.name,
      active: s.active,
      jobTitle: s.job_title,
      // null (never selected) for callers without contact access: see the
      // CONTACT DETAILS note above this function.
      phone: s.phone ?? null,
      email: s.email ?? null,
      // PINs are stored hashed and are NEVER sent to the browser. For staff.manage
      // callers this is only a placeholder meaning "has a PIN" (null = no PIN yet),
      // which drives the Reset PIN / Create PIN wording in StaffManager.
      clockInPin: includeClockInPin && s.clock_in_pin_hash ? "\u2022\u2022\u2022\u2022\u2022\u2022" : null,
      hasLogin: !!s.profile_id,
      whatsappOptIn: s.whatsapp_opt_in === true,
      // Verified only while the confirmed number is still the number on file.
      whatsappVerified: !!s.whatsapp_verified_at,
      whatsappVerificationPending: !s.whatsapp_verified_at && !!s.whatsapp_verification_requested_at,
      employeeNumber: s.employee_number ?? null,
      startDate: s.start_date ?? null,
    }
    // Spreading conditionally, rather than always setting hourlyRate (even
    // to null), is what keeps the key itself absent for a non-payroll.view
    // caller — StaffManager.tsx checks `"hourlyRate" in member`, not
    // `!= null`, specifically because of this. payrollDetails follows the
    // same rule.
    if (!includeHourlyRate) return base
    const d = detailsByStaff.get(s.id)
    return {
      ...base,
      hourlyRate: s.hourly_rate,
      payrollDetails: {
        idNumberLast4: last4(d?.id_number),
        taxNumber: d?.tax_number ?? null,
        bankName: d?.bank_name ?? null,
        bankAccountLast4: last4(d?.bank_account_number),
        bankBranchCode: d?.bank_branch_code ?? null,
        bankAccountType: d?.bank_account_type ?? null,
      },
    }
  })
}

// staff_shifts rows with status='active' -- the same set forceClockOutShift()
// in actions.ts operates on, joined with the staff member's name for
// display in StaffManager's "Currently clocked in" panel.
async function getActiveShifts(supabase: ServerClient, tenantId: string): Promise<AdminStaffShift[]> {
  const { data, error } = await supabase
    .from("staff_shifts")
    .select("id, staff_id, login_time, staff ( name )")
    .eq("tenant_id", tenantId)
    .eq("status", "active")
    .order("login_time", { ascending: true })

  if (error) throw new Error(`Failed to load active shifts: ${error.message}`)

  return (data ?? []).map((row: any) => ({
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff?.name ?? "Unknown staff",
    loginTime: row.login_time,
  }))
}

// ============================================================================
// SETTINGS
// ============================================================================

const DEFAULT_IDLE_REFRESH_SECONDS = 75
const DEFAULT_CONFIRMATION_REFRESH_SECONDS = 12
const DEFAULT_REGISTRATION_TYPE: AdminKioskSettings["registrationType"] = "both"

// Mirrors tenant_branding's own display_* column DEFAULTs (see
// migration_display_settings.sql) — used only if a tenant's branding row
// is somehow missing entirely, same "don't crash, degrade" posture as
// DEFAULT_IDLE_REFRESH_SECONDS above.
const DEFAULT_DISPLAY_WELCOME_SECONDS = 6
const DEFAULT_DISPLAY_MENU_BOOKINGS_SECONDS = 9
const DEFAULT_DISPLAY_QUEUE_SECONDS = 20
const DEFAULT_DISPLAY_SPLIT_SECONDS = 20
const DEFAULT_DISPLAY_CALL_ALERT_SECONDS = 10

async function getSettingsData(
  supabase: ServerClient,
  tenantId: string,
): Promise<{
  plan: AdminPlan
  slug: string
  name: string
  settings: AdminTenantSettings
  branding: AdminBranding
  kioskEnabled: boolean
  kioskSettings: AdminKioskSettings
  displaySettings: AdminDisplaySettings
  clockSettings: AdminClockSettings
  bookingSettings: AdminBookingSettings
  queueSettings: AdminQueueSettings
  messageSettings: AdminMessageSettings
  businessHours: AdminBusinessHours
}> {
  const [
    tenantResult,
    settingsResult,
    brandingResult,
    kioskResult,
    bookingSettingsResult,
    queueSettingsResult,
    messageSettingsResult,
    businessHoursResult,
  ] = await Promise.all([
    supabase.from("tenants").select("plan, slug, name").eq("id", tenantId).single(),
    supabase
      .from("tenant_settings")
      .select("timezone, currency, contact_email, contact_phone, address")
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("tenant_branding")
      .select(
        "display_name, logo_url, primary_color, secondary_color, remove_powered_by, admin_sidebar_color, admin_sidebar_text_color, admin_accent_color, admin_theme, tagline, idle_refresh_seconds, confirmation_refresh_seconds, registration_type, choice_layout, choice_title, booking_card_title, booking_card_subtitle, queue_card_title, queue_card_subtitle, service_screen_title, " +
          "service_hint, date_screen_title, time_screen_title, details_screen_title, ticket_booking_eyebrow, ticket_queue_eyebrow, " +
          "kiosk_show_name, kiosk_show_surname, kiosk_show_phone, kiosk_show_email, kiosk_email_required, kiosk_show_custom, kiosk_custom_label, kiosk_custom_required, kiosk_show_whatsapp_optin, kiosk_whatsapp_optin_label, " +
          "display_show_services, display_show_bookings, display_show_queue, display_welcome_seconds, display_menu_bookings_seconds, display_queue_seconds, display_show_split, display_split_seconds, display_call_alert_enabled, display_call_alert_seconds, display_menu_title, display_bookings_title, display_queue_title, display_now_serving_label, " +
          "display_queue_show_ticket_number, display_queue_show_service, display_queue_show_phone, display_queue_show_wait_estimate, display_queue_show_duration, display_queue_show_reference, display_queue_show_surname, display_queue_show_email, display_queue_show_custom, display_queue_wait_range_minutes, " +
          "display_theme, display_layout, display_background_color, display_tagline, " +
          "display_waiting_label, display_waiting_empty_text, display_serving_empty_text, display_bookings_empty_text, display_walkin_badge_label, display_booking_badge_label, " +
          "display_live_label, display_offline_label, display_next_up_label, display_guest_label, display_serving_timer_label, display_waiting_timer_label, " +
          "clock_theme, clock_background_color, clock_tagline, clock_title, clock_prompt, clock_clocked_in_label, clock_clocked_out_label, clock_invalid_pin_text",
      )
      .eq("tenant_id", tenantId)
      .single(),
    // tenant_modules has no direct tenant_id -> modules.key path, so this
    // joins through modules and filters both sides — same "don't trust a
    // single filter" posture as everything else on this service-role client.
    supabase
      .from("tenant_modules")
      .select("enabled, modules!inner(key)")
      .eq("tenant_id", tenantId)
      .eq("modules.key", "kiosk")
      .maybeSingle(),
    supabase
      .from("booking_settings")
      .select(
        "unify_with_queue, queue_lead_time_minutes, min_notice_minutes, max_advance_days, cancellation_window_minutes, max_services_per_booking, max_dates_offered, queue_priority_mode, allow_customer_staff_choice, booking_number_prefix, kiosk_print_ticket, allow_customer_cancel, allow_customer_reschedule, reschedule_deadline_minutes, allow_same_day_bookings, allow_recurring_bookings, require_approval, max_bookings_per_customer_per_day, max_active_bookings_per_customer",
      )
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("queue_settings")
      .select(
        "auto_call_next, max_queue_size, notify_before_turn_position, allow_walkin_whatsapp, allow_walkin_kiosk, require_service_selection, default_service_duration_minutes, ticket_number_prefix, max_services_per_queue_entry, kiosk_print_ticket, allow_customers_leave, allow_position_check, show_estimated_wait",
      )
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("message_settings")
      .select(
        "ai_enabled_default, booking_confirmation_template, booking_reminder_template, queue_joined_template, queue_almost_turn_template, queue_called_template",
      )
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("business_hours")
      .select("day_of_week, is_closed, open_time, close_time")
      .eq("tenant_id", tenantId)
      .order("day_of_week", { ascending: true }),
  ])

  if (tenantResult.error) throw new Error(`Failed to load plan: ${tenantResult.error.message}`)
  if (settingsResult.error) throw new Error(`Failed to load tenant settings: ${settingsResult.error.message}`)
  if (brandingResult.error) throw new Error(`Failed to load branding: ${brandingResult.error.message}`)
  if (kioskResult.error) throw new Error(`Failed to load kiosk module: ${kioskResult.error.message}`)
  if (bookingSettingsResult.error)
    throw new Error(`Failed to load booking settings: ${bookingSettingsResult.error.message}`)
  if (queueSettingsResult.error) throw new Error(`Failed to load queue settings: ${queueSettingsResult.error.message}`)
  if (messageSettingsResult.error)
    throw new Error(`Failed to load message settings: ${messageSettingsResult.error.message}`)
  if (businessHoursResult.error)
    throw new Error(`Failed to load business hours: ${businessHoursResult.error.message}`)

  const registrationType = ["booking", "queue", "both"].includes(brandingResult.data.registration_type)
    ? (brandingResult.data.registration_type as AdminKioskSettings["registrationType"])
    : DEFAULT_REGISTRATION_TYPE

  return {
    plan: tenantResult.data.plan as AdminPlan,
    slug: tenantResult.data.slug as string,
    name: tenantResult.data.name as string,
    settings: {
      timezone: settingsResult.data.timezone,
      currency: settingsResult.data.currency,
      contactEmail: settingsResult.data.contact_email,
      contactPhone: settingsResult.data.contact_phone,
      address: settingsResult.data.address,
    },
    branding: {
      displayName: brandingResult.data.display_name,
      logoUrl: brandingResult.data.logo_url,
      primaryColor: brandingResult.data.primary_color,
      secondaryColor: brandingResult.data.secondary_color,
      removePoweredBy: brandingResult.data.remove_powered_by,
      sidebarColor: brandingResult.data.admin_sidebar_color ?? null,
      sidebarTextColor: brandingResult.data.admin_sidebar_text_color ?? null,
      accentColor: brandingResult.data.admin_accent_color ?? null,
      adminTheme: brandingResult.data.admin_theme === "dark" ? "dark" : "cream",
    },
    kioskEnabled: kioskResult.data?.enabled ?? false,
    kioskSettings: {
      tagline: brandingResult.data.tagline,
      idleRefreshSeconds: brandingResult.data.idle_refresh_seconds ?? DEFAULT_IDLE_REFRESH_SECONDS,
      confirmationRefreshSeconds:
        brandingResult.data.confirmation_refresh_seconds ?? DEFAULT_CONFIRMATION_REFRESH_SECONDS,
      registrationType,
      choiceLayout:
        brandingResult.data.choice_layout === "rows" || brandingResult.data.choice_layout === "split"
          ? brandingResult.data.choice_layout
          : "cards",
      // Kept raw/nullable here (not defaulted) same as tagline above —
      // SettingsManager.tsx shows an empty field with the default as
      // placeholder text, so it's visually obvious the tenant hasn't
      // overridden it yet. The kiosk route (app/kiosk/[slug]/page.tsx) is
      // where null actually resolves to the default string that renders.
      choiceTitle: brandingResult.data.choice_title,
      bookingCardTitle: brandingResult.data.booking_card_title,
      bookingCardSubtitle: brandingResult.data.booking_card_subtitle,
      queueCardTitle: brandingResult.data.queue_card_title,
      queueCardSubtitle: brandingResult.data.queue_card_subtitle,
      serviceScreenTitle: brandingResult.data.service_screen_title,
      serviceHint: brandingResult.data.service_hint,
      // The screens after "service" and the ticket labels. These were saved by
      // updateKioskSettings() but never read back here, so the form came up empty.
      dateScreenTitle: brandingResult.data.date_screen_title ?? null,
      timeScreenTitle: brandingResult.data.time_screen_title ?? null,
      detailsScreenTitle: brandingResult.data.details_screen_title ?? null,
      ticketBookingEyebrow: brandingResult.data.ticket_booking_eyebrow ?? null,
      ticketQueueEyebrow: brandingResult.data.ticket_queue_eyebrow ?? null,
      // Details-screen fields. A null column is passed on as "not set" (undefined) so
      // detailsFieldsFrom() in KioskPanels applies the default (name + cellphone only).
      showName: brandingResult.data.kiosk_show_name ?? undefined,
      showSurname: brandingResult.data.kiosk_show_surname ?? undefined,
      showPhone: brandingResult.data.kiosk_show_phone ?? undefined,
      showEmail: brandingResult.data.kiosk_show_email ?? undefined,
      emailRequired: brandingResult.data.kiosk_email_required ?? undefined,
      showCustom: brandingResult.data.kiosk_show_custom ?? undefined,
      customLabel: brandingResult.data.kiosk_custom_label ?? null,
      customRequired: brandingResult.data.kiosk_custom_required ?? undefined,
      showWhatsAppOptIn: brandingResult.data.kiosk_show_whatsapp_optin ?? true,
      // Raw/nullable like the other wording fields: the form shows the default as placeholder.
      whatsAppOptInLabel: brandingResult.data.kiosk_whatsapp_optin_label ?? null,
    },
    // Same clear-to-default posture as kioskSettings' wording fields
    // above: *Title/*Label kept raw/nullable so SettingsManager.tsx can
    // show the hardcoded default as placeholder text rather than baking
    // it into the saved value. app/display/[slug]/actions.ts is where
    // null actually resolves to the default string DisplayScreen.tsx
    // renders — this admin-only object is never read by that route.
    displaySettings: {
      showServices: brandingResult.data.display_show_services ?? true,
      showBookings: brandingResult.data.display_show_bookings ?? true,
      showQueue: brandingResult.data.display_show_queue ?? true,
      welcomeSeconds: brandingResult.data.display_welcome_seconds ?? DEFAULT_DISPLAY_WELCOME_SECONDS,
      menuBookingsSeconds:
        brandingResult.data.display_menu_bookings_seconds ?? DEFAULT_DISPLAY_MENU_BOOKINGS_SECONDS,
      queueSeconds: brandingResult.data.display_queue_seconds ?? DEFAULT_DISPLAY_QUEUE_SECONDS,
      showSplit: brandingResult.data.display_show_split ?? false,
      splitSeconds: brandingResult.data.display_split_seconds ?? DEFAULT_DISPLAY_SPLIT_SECONDS,
      callAlertEnabled: brandingResult.data.display_call_alert_enabled ?? true,
      callAlertSeconds: brandingResult.data.display_call_alert_seconds ?? DEFAULT_DISPLAY_CALL_ALERT_SECONDS,
      menuTitle: brandingResult.data.display_menu_title,
      bookingsTitle: brandingResult.data.display_bookings_title,
      queueTitle: brandingResult.data.display_queue_title,
      nowServingLabel: brandingResult.data.display_now_serving_label,
      showQueueTicketNumber: brandingResult.data.display_queue_show_ticket_number ?? true,
      showQueueService: brandingResult.data.display_queue_show_service ?? true,
      showQueuePhone: brandingResult.data.display_queue_show_phone ?? false,
      showQueueWaitEstimate: brandingResult.data.display_queue_show_wait_estimate ?? true,
      waitRangeMinutes: brandingResult.data.display_queue_wait_range_minutes ?? 0,
      showQueueDuration: brandingResult.data.display_queue_show_duration ?? false,
      showQueueReference: brandingResult.data.display_queue_show_reference ?? true,
      showQueueSurname: brandingResult.data.display_queue_show_surname ?? true,
      showQueueEmail: brandingResult.data.display_queue_show_email ?? false,
      showQueueCustom: brandingResult.data.display_queue_show_custom ?? false,
      theme: brandingResult.data.display_theme === "light" || brandingResult.data.display_theme === "custom"
        ? brandingResult.data.display_theme
        : "dark",
      layout:
        brandingResult.data.display_layout === "board" || brandingResult.data.display_layout === "split"
          ? brandingResult.data.display_layout
          : "rotation",
      backgroundColor: brandingResult.data.display_background_color ?? null,
      tagline: brandingResult.data.display_tagline ?? null,
      waitingLabel: brandingResult.data.display_waiting_label ?? null,
      waitingEmptyText: brandingResult.data.display_waiting_empty_text ?? null,
      servingEmptyText: brandingResult.data.display_serving_empty_text ?? null,
      bookingsEmptyText: brandingResult.data.display_bookings_empty_text ?? null,
      walkInBadgeLabel: brandingResult.data.display_walkin_badge_label ?? null,
      bookingBadgeLabel: brandingResult.data.display_booking_badge_label ?? null,
      liveLabel: brandingResult.data.display_live_label ?? null,
      offlineLabel: brandingResult.data.display_offline_label ?? null,
      nextUpLabel: brandingResult.data.display_next_up_label ?? null,
      guestLabel: brandingResult.data.display_guest_label ?? null,
      servingTimerLabel: brandingResult.data.display_serving_timer_label ?? null,
      waitingTimerLabel: brandingResult.data.display_waiting_timer_label ?? null,
    },
    clockSettings: {
      theme:
        brandingResult.data.clock_theme === "light" || brandingResult.data.clock_theme === "custom"
          ? brandingResult.data.clock_theme
          : "dark",
      backgroundColor: brandingResult.data.clock_background_color ?? null,
      tagline: brandingResult.data.clock_tagline ?? null,
      title: brandingResult.data.clock_title ?? null,
      prompt: brandingResult.data.clock_prompt ?? null,
      clockedInLabel: brandingResult.data.clock_clocked_in_label ?? null,
      clockedOutLabel: brandingResult.data.clock_clocked_out_label ?? null,
      invalidPinText: brandingResult.data.clock_invalid_pin_text ?? null,
    },
    bookingSettings: {
      unifyWithQueue: bookingSettingsResult.data.unify_with_queue,
      queueLeadTimeMinutes: bookingSettingsResult.data.queue_lead_time_minutes,
      minNoticeMinutes: bookingSettingsResult.data.min_notice_minutes,
      maxAdvanceDays: bookingSettingsResult.data.max_advance_days,
      cancellationWindowMinutes: bookingSettingsResult.data.cancellation_window_minutes,
      maxServicesPerBooking: bookingSettingsResult.data.max_services_per_booking ?? 1,
      maxDatesOffered: bookingSettingsResult.data.max_dates_offered ?? 7,
      allowCustomerStaffChoice: bookingSettingsResult.data.allow_customer_staff_choice === true,
      bookingNumberPrefix: bookingSettingsResult.data.booking_number_prefix ?? "B",
      kioskPrintTicket: bookingSettingsResult.data.kiosk_print_ticket !== false,
      allowCustomerCancel: bookingSettingsResult.data.allow_customer_cancel !== false,
      allowCustomerReschedule: bookingSettingsResult.data.allow_customer_reschedule !== false,
      rescheduleDeadlineMinutes: bookingSettingsResult.data.reschedule_deadline_minutes ?? null,
      allowSameDayBookings: bookingSettingsResult.data.allow_same_day_bookings !== false,
      allowRecurringBookings: bookingSettingsResult.data.allow_recurring_bookings === true,
      requireApproval: bookingSettingsResult.data.require_approval === true,
      maxBookingsPerCustomerPerDay: bookingSettingsResult.data.max_bookings_per_customer_per_day ?? null,
      maxActiveBookingsPerCustomer: bookingSettingsResult.data.max_active_bookings_per_customer ?? 1,
      requirePayment: await readRequirePayment(supabase, tenantId),
      requireCustomerName: await readRequireCustomerName(supabase, tenantId, "booking_settings"),
      cardPaymentsConnected: await hasCardPayments(supabase, tenantId),
      queuePriorityMode: (["fifo", "priority", "hybrid"] as const).includes(bookingSettingsResult.data.queue_priority_mode)
        ? (bookingSettingsResult.data.queue_priority_mode as AdminBookingSettings["queuePriorityMode"])
        : "fifo",
    },
    queueSettings: {
      autoCallNext: queueSettingsResult.data.auto_call_next,
      maxQueueSize: queueSettingsResult.data.max_queue_size,
      notifyBeforeTurnPosition: queueSettingsResult.data.notify_before_turn_position,
      allowWalkinWhatsapp: queueSettingsResult.data.allow_walkin_whatsapp,
      allowWalkinKiosk: queueSettingsResult.data.allow_walkin_kiosk,
      // When false, walk-ins (WhatsApp/kiosk/manual) can join this
      // tenant's queue without picking a service first — some business
      // models (e.g. a single-line clinic) have nothing to choose
      // between. See queue_entries.service_id (nullable) and
      // submitKioskQueueJoin/the WhatsApp state machine, which both check
      // this flag before deciding whether to prompt for a service.
      requireServiceSelection: queueSettingsResult.data.require_service_selection,
      defaultServiceDurationMinutes: queueSettingsResult.data.default_service_duration_minutes,
      ticketNumberPrefix: queueSettingsResult.data.ticket_number_prefix,
      kioskPrintTicket: queueSettingsResult.data.kiosk_print_ticket !== false,
      maxServicesPerQueueEntry: queueSettingsResult.data.max_services_per_queue_entry ?? 1,
      allowCustomersLeave: queueSettingsResult.data.allow_customers_leave !== false,
      allowPositionCheck: queueSettingsResult.data.allow_position_check !== false,
      showEstimatedWait: queueSettingsResult.data.show_estimated_wait !== false,
      requireCustomerName: await readRequireCustomerName(supabase, tenantId, "queue_settings"),
    },
    messageSettings: {
      aiEnabledDefault: messageSettingsResult.data.ai_enabled_default,
      bookingConfirmationTemplate: messageSettingsResult.data.booking_confirmation_template,
      bookingReminderTemplate: messageSettingsResult.data.booking_reminder_template,
      queueJoinedTemplate: messageSettingsResult.data.queue_joined_template,
      queueAlmostTurnTemplate: messageSettingsResult.data.queue_almost_turn_template,
      queueCalledTemplate: messageSettingsResult.data.queue_called_template,
    },
    businessHours: (businessHoursResult.data ?? []).map((d) => ({
      dayOfWeek: d.day_of_week,
      isClosed: d.is_closed,
      openTime: d.open_time,
      closeTime: d.close_time,
    })),
  }
}

/** Reduced-column fallback for callers without settings.manage. Exists
 *  only so AdminView's header chrome (shop name/logo) and StaffManager's
 *  clock-in link (tenant slug) keep working for tenant_staff — nothing
 *  else in the settings/branding-config/kiosk/display/booking/queue/
 *  message/business-hours columns is ever queried here. displayName/
 *  logoUrl aren't treated as sensitive: both are already public on
 *  /kiosk/[slug], the same surface any customer sees.
 */
async function getTenantIdentity(
  supabase: ServerClient,
  tenantId: string,
): Promise<{
  plan: AdminPlan
  slug: string
  name: string
  settings: AdminTenantSettings | null
  branding: AdminBranding
  kioskEnabled: boolean
  kioskSettings: AdminKioskSettings | null
  displaySettings: AdminDisplaySettings | null
  clockSettings: AdminClockSettings | null
  bookingSettings: AdminBookingSettings | null
  queueSettings: AdminQueueSettings | null
  messageSettings: AdminMessageSettings | null
  businessHours: AdminBusinessHours | null
}> {
  const [tenantResult, brandingResult] = await Promise.all([
    supabase.from("tenants").select("plan, slug, name").eq("id", tenantId).single(),
    supabase
      .from("tenant_branding")
      .select("display_name, logo_url, admin_sidebar_color, admin_sidebar_text_color, admin_accent_color, admin_theme")
      .eq("tenant_id", tenantId)
      .single(),
  ])

  if (tenantResult.error) throw new Error(`Failed to load tenant identity: ${tenantResult.error.message}`)
  if (brandingResult.error) throw new Error(`Failed to load branding identity: ${brandingResult.error.message}`)

  return {
    plan: tenantResult.data.plan as AdminPlan,
    slug: tenantResult.data.slug as string,
    name: tenantResult.data.name as string,
    settings: null,
    branding: {
      displayName: brandingResult.data.display_name,
      logoUrl: brandingResult.data.logo_url,
      primaryColor: null,
      secondaryColor: null,
      removePoweredBy: false,
      // Everyone who opens the admin sees the tenant's sidebar colours, not just owners.
      sidebarColor: brandingResult.data.admin_sidebar_color ?? null,
      sidebarTextColor: brandingResult.data.admin_sidebar_text_color ?? null,
      accentColor: brandingResult.data.admin_accent_color ?? null,
      adminTheme: brandingResult.data.admin_theme === "dark" ? "dark" : "cream",
    },
    kioskEnabled: false,
    kioskSettings: null,
    displaySettings: null,
    clockSettings: null,
    bookingSettings: null,
    queueSettings: null,
    messageSettings: null,
    businessHours: null,
  }
}

// ============================================================================
// INBOX
// ============================================================================

type ConversationRow = {
  id: string
  phone: string
  customer_name: string | null
  last_message_at: string | null
}

function bucketAiState(state: string | null | undefined): AdminConversationSummary["aiState"] {
  const s = (state ?? "").toLowerCase()
  if (s === "resolved" || s === "closed") return "resolved"
  if (s === "paused") return "paused"
  if (s === "handoff" || s === "human" || s === "manual") return "handoff"
  return "active"
}

async function getInboxData(
  supabase: ServerClient,
  tenantId: string,
): Promise<{ conversations: AdminConversationSummary[]; stats: AdminInboxStats }> {
  const [conversationsResult, statesResult, messagesResult] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, phone, customer_name, last_message_at")
      .eq("tenant_id", tenantId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(100),
    // conversation_states is keyed on (tenant_id, phone) precisely because
    // phone numbers repeat across tenants — this filter isn't optional.
    supabase.from("conversation_states").select("phone, state").eq("tenant_id", tenantId),
    supabase
      .from("messages")
      .select("id, conversation_id, direction, message_text, created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(1000),
  ])

  if (conversationsResult.error) throw new Error(`Failed to load conversations: ${conversationsResult.error.message}`)
  if (statesResult.error) throw new Error(`Failed to load conversation states: ${statesResult.error.message}`)
  if (messagesResult.error) throw new Error(`Failed to load messages: ${messagesResult.error.message}`)

  const conversationRows = (conversationsResult.data ?? []) as ConversationRow[]
  const stateByPhone = new Map((statesResult.data ?? []).map((s) => [s.phone, s.state as string | null]))
  const messages = messagesResult.data ?? []

  const previewByConversation = new Map<string, { text: string | null; at: string }>()
  const countByConversation = new Map<string, number>()
  for (const m of messages) {
    countByConversation.set(m.conversation_id, (countByConversation.get(m.conversation_id) ?? 0) + 1)
    if (!previewByConversation.has(m.conversation_id)) {
      previewByConversation.set(m.conversation_id, { text: m.message_text, at: m.created_at })
    }
  }

  const conversations: AdminConversationSummary[] = conversationRows.map((c) => ({
    id: c.id,
    phone: c.phone,
    customerName: c.customer_name,
    lastMessagePreview: previewByConversation.get(c.id)?.text ?? null,
    lastMessageAt: c.last_message_at ?? previewByConversation.get(c.id)?.at ?? null,
    aiState: bucketAiState(stateByPhone.get(c.phone)),
    messageCount: countByConversation.get(c.id) ?? 0,
  }))

  const dayBuckets = new Map<string, { incoming: number; outgoing: number }>()
  const days: string[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setUTCDate(d.getUTCDate() - i)
    const key = d.toISOString().slice(0, 10)
    days.push(key)
    dayBuckets.set(key, { incoming: 0, outgoing: 0 })
  }
  for (const m of messages) {
    const key = m.created_at.slice(0, 10)
    const bucket = dayBuckets.get(key)
    if (!bucket) continue
    if (m.direction === "incoming") bucket.incoming += 1
    else bucket.outgoing += 1
  }
  const volumeByDay = days.map((date) => ({ date, ...dayBuckets.get(date)! }))

  const topCustomers = [...conversations]
    .sort((a, b) => b.messageCount - a.messageCount)
    .slice(0, 5)
    .filter((c) => c.messageCount > 0)
    .map((c) => ({ name: c.customerName ?? c.phone, phone: c.phone, messageCount: c.messageCount }))

  const stats: AdminInboxStats = {
    totalConversations: conversations.length,
    aiActiveCount: conversations.filter((c) => c.aiState === "active").length,
    needsHumanCount: conversations.filter((c) => c.aiState === "handoff").length,
    volumeByDay,
    topCustomers,
  }

  return { conversations, stats }
}

const EMPTY_INBOX: { conversations: AdminConversationSummary[]; stats: AdminInboxStats } = {
  conversations: [],
  stats: { totalConversations: 0, aiActiveCount: 0, needsHumanCount: 0, volumeByDay: [], topCustomers: [] },
}

/**
 * booking_settings.require_payment, read on its own so the admin page still loads if the paid-bookings migration
 * (supabase/proposed/booking_payments.sql) has not been applied yet: a missing column simply means "off".
 */
async function readRequireCustomerName(supabase: ServerClient, tenantId: string, table: "booking_settings" | "queue_settings"): Promise<boolean> {
  const { data, error } = await supabase.from(table).select("require_customer_name").eq("tenant_id", tenantId).maybeSingle()
  if (error) return true // column missing (migration not applied yet) or read failed: keep asking for the name
  return data?.require_customer_name !== false
}

async function readRequirePayment(supabase: ServerClient, tenantId: string): Promise<boolean> {
  const { data, error } = await supabase.from("booking_settings").select("require_payment").eq("tenant_id", tenantId).maybeSingle()
  if (error) return false
  return data?.require_payment === true
}

/** Whether the shop can take a card payment right now (a provider is connected and can charge the shop's currency). */
async function hasCardPayments(supabase: ServerClient, tenantId: string): Promise<boolean> {
  try {
    return (await getCardOption(supabase, tenantId)) !== null
  } catch {
    return false
  }
}

export default async function AdminPage() {
  // Redirects to /login if there's no session or no active tenant
  // membership — see layout.tsx, which already calls this once per
  // request; React's cache() means this call is free.
  const { tenantId } = await requireTenantMember()

  const supabase = getSupabaseServerClient()

  if (!supabase) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-2xl text-stone-900">Admin isn&apos;t configured</h1>
        <p className="mt-3 text-stone-600">
          Set <code className="rounded bg-stone-100 px-1.5 py-0.5 text-sm">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="rounded bg-stone-100 px-1.5 py-0.5 text-sm">SUPABASE_SERVICE_ROLE_KEY</code> to use this
          page.
        </p>
      </main>
    )
  }

  // Resolved once per request, same cache() pattern as requireTenantMember
  // — see AdminStaffPermissions' doc comment in types.ts. Staff/payroll
  // data fetched below is shaped around this: hourlyRate is only
  // requested from the DB at all when payrollView is true.
  //
  // getTenantPermissions() takes the specific permission keys to check
  // (batched into one round trip internally) and returns a Set of the
  // ones granted — it does NOT return flat booleans, so that Set is
  // converted into AdminStaffPermissions' shape here. The try/catch is
  // kept as a safety net (a transient RPC failure degrades to "no staff/
  // payroll/settings/services access" for this one request rather than
  // 500ing the whole page) now that the call itself is actually correct.
  const ADMIN_PERMISSION_KEYS: PermissionKey[] = [
    "staff.view",
    "staff.manage",
    "payroll.view",
    "payroll.manage",
    "settings.manage",
    "services.manage",
    // Only used to decide whether the Monitor tab has a Booking / Queue section to show.
    "bookings.view",
    "queue.view",
    "analytics.view",
    "shisha.view",
    "shisha.operate",
    "shisha.manage",
    "shifts.view",
    "wallet.view",
    "wallet.operate",
    "wallet.manage",
    // Events & ticketing (its own module). Same batched lookup.
    "events.view",
    "events.manage",
    "tickets.view",
    "tickets.manage",
    "tickets.issue",
    "tickets.scan",
    // VVIP tables (their own module switch; needs Events). Same batched lookup.
    "vvip.view",
    "vvip.operate",
    "vvip.manage",
    // Order management (its own module). Same batched lookup.
    "orders.view",
    "orders.operate",
    "orders.manage",
    // Lounge (its own module switch). Same batched lookup.
    "lounge.view",
    "lounge.operate",
    "lounge.manage",
  ]

  const NO_EVENTS_PERMISSIONS: EventsPermissions = {
    eventsView: false,
    eventsManage: false,
    ticketsView: false,
    ticketsManage: false,
    ticketsIssue: false,
    ticketsScan: false,
  }
  let eventsPermissions: EventsPermissions = NO_EVENTS_PERMISSIONS

  const NO_VVIP_PERMISSIONS: VvipPermissions = { view: false, operate: false, manage: false }
  let vvipPermissions: VvipPermissions = NO_VVIP_PERMISSIONS

  let ordersPermissions: OrdersPermissions = NO_ORDERS_PERMISSIONS
  let loungePermissions: LoungePermissions = NO_LOUNGE_PERMISSIONS

  let permissions: AdminStaffPermissions
  let monitorGranted = new Set<PermissionKey>()
  try {
    const { granted } = await getTenantPermissions(ADMIN_PERMISSION_KEYS)
    monitorGranted = granted
    permissions = {
      staffView: granted.has("staff.view"),
      staffManage: granted.has("staff.manage"),
      payrollView: granted.has("payroll.view"),
      payrollManage: granted.has("payroll.manage"),
      settingsManage: granted.has("settings.manage"),
      servicesManage: granted.has("services.manage"),
      analyticsView: granted.has("analytics.view"),
      shishaView: granted.has("shisha.view"),
      shishaOperate: granted.has("shisha.operate"),
      shishaManage: granted.has("shisha.manage"),
      shiftsView: granted.has("shifts.view"),
      walletView: granted.has("wallet.view"),
      walletOperate: granted.has("wallet.operate"),
      walletManage: granted.has("wallet.manage"),
    }
    eventsPermissions = {
      eventsView: granted.has("events.view"),
      eventsManage: granted.has("events.manage"),
      ticketsView: granted.has("tickets.view"),
      ticketsManage: granted.has("tickets.manage"),
      ticketsIssue: granted.has("tickets.issue"),
      ticketsScan: granted.has("tickets.scan"),
    }
    vvipPermissions = {
      view: granted.has("vvip.view"),
      operate: granted.has("vvip.operate"),
      manage: granted.has("vvip.manage"),
    }
    ordersPermissions = {
      view: granted.has("orders.view"),
      operate: granted.has("orders.operate"),
      manage: granted.has("orders.manage"),
    }
    loungePermissions = {
      view: granted.has("lounge.view"),
      operate: granted.has("lounge.operate"),
      manage: granted.has("lounge.manage"),
    }
  } catch (err) {
    console.error("[admin] getTenantPermissions failed — falling back to no staff/payroll/settings/services access", err)
    permissions = {
      staffView: false,
      staffManage: false,
      payrollView: false,
      payrollManage: false,
      settingsManage: false,
      servicesManage: false,
      analyticsView: false,
      shishaView: false,
      shishaOperate: false,
      shishaManage: false,
      shiftsView: false,
      walletView: false,
      walletOperate: false,
      walletManage: false,
    }
  }

  // Which products/add-ons this shop runs (tenant_modules, switched by the
  // platform admin). A module that's OFF takes its permissions away for this
  // request, so its tab, buttons and data never reach the browser, even for an
  // owner. Fails closed: a lookup error means everything optional is off.
  // Booking and Queue also skip their data loads below.
  const products = await getEnabledProducts(supabase, tenantId)
  // ONE resolver (database: modules + module_requires): a module counts only if its own switch is on AND its
  // parents are (shifts/payroll/clock-in need staff, events needs Passport, ...). Fails closed.
  const mods = await getEffectiveModules(tenantId)
  if (!mods.on("payroll")) permissions = { ...permissions, payrollView: false, payrollManage: false }
  if (!mods.on("shisha")) permissions = { ...permissions, shishaView: false, shishaOperate: false, shishaManage: false }
  if (!mods.on("shifts")) permissions = { ...permissions, shiftsView: false }
  // Passport (customer wallet) is its own module (tenant_modules key "wallet"), switched by the platform admin.
  const walletOn = mods.on("wallet")
  if (!walletOn) permissions = { ...permissions, walletView: false, walletOperate: false, walletManage: false }
  // Events needs its own switch AND Passport (module_requires: events -> wallet).
  const eventsEnabled = mods.on("events")
  if (!eventsEnabled) eventsPermissions = NO_EVENTS_PERMISSIONS
  // VVIP is its own add-on switch and needs Events (module_requires: vvip -> events -> wallet), so Passport
  // controls it through Events. Off = same fail-closed zeroing, even for an owner.
  const vvipEnabled = mods.on("vvip")
  if (!vvipEnabled) vvipPermissions = NO_VVIP_PERMISSIONS
  // Order management is its own module switch. Off = same fail-closed zeroing, even for an owner.
  const ordersEnabled = mods.on("orders")
  // POS (Booking / Queue shops) shares the product list and stock take, not the online shop.
  const posEnabled = mods.on("pos")
  const catalogueEnabled = ordersEnabled || posEnabled
  if (!catalogueEnabled) ordersPermissions = NO_ORDERS_PERMISSIONS
  // Lounge needs its switch AND a Shisha plan that includes it. Off = same fail-closed zeroing, even for an owner.
  const loungeEnabled = mods.on("lounge") && (await isLoungeEnabled(supabase, tenantId))
  if (!loungeEnabled) loungePermissions = NO_LOUNGE_PERMISSIONS
  // Fetched only when the module is on AND the caller can see it. A failed load is logged and
  // surfaced in the page (initialOrdersError) instead of silently hiding the whole area.
  let initialOrdersData: OrdersData | null = null
  let initialOrdersError: string | null = null
  if (catalogueEnabled && ordersPermissions.view) {
    try {
      initialOrdersData = await loadOrdersData(supabase, tenantId, { catalogueOnly: !ordersEnabled })
    } catch (err) {
      console.error("[admin] loadOrdersData failed", err)
      initialOrdersError = err instanceof Error ? err.message : "Couldn't load order management."
    }
  }

  // Services and full Settings data are owner-only. A tenant_staff caller
  // never triggers getAllServices()/getSettingsData() at all for this
  // request — not just "doesn't receive the data" but "the data is never
  // fetched" — getTenantIdentity() is the only thing a non-
  // settings.manage caller pays for.
  // Timezone + ticket prefix first (cheap, non-sensitive, never throws): the
  // bookings window and the "done today" queue boundary are both defined in
  // the shop's own timezone, not UTC.
  const displayContext = await loadDisplayContext(supabase, tenantId)
  const { timezone } = displayContext

  const [bookings, queue, services, staff, inbox, settingsData] = await Promise.all([
    products.booking ? getBookingsWindow(supabase, tenantId, timezone) : Promise.resolve<AdminBooking[]>([]),
    products.queue ? loadQueueEntries(supabase, tenantId, displayContext) : Promise.resolve<AdminQueueEntry[]>([]),
    permissions.servicesManage ? getAllServices(supabase, tenantId) : Promise.resolve<AdminService[]>([]),
    // Full contact details only for people who manage staff or payroll; every
    // other team member gets names and job titles (getAllStaff explains why).
    getAllStaff(
      supabase,
      tenantId,
      permissions.payrollView,
      permissions.staffManage,
      permissions.staffManage || permissions.payrollView,
    ),
    // Inbox = customer phone numbers, message previews and volume
    // analytics. Owner-only for now (settings.manage is the closest
    // existing owner-only key); swap for a dedicated inbox.view key if
    // you add one.
    permissions.settingsManage ? getInboxData(supabase, tenantId) : Promise.resolve(EMPTY_INBOX),
    permissions.settingsManage ? getSettingsData(supabase, tenantId) : getTenantIdentity(supabase, tenantId),
  ])

  // Same hotfix posture as permissions above — staff_shifts is another
  // brand-new query I added without confirming against your actual
  // schema. Falling back to "nobody's clocked in" rather than crashing
  // the whole page if this table/join doesn't match what's really there.
  let activeShifts: AdminStaffShift[] = []
  try {
    // Who's clocked in right now is a staff.manage view (it sits next to
    // the Force clock out button) — never fetched for anyone else.
    if (permissions.staffManage) activeShifts = await getActiveShifts(supabase, tenantId)
  } catch (err) {
    console.error("[admin] getActiveShifts failed — falling back to empty list", err)
  }

  // Custom sidebar colours need the 'branding' plan module, same as the kiosk's
  // brand colours: stored values are ignored (not deleted) without it.
  const brandingEntitled = await tenantHasModule(supabase, tenantId, MODULE_KEYS.branding).catch(() => false)
  // Shisha and Shifts: the tenant_modules switch was applied to `permissions`
  // above (products.shisha / products.shifts), so permission == switch AND permission.
  // Every action re-checks both server-side.
  const shishaEnabled = permissions.shishaView
  const shiftsEnabled = permissions.shiftsView
  // WhatsApp staff notifications: only offered when the shop has the WhatsApp module on.
  const whatsappEnabled = mods.on("whatsapp")

  // Monitor tab: exists only when at least one module the shop runs has a monitor section this caller may see.
  // Same rules as loadMonitor() in ./monitor/monitor-actions.ts (module effectively ON + that module's view
  // permission); that action re-checks every section, so this only decides whether the tab is shown.
  const tenantMonitorEnabled =
    (eventsEnabled && eventsPermissions.eventsView) ||
    (vvipEnabled && vvipPermissions.view && eventsPermissions.eventsView) ||
    (shishaEnabled && permissions.shishaView) ||
    (ordersEnabled && ordersPermissions.view) ||
    (walletOn && permissions.walletView) ||
    (products.booking && monitorGranted.has("bookings.view")) ||
    (products.queue && monitorGranted.has("queue.view"))

  const adminBranding: AdminBranding = brandingEntitled
    ? settingsData.branding
    : { ...settingsData.branding, sidebarColor: null, sidebarTextColor: null, accentColor: null }

  return (
    <AdminView
      initialBookings={bookings}
      initialQueue={queue}
      timezone={timezone}
      initialServices={services}
      initialStaff={staff}
      initialActiveShifts={activeShifts}
      staffPermissions={permissions}
      bookingEnabled={products.booking}
      queueEnabled={products.queue}
      tenantMonitorEnabled={tenantMonitorEnabled}
      shishaEnabled={shishaEnabled}
      shiftsEnabled={shiftsEnabled}
      eventsEnabled={eventsEnabled}
      eventsPermissions={eventsPermissions}
      vvipEnabled={vvipEnabled}
      vvipPermissions={vvipPermissions}
      ordersEnabled={ordersEnabled}
      posEnabled={posEnabled}
      ordersPermissions={ordersPermissions}
      loungeEnabled={loungeEnabled}
      loungePermissions={loungePermissions}
      initialOrdersData={initialOrdersData}
      initialOrdersError={initialOrdersError}
      whatsappEnabled={whatsappEnabled}
      staffEnabled={["staff", "booking", "queue", "shisha", "lounge", "shifts", "payroll"].some((k) => mods.on(k))}
      settingsModules={mods.flags()}
      initialConversations={inbox.conversations}
      initialInboxStats={inbox.stats}
      initialPlan={settingsData.plan}
      tenantSlug={settingsData.slug}
      tenantName={settingsData.name}
      initialTenantSettings={settingsData.settings}
      initialBranding={adminBranding}
      initialKioskEnabled={settingsData.kioskEnabled}
      initialKioskSettings={settingsData.kioskSettings}
      initialDisplaySettings={settingsData.displaySettings}
      initialClockSettings={settingsData.clockSettings}
      initialBookingSettings={settingsData.bookingSettings}
      initialQueueSettings={settingsData.queueSettings}
      initialMessageSettings={settingsData.messageSettings}
      voiceNotesSlot={settingsData.messageSettings ? <VoiceNotesSetting /> : null}
      initialBusinessHours={settingsData.businessHours}
    />
  )
}
