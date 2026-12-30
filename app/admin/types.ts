// app/admin/types.ts
//
// Shared shapes for the shop-owner admin view. Kept separate from
// booking.ts's internal BookingServiceOffer/BookingSlot types since those
// are shaped for the WhatsApp conversation flow, not table display.

export interface AdminService {
  id: string
  name: string
  price: number
  durationMinutes: number
  active: boolean
}

/** Base staff profile — everything gated behind staff.view. Deliberately
 *  excludes hourlyRate: compensation data is payroll.view territory (see
 *  AdminStaffPermissions / the `permissions.key` rows added by the
 *  staff_payroll_activity_log_and_granular_permissions migration), so a
 *  staff.view-only caller must never receive it, not even as `null`. */
export interface AdminStaff {
  id: string
  name: string
  active: boolean
  jobTitle: string | null
  phone: string | null
  email: string | null
  /** Current PIN, shown back in the edit form (this is an admin-only
   *  screen, same posture as showing any other tenant setting). Staff use
   *  this PIN to clock in/out at the public /clock/[slug] pad. */
  clockInPin: string | null
  /** True when this staff member has a sign-in (staff.profile_id is set).
   *  Not sensitive: it only drives the "can sign in" hint in the UI. */
  hasLogin: boolean
  /** WhatsApp notifications: staff consent ("opted in") and whether the
   *  number they'll be messaged on has been confirmed by a "YES" reply. */
  whatsappOptIn: boolean
  whatsappVerified: boolean
  /** A verification message was sent and we're waiting for their "YES". */
  whatsappVerificationPending: boolean
  /** Present ONLY when the caller has payroll.view — app/admin/page.tsx's
   *  getAllStaff() adds this key conditionally rather than always
   *  including it as null, so the key's mere presence is meaningful.
   *  Check with `"hourlyRate" in member`, not `member.hourlyRate != null`
   *  (a real rate can legitimately be null — "not yet set"). */
  hourlyRate?: number | null
}

/** Payload shape for addStaff()/updateStaff() in actions.ts. clockInPin as
 *  an empty string means "no PIN" on create and "leave unchanged" on
 *  update — see updateStaff's implementation.
 *
 *  hourlyRate is optional and permission-gated independently of the rest
 *  of this input: setting it (to a number OR to null) always requires
 *  payroll.manage in addition to staff.manage, checked server-side in
 *  actions.ts. Omit the key entirely (don't include `hourlyRate:
 *  undefined` in the object you send) when the signed-in user doesn't
 *  have payroll.manage — updateStaff() then leaves hourly_rate untouched,
 *  and addStaff() defaults it to null. StaffManager.tsx only renders the
 *  rate field at all when the `payrollManage` permission flag is true. */
export interface AdminStaffInput {
  name: string
  jobTitle: string
  phone: string
  email: string
  clockInPin: string
  /** Optional. Non-empty = create a sign-in for this person (needs `email`)
   *  with this as their password, or reset it if they already have one.
   *  Empty/omitted = leave login access untouched. Min 8 characters. */
  loginPassword?: string
  /** Staff member agreed to get WhatsApp notifications about their shifts. */
  whatsappOptIn?: boolean
  hourlyRate?: number | null
}

/** Permission flags resolved once per request in app/admin/page.tsx (see
 *  getTenantPermissions() in lib/tenant/require-tenant-permission.ts) and
 *  threaded down through AdminView into every staff/payroll/activity-log
 *  component. These gate which tabs, fields, and action buttons render —
 *  the actual enforcement lives server-side in actions.ts and RLS; this
 *  is purely "don't show controls the server will reject anyway". */
export interface AdminStaffPermissions {
  staffView: boolean
  staffManage: boolean
  payrollView: boolean
  payrollManage: boolean
  settingsManage: boolean
  servicesManage: boolean
  /** analytics.view — shows the Analytics tab. The server action in
   *  app/admin/analytics/actions.ts re-checks it; this only hides the tab. */
  analyticsView: boolean
  /** shisha.view / shisha.operate / shisha.manage — resolved in app/admin/page.tsx. */
  shishaView: boolean
  shishaOperate: boolean
  shishaManage: boolean
  /** shifts.view — shows the Shifts tab (also needs the shifts module on the plan). Managers additionally hold shifts.manage, re-checked server-side. */
  shiftsView: boolean
  /** wallet.view / wallet.operate / wallet.manage (Passport, the customer wallet) — resolved in app/admin/page.tsx,
   *  and all false when the shop's Passport module is switched off. */
  walletView: boolean
  walletOperate: boolean
  walletManage: boolean
}

/** A currently-open row in staff_shifts, joined with the staff member's
 *  name for display in StaffManager.tsx's "Currently clocked in" panel. */
export interface AdminStaffShift {
  id: string
  staffId: string
  staffName: string
  /** ISO timestamp */
  loginTime: string
}

/** queue_entries row as shown in the admin. page.tsx/admin-data.ts load
 *  waiting + called entries plus entries finished today ("done"); cancelled
 *  entries are never sent (removeFromQueue deletes the row). */
export interface AdminQueueEntry {
  id: string
  status: "waiting" | "called" | "done" | "cancelled"
  /** ISO timestamp */
  joinedAt: string
  /** ISO timestamp, set when status moved to 'called'. */
  calledAt: string | null
  /** ISO timestamp, set when status moved to 'done'. */
  completedAt: string | null
  /** queue_entries.source CHECK: 'walk_in' | 'booking'. */
  source: "walk_in" | "booking"
  /** Raw integer (nullable). Null for entries promoted from a booking by the
   *  promote_bookings_to_queue() cron job (see "KNOWN GAP" in
   *  lib/services/queue.ts's joinQueue doc comment). */
  ticketNumber: number | null
  /** Formatted server-side with formatQueueTicketNumber() + the tenant's
   *  prefix, e.g. "Q007". Null when ticketNumber is null. */
  ticketLabel: string | null
  /** bookings.booking_reference for entries promoted from a booking (they have
   *  no ticket number, so the admin shows this in its place); null for walk-ins. */
  bookingReference: string | null
  /** The booking's own ticket number (e.g. "B0012") for promoted bookings; shown in place of a queue ticket. */
  bookingTicketLabel: string | null
  /** 1-based place in line from getQueueSimulation() — the ONE source of
   *  queue order. It honours booking_settings.queue_priority_mode, so under
   *  'priority' it can differ from joined_at order. Called entries are
   *  numbered ahead of waiting ones. Null for done entries, or if the
   *  simulation was unavailable (callers then fall back to joined_at). */
  position: number | null
  /** Simulated minutes until this entry's turn (a heuristic — see
   *  queue.ts). Null when unavailable or not waiting. */
  etaMinutes: number | null
  /** 'hybrid' mode only: a promoted booking whose simulated start is later
   *  than its appointment time. */
  runningLate: boolean
  /** Set when the entry was promoted from a booking. */
  bookingId: string | null
  /** null when the entry was created without a service. */
  serviceId: string | null
  serviceName: string
  customerName: string | null
  customerPhone: string
}

export interface AdminBooking {
  id: string
  /** null is possible in the DB (bookings.service_id is nullable). */
  serviceId: string | null
  staffId: string
  /** ISO timestamp */
  startTime: string
  /** ISO timestamp */
  endTime: string
  status: "confirmed" | "awaiting_payment" | "pending_approval" | "cancelled" | "completed"
  bookingReference: string
  /** Running per-shop ticket, e.g. "B0012". Null for bookings made before ticket numbers existed. */
  ticketLabel: string | null
  serviceName: string
  staffName: string
  /** null when the customer has never given a name (see booking.ts's
   *  BOOKING_STATE_AWAITING_NAME flow — booking without a name is valid). */
  customerName: string | null
  customerPhone: string
}

// ============================================================================
// INBOX (ported from the old whatsapp-admin.html/admin.js standalone panel —
// see InboxManager.tsx's file header for what was kept vs cut)
// ============================================================================

/** Bucketed from conversation_states.state — mirrors admin.js's
 *  AI_OFF_STATES/CLOSED_STATES grouping, collapsed to the 4 states the
 *  admin UI actually acts on. */
export type AdminAiState = "active" | "paused" | "handoff" | "resolved"

export interface AdminConversationSummary {
  id: string
  phone: string
  customerName: string | null
  lastMessagePreview: string | null
  /** ISO timestamp, null when there's no message yet. */
  lastMessageAt: string | null
  aiState: AdminAiState
  /** Count within the recent-message sample used to build the inbox (see
   *  page.tsx's getInboxConversations) — a floor, not an exact lifetime
   *  total, for any conversation older than that window. */
  messageCount: number
}

export interface AdminMessage {
  id: string
  direction: "incoming" | "outgoing"
  text: string | null
  /** ISO timestamp */
  createdAt: string
}

export interface AdminInboxStats {
  totalConversations: number
  aiActiveCount: number
  needsHumanCount: number
  /** Last 7 days, oldest first. */
  volumeByDay: Array<{ date: string; incoming: number; outgoing: number }>
  topCustomers: Array<{ name: string; phone: string; messageCount: number }>
}

// ============================================================================
// SETTINGS (General info / Kiosk / Display / Private Label tab)
// ============================================================================

/** Mirrors tenants.plan. Manually flipped in Supabase until billing is wired
 *  up — see the migration comment on the column itself. Gates whether
 *  AdminBranding.removePoweredBy can be set to true. */
export type AdminPlan = "free" | "solo" | "growth" | "business"

/** tenant_settings, one row per tenant. */
export interface AdminTenantSettings {
  timezone: string
  currency: string
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
}

/** tenant_branding, one row per tenant. removePoweredBy can only be true
 *  when the tenant's plan is 'business' — enforced in settings-actions.ts
 *  and, as a backstop, by a DB trigger on the column itself.
 *
 *  This is the single source of truth for how the shop is branded across
 *  every customer-facing surface (kiosk, booking/queue confirmations,
 *  WhatsApp). It's edited in exactly one place in the admin UI — the
 *  Private Label tab (see PrivateLabelPanel / BrandingFields in
 *  SettingsManager.tsx) — via updateBranding()/uploadLogo()/removeLogo().
 *  Other tabs (Kiosk) read this data but must never render their own copy
 *  of these controls. */
export interface AdminBranding {
  displayName: string | null
  logoUrl: string | null
  primaryColor: string | null
  secondaryColor: string | null
  removePoweredBy: boolean
  /** Admin dashboard sidebar colours (tenant_branding.admin_*). null = built-in
   *  look. Optional so loaders that don't send them still compile. Part of the
   *  'branding' plan module, like primary/secondary. See sidebar-theme.ts. */
  sidebarColor?: string | null
  sidebarTextColor?: string | null
  accentColor?: string | null
  /** Dashboard look: 'cream' (default) or 'dark' (Rands). tenant_branding.admin_theme. */
  adminTheme?: "cream" | "dark" | null
}

/** Which paths the public kiosk offers. Mirrors
 *  tenant_branding.registration_type (migration_kiosk_settings.sql) and
 *  app/kiosk/[slug]/page.tsx's KioskRegistrationType — kept as its own
 *  named type here (rather than admin code importing the kiosk route's
 *  type directly) so nothing outside app/kiosk/[slug]/ ever has to import
 *  from that route's page.tsx. Cross-importing from a Next.js page/layout
 *  file into unrelated server code (e.g. a "use server" actions file) is
 *  fragile — it pulls that file into a module graph it doesn't belong to
 *  — so admin code (settings-actions.ts, SettingsManager.tsx) should
 *  import this type from here instead. */
export type AdminKioskRegistrationType = "booking" | "queue" | "both"

/** tenant_branding's kiosk-behavior columns, one row per tenant. Separate
 *  from AdminBranding (and saved by its own action, updateKioskSettings)
 *  because these fields are plan-agnostic kiosk mechanics, not brand
 *  identity — see the Kiosk tab in SettingsManager.tsx. */
export interface AdminKioskSettings {
  /** null/empty falls back to "Tap anywhere to check in" — see
   *  app/kiosk/[slug]/page.tsx's DEFAULT_TAGLINE. */
  tagline: string | null
  /** Seconds of inactivity before the kiosk resets to welcome. 10–600. */
  idleRefreshSeconds: number
  /** Seconds the ticket confirmation screen stays up before auto-returning
   *  to welcome. 3–120. */
  confirmationRefreshSeconds: number
  registrationType: AdminKioskRegistrationType
  /** Look of the first screen when both paths are on. Optional; missing = cards. */
  choiceLayout?: "cards" | "rows" | "split"

  // -- Screen wording (multi-tenant copy customization) --------------------
  // Every field below is null/empty-safe: an unset value falls back to the
  // same English copy the kiosk always used to hardcode, resolved in
  // app/kiosk/[slug]/page.tsx (DEFAULT_CHOICE_TITLE etc.) the same way
  // tagline/colors already fall back. Only rendered on the kiosk when
  // registrationType === "both" shows the choice screen at all, but a
  // tenant can still set them ahead of switching registrationType later.

  /** Heading on the book-vs-queue choice screen. Defaults to
   *  "How can we help you today?". */
  choiceTitle: string | null
  /** Title on the "book a time" card. Defaults to "Book a time". */
  bookingCardTitle: string | null
  /** Subtitle on the "book a time" card. Defaults to "Pick a date and
   *  time that works for you". */
  bookingCardSubtitle: string | null
  /** Title on the "join the queue" card. Defaults to "Join the queue". */
  queueCardTitle: string | null
  /** Subtitle on the "join the queue" card. Defaults to "Walk in now and
   *  we'll call you". */
  queueCardSubtitle: string | null
  /** Heading on the service-picker screen (the screen right after the
   *  choice screen, or right after welcome on a booking-only/queue-only
   *  kiosk). Defaults to "What are you here for?". */
  serviceScreenTitle: string | null
  /** Line under the service heading when customers may pick several services. "{max}" becomes the limit. Optional: blank means the default wording. */
  serviceHint?: string | null
  // Optional so a loader that doesn't send them yet still compiles; KioskPanels
  // treats a missing value as "use the default".
  dateScreenTitle?: string | null
  timeScreenTitle?: string | null
  detailsScreenTitle?: string | null
  ticketBookingEyebrow?: string | null
  ticketQueueEyebrow?: string | null

  // -- Details screen fields (what the customer is asked for right before
  // "Confirm"). Shape, defaults and validation: lib/kiosk/detailsFields.ts.
  // Optional so a loader that doesn't send them yet still compiles; a missing
  // value means the default (name + cellphone only). Backed by
  // tenant_branding.kiosk_* (sql/migration_kiosk_details_fields.sql).
  showName?: boolean
  showSurname?: boolean
  /** Always true for now: bookings and the queue identify a customer by their number. */
  showPhone?: boolean
  showEmail?: boolean
  emailRequired?: boolean
  showCustom?: boolean
  /** The custom question, e.g. "Car registration". Max 40 characters. */
  customLabel?: string | null
  customRequired?: boolean
  /** Show the WhatsApp opt-in tick box on the details screen
   *  (tenant_branding.kiosk_show_whatsapp_optin, default true). */
  showWhatsAppOptIn?: boolean
  /** Wording of that tick box; null/empty = default text
   *  (tenant_branding.kiosk_whatsapp_optin_label). */
  whatsAppOptInLabel?: string | null
}

/** tenant_branding's Display-TV columns, one row per tenant. Backs the
 *  ambient waiting-area TV at /display/[slug] (app/display/[slug]/
 *  DisplayScreen.tsx), configured from its own Display tab in
 *  SettingsManager.tsx (separate from Kiosk — different physical device,
 *  different job: kiosk is customer-operated, this is a passive rotating
 *  screen) and saved via updateDisplaySettings().
 *
 *  The TV shows the welcome/branding slide exactly once per tab session
 *  (for welcomeSeconds), then rotates indefinitely through whichever of
 *  services/bookings/queue are both enabled here AND have data —
 *  DisplayScreen.tsx enforces the "only once" part, this type just
 *  carries the duration. Services and bookings share one rotation
 *  duration (menuBookingsSeconds); queue gets its own, typically longer,
 *  duration (queueSeconds). */
export interface AdminDisplaySettings {
  showServices: boolean
  showBookings: boolean
  showQueue: boolean
  /** Seconds the one-time welcome slide shows before the rotation starts.
   *  2–30. */
  welcomeSeconds: number
  /** Seconds each of the services and bookings slides shows during
   *  rotation. 3–120. */
  menuBookingsSeconds: number
  /** Seconds the live queue slide shows during rotation. 3–300. */
  queueSeconds: number
  /** Rotation only: include the Split screen (Now serving | still to come) as
   *  a slide. Off by default so existing rotations don't change. */
  showSplit: boolean
  /** Seconds the Split screen slide shows during rotation. 3–300. */
  splitSeconds: number
  /** Full-screen takeover on the TV when a customer is called (both
   *  layouts). Independent of the rotation timings above. */
  callAlertEnabled: boolean
  /** Seconds each called ticket stays full screen. 3–60. */
  callAlertSeconds: number

  // -- Look -----------------------------------------------------------------
  // "dark"/"light" are built-in looks; "custom" uses backgroundColor.
  // "rotation" is the classic welcome -> services -> bookings -> queue
  // slideshow; "board" is BoardScreen.tsx's always-on columns-of-tickets
  // layout; "split" is SplitScreen.tsx's Now serving (left) / still to come
  // (right) layout. No rotation timing applies to board or split.
  theme: "dark" | "light" | "custom"
  layout: "rotation" | "board" | "split"
  /** Hex (#RRGGBB). Only meaningful when theme === "custom". */
  backgroundColor: string | null
  /** Shown under the business name on the welcome slide. Deliberately its
   *  own field, separate from the kiosk's tagline (AdminKioskSettings.
   *  tagline, "Tap anywhere to check in") -- that wording never belongs on
   *  a screen nobody can tap. Null/empty means no tagline shown. */
  tagline: string | null

  // -- Wording (same clear-to-default posture as AdminKioskSettings' -----
  // screen wording above: null/empty falls back to the hardcoded English
  // copy DisplayScreen.tsx has always used, resolved there the same way
  // the kiosk's DEFAULT_CHOICE_TITLE etc. are.

  /** Heading on the services/menu slide. Defaults to "On the menu". */
  menuTitle: string | null
  /** Heading on the upcoming-bookings slide. Defaults to
   *  "Upcoming bookings". */
  bookingsTitle: string | null
  /** Heading on the live-queue slide. Defaults to "Live queue". */
  queueTitle: string | null
  /** Label above the "being served now" list on the queue slide. Defaults
   *  to "Now serving". */
  nowServingLabel: string | null
  /** Heading on the board layout's "waiting" column only. Defaults to "Waiting". */
  waitingLabel: string | null
  /** Board layout only. Empty-state text per column, and the badge shown on tickets
   *  by origin. Null/empty falls back to the English default. */
  waitingEmptyText: string | null
  servingEmptyText: string | null
  bookingsEmptyText: string | null
  walkInBadgeLabel: string | null
  bookingBadgeLabel: string | null
  // Split screen wording (null = built-in default)
  liveLabel: string | null
  offlineLabel: string | null
  nextUpLabel: string | null
  guestLabel: string | null
  servingTimerLabel: string | null
  waitingTimerLabel: string | null

  // -- Queue slide, per-entry fields ---------------------------------------
  // Independent of showQueue above (whole-screen on/off). showQueuePhone
  // defaults to false: app/display/[slug]/actions.ts always sends a
  // masked number when this is on (e.g. "071 *** **34"), never the raw
  // value, since the display route is public and unauthenticated -- this
  // flag only controls whether that masked string is sent at all.
  showQueueTicketNumber: boolean
  showQueueService: boolean
  showQueuePhone: boolean
  showQueueWaitEstimate: boolean
  /** Show the estimated wait as a range. 0 = one figure ("~19 min"); 2-30 = a window of that
   *  many minutes ending at the estimate (5 -> "15-19 min"). Only used when
   *  showQueueWaitEstimate is on. Optional so a loader that doesn't send it still compiles;
   *  a missing value means 0. */
  waitRangeMinutes?: number
  showQueueDuration: boolean
  showQueueReference: boolean
  /** Whether the customer's surname is shown. Off = first name only; the surname is then
   *  never sent to the TV. Defaults to true (what the TV always showed before this existed). */
  showQueueSurname: boolean
  /** Masked email (e.g. m***@gmail.com), only for kiosk customers who gave one. Defaults to
   *  false because the display route is public. */
  showQueueEmail: boolean
  /** The answer to the kiosk's custom question (e.g. "Car registration"), shown as typed.
   *  Defaults to false: the tenant decides whether the waiting room may see it. */
  showQueueCustom: boolean
}

/** tenant_branding's clock-in columns (clock_*), one row per tenant. Backs the
 *  public staff PIN pad at /clock/[slug] (components/clock/ClockApp.tsx),
 *  saved via updateClockSettings(). Same clear-to-default posture as the
 *  Display wording: null/empty falls back to the default copy, resolved in
 *  app/clock/[slug]/clockSettings.ts. */
export interface AdminClockSettings {
  theme: "dark" | "light" | "custom"
  /** Hex (#RRGGBB). Only meaningful when theme === "custom". */
  backgroundColor: string | null
  /** Shown under the business name. Null/empty means none. */
  tagline: string | null
  /** Heading above the PIN prompt. Defaults to "Clock in". */
  title: string | null
  /** Defaults to "Enter your PIN to clock in or out". */
  prompt: string | null
  /** Defaults to "Clocked in". */
  clockedInLabel: string | null
  /** Defaults to "Clocked out". */
  clockedOutLabel: string | null
  /** Defaults to "PIN not recognized. Please try again.". */
  invalidPinText: string | null
}

// ============================================================================
// SETTINGS (Booking / Queue / Messages tab)
// ============================================================================

/** booking_settings, one row per tenant.
 *
 *  unifyWithQueue is the flagship toggle for the "unified platform" work:
 *  when true, the promote_bookings_to_queue() pg_cron job (runs every
 *  minute) starts inserting this tenant's confirmed bookings into
 *  queue_entries once they enter queueLeadTimeMinutes of start_time, with
 *  queue_entries.source = 'booking' and booking_id set back to this row.
 *  When false, bookings and the walk-in queue stay fully separate, same as
 *  before this feature existed. */
/** How a promoted booking is ordered against walk-ins. Mirrors
 *  booking_settings.queue_priority_mode. */
export type AdminQueuePriorityMode = "fifo" | "priority" | "hybrid"

export interface AdminBookingSettings {
  unifyWithQueue: boolean
  queueLeadTimeMinutes: number
  minNoticeMinutes: number
  maxAdvanceDays: number
  cancellationWindowMinutes: number
  /** How many date buttons the kiosk/WhatsApp list (1-14). Mirrors
   *  booking_settings.max_dates_offered. */
  maxDatesOffered: number
  queuePriorityMode: AdminQueuePriorityMode
  /** How many services a customer can pick for one booking (1-5). 1 = a
   *  single service. Backed by booking_settings.max_services_per_booking. */
  maxServicesPerBooking: number
  /** Whether customers get a WhatsApp reminder before their appointment.
   *  Mirrors booking_settings.booking_reminders_enabled (default true). */
  bookingRemindersEnabled?: boolean
  /** How many minutes before the appointment the reminder is sent (30-1440).
   *  Mirrors booking_settings.booking_reminder_lead_minutes (default 120). */
  bookingReminderLeadMinutes?: number
  /** true = the customer may pick a specific staff member when booking.
   *  Mirrors booking_settings.allow_customer_staff_choice (default false). */
  allowCustomerStaffChoice?: boolean
  /** Prefix for booking ticket numbers, 1-4 characters ("B" gives B0001). booking_settings.booking_number_prefix. */
  bookingNumberPrefix?: string
  /** false = the kiosk doesn't print a slip for bookings. booking_settings.kiosk_print_ticket (default true). */
  kioskPrintTicket?: boolean
  /** true = WhatsApp and kiosk bookings are held until the customer pays by card. booking_settings.require_payment (default false). */
  requirePayment?: boolean
  /** false = WhatsApp customers can book without giving a name. booking_settings.require_customer_name (default true). */
  requireCustomerName?: boolean
  /** Read-only: the shop has a card provider connected (Settings > Payments), so payment can be switched on. Never saved. */
  cardPaymentsConnected?: boolean
  /** false = customers can't cancel their own booking on WhatsApp. booking_settings.allow_customer_cancel (default true). */
  allowCustomerCancel?: boolean
  /** false = customers can't move their own booking. booking_settings.allow_customer_reschedule (default true). */
  allowCustomerReschedule?: boolean
  /** Minutes before the start a booking can still be moved. null = same as the cancellation window. */
  rescheduleDeadlineMinutes?: number | null
  /** false = customers can't book for today (staff still can). booking_settings.allow_same_day_bookings (default true). */
  allowSameDayBookings?: boolean
  /** true = staff can add repeating appointments. booking_settings.allow_recurring_bookings (default false). */
  allowRecurringBookings?: boolean
  /** true = bookings customers make wait for staff approval. booking_settings.require_approval (default false). */
  requireApproval?: boolean
  /** null = no limit. booking_settings.max_bookings_per_customer_per_day. */
  maxBookingsPerCustomerPerDay?: number | null
  /** Upcoming bookings one customer may hold (1-20). booking_settings.max_active_bookings_per_customer (default 1). */
  maxActiveBookingsPerCustomer?: number
  /** false = bookings skip the service step. Optional so a loader that
   *  doesn't send it yet still compiles; the panel treats missing as true. */
  requireServiceSelection?: boolean
  /** Appointment length used when no service is chosen (5-480). */
  defaultDurationMinutes?: number
}

/** queue_settings, one row per tenant. */
export interface AdminQueueSettings {
  autoCallNext: boolean
  /** null = no cap. */
  maxQueueSize: number | null
  notifyBeforeTurnPosition: number
  allowWalkinWhatsapp: boolean
  allowWalkinKiosk: boolean
  /** When false, a walk-in can join the queue (kiosk, WhatsApp, or manual
   *  admin add) without picking a service first — some business models
   *  (e.g. a single-line clinic) have nothing to choose between.
   *  queue_entries.service_id is nullable specifically to support this;
   *  bookings always require a service regardless of this flag, since
   *  availability is looked up per-service. */
  requireServiceSelection: boolean
  /** Only relevant when requireServiceSelection is false. Estimated
   *  minutes to serve a walk-in with no service attached — used by
   *  lib/services/queue.ts's wait-time simulation (getQueueSimulation/
   *  joinQueue) in place of a real service duration, so a no-service
   *  entry doesn't get treated as taking 0 minutes. */
  defaultServiceDurationMinutes: number
  /** Tenant's own prefix for their printed/displayed queue ticket
   *  numbers — e.g. "Q" for Q001, or a shop's own initials. 1-4
   *  characters (see queue_settings.ticket_number_prefix's CHECK
   *  constraint). Used by formatQueueTicketNumber() in
   *  lib/services/queue.ts, never hardcoded at the call site. */
  ticketNumberPrefix: string
  /** How many services a walk-in can pick for one queue ticket (1-5). 1 = a
   *  single service. Backed by queue_settings.max_services_per_queue_entry.
   *  Only used while requireServiceSelection is on. */
  maxServicesPerQueueEntry: number
  /** false = the kiosk doesn't print a slip for walk-ins. queue_settings.kiosk_print_ticket (default true). */
  kioskPrintTicket?: boolean
  /** false = only staff can remove a walk-in from the queue. queue_settings.allow_customers_leave. */
  allowCustomersLeave?: boolean
  /** false = customers aren't told their place in line when they ask. queue_settings.allow_position_check. */
  allowPositionCheck?: boolean
  /** false = no estimated wait in what customers see. queue_settings.show_estimated_wait. */
  showEstimatedWait?: boolean
  requireCustomerName?: boolean
}

/** One business_hours row: a weekday's opening hours. dayOfWeek is
 *  0 = Sunday .. 6 = Saturday. Times are "HH:MM" or "HH:MM:SS" (Postgres
 *  `time`), null when the day is closed. */
export interface AdminBusinessHour {
  dayOfWeek: number
  isClosed: boolean
  openTime: string | null
  closeTime: string | null
}

/** The shop's opening hours: one entry per weekday that has a row. */
export type AdminBusinessHours = AdminBusinessHour[]

/** One branch of the shop (tenant_locations), as the Settings > Locations page sees it. */
export interface AdminLocation {
  id: string
  name: string
  /** Fixed once created: it is in the branch's kiosk and TV links (?loc=<slug>). */
  slug: string
  address: string | null
  phone: string | null
  /** IANA timezone override. null = the shop's timezone. */
  timezone: string | null
  isDefault: boolean
  /** false = archived (hidden from customers and staff; history is kept). */
  archived: boolean
  /** Staff assigned to this branch (staff_locations). Only they can take its bookings. */
  staffIds: string[]
  /** This branch's own opening hours. null = it follows the shop's opening hours. */
  hours: AdminBusinessHours | null
}

/** A staff member as offered in the "who works here" picker. */
export interface AdminLocationStaff {
  id: string
  name: string
  active: boolean
}

/** message_settings, one row per tenant. WhatsApp copy used by the booking
 *  and queue notify flows (incl. notify_queue_entry() in Postgres); a null
 *  template means the sending code falls back to its hardcoded default. */
export interface AdminMessageSettings {
  aiEnabledDefault: boolean
  bookingConfirmationTemplate: string | null
  bookingReminderTemplate: string | null
  queueJoinedTemplate: string | null
  queueAlmostTurnTemplate: string | null
  queueCalledTemplate: string | null
}

// ============================================================================
// PAYROLL (staff_payroll — gated behind payroll.view / payroll.manage)
// ============================================================================

export type AdminPayrollStatus = "pending" | "paid"

/** One calculated payroll row for one staff member over one period. Only
 *  ever sent to a caller with payroll.view — see getPayrollForPeriod() /
 *  calculatePayroll() in actions.ts, both of which require it. */
export interface AdminPayrollRecord {
  id: string
  staffId: string
  staffName: string
  jobTitle: string | null
  /** ISO date (YYYY-MM-DD), inclusive. */
  periodStart: string
  /** ISO date (YYYY-MM-DD), inclusive. */
  periodEnd: string
  hoursWorked: number
  hourlyRate: number
  grossPay: number
  /** Estimated SARS PAYE for the period — see lib/payroll/paye.ts. */
  paye: number
  /** Estimated employee UIF (1%, capped) for the period. */
  uif: number
  /** paye + uif, kept as its own column for quick display/CSV export. */
  deductions: number
  finalPay: number
  paymentStatus: AdminPayrollStatus
  /** Set when the period was approved (figures locked); null = not approved. */
  approvedAt?: string | null
  /** ISO timestamp, set when payment_status flips to 'paid'. */
  paidAt: string | null
  /** Display name of whoever marked it paid, resolved server-side —
   *  never a raw profile id. Null while pending. */
  paidByName: string | null
}

/** Pay period preset shown in the calculator UI; 'custom' means the user
 *  picked their own start/end dates rather than one of the presets. */
export type AdminPayPeriodPreset = "weekly" | "biweekly" | "monthly" | "custom"

// ============================================================================
// ACTIVITY LOG (staff_activity_logs — category='payroll' rows additionally
// gated behind payroll.view; every other category needs only staff.view)
// ============================================================================

export type AdminActivityCategory = "staff" | "clock" | "bookings" | "queue" | "services" | "payroll"

export interface AdminActivityLogEntry {
  id: string
  category: AdminActivityCategory
  /** Human-readable description, e.g. "Force clocked out after 2h 14m" —
   *  deliberately never contains raw rand amounts or other figures that
   *  would need their own permission check independent of the category. */
  action: string
  /** Null for actions that aren't about a specific staff member (e.g. a
   *  booking cancellation). */
  staffId: string | null
  staffName: string | null
  /** Display name of the admin who performed the action, resolved
   *  server-side. Null if the actor's profile has since been removed. */
  actorName: string | null
  /** ISO timestamp. */
  createdAt: string
}