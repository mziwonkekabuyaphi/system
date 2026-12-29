// lib/services/queue.ts
/**
 * Salon/Barbershop Walk-in Queue Service — tenant-scoped.
 * ---------------------------------------------------------
 * Sibling to booking.ts: lets a WhatsApp customer join today's walk-in
 * queue instead of booking a specific time slot. Entered only via
 * booking.ts's handleEntryChoice — there's no standalone "queue" intent.
 *
 * All customer-facing copy lives in lib/services/messages/queue.ts — this
 * file only owns state transitions and data access, same convention as
 * booking.ts.
 *
 * QUEUE SIMULATION REWRITE (new): getQueuePosition() previously summed
 * the duration of every entry ahead as if there were exactly one member
 * of staff — a customer in position 6 was told the wait of 6 back-to-back
 * services, even with 3 staff on. It's replaced by getQueueSimulation(),
 * a proper multi-server FIFO simulation: N "server free-at" times
 * (N = active staff count), each entry assigned to whichever server
 * frees up soonest. This is still a heuristic (queue_entries doesn't
 * record which physical staff member is serving a "called" entry, so a
 * called entry is assigned to whichever simulated server is free
 * soonest, not necessarily the real one — see getQueueSimulation()'s doc
 * comment), but it's a large accuracy improvement over a flat sum and
 * needs no schema change.
 *
 * A promoted booking (queue_entries.booking_id set, source = 'booking' —
 * see app/api/cron/promote-bookings/route.ts) has something a walk-in
 * doesn't: an actual appointment time the customer was promised. How
 * that's weighed against plain walk-in fairness is now a tenant setting,
 * booking_settings.queue_priority_mode (added by
 * supabase/migrations/20260915_add_queue_priority_mode.sql):
 *   - 'fifo'     a promoted booking is ordered purely by when it entered
 *                the queue (joined_at) — treated exactly like a walk-in.
 *   - 'priority' a promoted booking is guaranteed to be served at/before
 *                its actual start_time wherever physically possible,
 *                even ahead of walk-ins who joined earlier.
 *   - 'hybrid'   ordered like 'fifo' (no reordering), but flagged
 *                (runningLate) if the simulated wait would run past its
 *                start_time, so staff can see it needs attention.
 * See getQueueSimulation() below for exactly how each mode changes the
 * processing order.
 *
 * KIOSK REFACTOR: the "join and get position" logic that used to live
 * inline inside handleServiceSelection() is its own exported function,
 * joinQueue(). handleServiceSelection() calls it and builds the
 * WhatsApp reply around the result. The kiosk's Server Action calls the
 * exact same function — one source of truth for what "join the queue"
 * means, so a kiosk walk-in and a WhatsApp walk-in land in
 * `queue_entries` identically and both get an accurate position/ETA
 * computed the same way. getQueueSimulation() is ALSO exported directly
 * so the admin dashboard (app/admin/page.tsx's getTodaysQueue) can show
 * the same accurate position/ETA/runningLate for the whole current
 * queue, not just for a customer who's mid-join.
 *
 * What changed for multi-tenancy (vs the version this replaces):
 *   1. `startQueueFlow` and `handleState` take `tenantId` as their first
 *      argument, threaded through to getBookableServices/ensureCustomer/
 *      the queue_entries queries.
 *   2. `queue_entries` queries filter `.eq("tenant_id", tenantId)`.
 *   3. Switched from `@/lib/services/customer` to
 *      `@/lib/services/tenant-customer`.
 *   4. Registered in action-router.ts's `stateHandlers`.
 *
 * ASSUMPTIONS — carried over from the original, still true: no real
 * per-staff assignment tracking for walk-ins (see the simulation's doc
 * comment for how that's approximated).
 *
 * PLAN BILLING (new): joinQueue() now enforces the tenant's plan visit
 * cap via lib/services/plans.ts's assertWithinVisitLimit(), same as
 * booking.ts's createBooking() — see joinQueue()'s doc comment below for
 * why this was missing here until now.
 *
 * MULTI-SERVICE (new): a walk-in can now pick several services, up to the
 * tenant's queue_settings.max_services_per_queue_entry (1-5, default 1 = the
 * old single-service behaviour). joinQueue() takes the primary `service` plus
 * optional `extraServices`. queue_entries.service_id keeps the FIRST service
 * so billing, WhatsApp, the admin list and the public display keep working
 * unchanged; queue_entry_services holds the full list in order. The wait
 * simulation uses the SUM of an entry's service durations (see
 * loadSimEntries). The limit is enforced here, server-side, not just hidden
 * in the kiosk UI. WhatsApp still offers one service per walk-in until its
 * flow is updated.
 *
 * LOCATIONS (new): a shop with TWO OR MORE usable locations has one line per location, so the WhatsApp flow now
 * asks "Which location?" first (lib/services/shared/location-pick.ts) and joins THAT location's queue: the
 * open-hours check, the services offered, the ticket number, the position and the wait estimate are all that
 * location's. A shop with ONE location never sees the question and nothing changes for it.
 */

import { getQueueCustomerRules } from "@/lib/services/shared/queue-rules"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import type { SupabaseClient } from "@supabase/supabase-js"
import { formatTicketNumber } from "@/lib/services/ticket-format"

import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ActionResult } from "@/lib/types/action"
import type { ConversationState } from "@/lib/services/state"

import { ensureCustomer, getCustomer, type Customer } from "@/lib/services/tenant-customer"
import { readRequireCustomerName } from "@/lib/services/customer-name-setting"
import { ASK_NAME, NAME_STATE } from "@/lib/whatsapp/name-gate-copy"
import { getBookableServices, type CatalogService } from "@/lib/services/shared/services-catalog"
import {
  LOCATION_NOT_AVAILABLE,
  assertLocationUsable,
  filterByLocationRows,
  getServiceLocationRows,
  getStaffIdsForLocation,
} from "@/lib/services/shared/locations"
import {
  loadPickableLocations,
  locationListReply,
  readLocationPick,
  type PickableLocation,
} from "@/lib/services/shared/location-pick"
import {
  locationChooseBody,
  locationLine,
  locationPickAgainMessage,
  locationUnavailableMessage,
} from "@/lib/services/messages/location"
import { getBookingSettings, getTenantTimezone, todayInTimezone, type QueuePriorityMode } from "@/lib/services/shared/tenant-scheduling"
import { startOfTenantDay } from "@/lib/services/shared/queue-day"
import { assertProductEnabled, assertWithinVisitLimit, isProductEnabled, PLAN_VISIT_LIMIT_REACHED } from "@/lib/services/plans"
import { getTenantWebLinkNote } from "@/lib/whatsapp/utils/tenant-web-link"
import { queueTrackingNote } from "@/lib/services/queue-tracking"
import { buildServicesListMessage, MENU_ROW_IDS } from "@/lib/whatsapp/utils/services-list"

import {
  servicesListMessage,
  noServicesMessage,
  invalidSelectionMessage,
  joinedQueueMessage,
  queueErrorMessage,
} from "@/lib/services/messages/queue"
import {
  parseServicePicks,
  tooManyServicesMessage,
  combineServices,
} from "@/lib/services/shared/multi-select"
import {
  queueShopClosedMessage,
  queueAlreadyInQueueMessage,
  queueHasUpcomingBookingMessage,
} from "@/lib/services/messages/queue-join-errors"
import { joinedQueueNoServiceMessage } from "@/lib/services/messages/no-service"

// ============================================================================
// CONSTANTS
// ============================================================================

const QUEUE_STATE_SERVICE_SELECTION = "queue_service_selection"
const QUEUE_STATE_LOCATION_SELECTION = "queue_location_selection"

/** Thrown by joinQueue() when more services were sent than the tenant's
 *  queue_settings.max_services_per_queue_entry allows. A stale or tampered
 *  kiosk request, not a bug in normal use. */
export const QUEUE_TOO_MANY_SERVICES = "QUEUE_TOO_MANY_SERVICES"

/** Thrown by joinQueue() when the tenant's queue_settings.max_queue_size is
 *  already reached. The database trigger enforce_max_queue_size is the real
 *  gate (race-safe); this early check just refuses before a ticket number is
 *  allocated, so a full queue doesn't burn numbers. */
export const QUEUE_FULL = "QUEUE_FULL"

/** Hard ceiling, mirrors the DB CHECK on max_services_per_queue_entry. */
const ABSOLUTE_MAX_SERVICES_PER_QUEUE_ENTRY = 5

// Mirrors queue_settings.default_service_duration_minutes's DB default.
// Only ever used as a last-resort fallback (queue_settings row missing or
// query failed) — the real per-tenant value is normally read from that
// column so an admin can tune it without a code change.
const DEFAULT_SERVICE_DURATION_MINUTES = 15

/**
 * Formats a persisted queue_entries.ticket_number for display/printing —
 * the ONE place this format is defined, so the kiosk's printed slip, any
 * future "Now Serving" display, and (if it's ever added) a WhatsApp
 * confirmation can never disagree on what a ticket number looks like.
 * Zero-padded to 4 digits (Q0001..Q9999) purely for a tidy, fixed-width
 * printed look — the underlying counter isn't capped at 9999, a 5-digit
 * day just prints as "Q10000" rather than wrapping or erroring. The padding
 * lives in ticket-format.ts so booking tickets (B0001) match. `prefix`
 * is the tenant's own queue_settings.ticket_number_prefix (defaults to
 * "Q" at the DB level, so this parameter is only ever actually optional
 * as a defensive fallback — every real call site has a real value to
 * pass).
 */
export function formatQueueTicketNumber(ticketNumber: number, prefix: string = "Q"): string {
  return formatTicketNumber(ticketNumber, prefix)
}

async function getTicketNumberPrefix(supabase: SupabaseClient, tenantId: string): Promise<string> {
  const { data, error } = await supabase
    .from("queue_settings")
    .select("ticket_number_prefix")
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error) {
    console.error("[queue] Failed to load ticket_number_prefix, using fallback", { tenantId, error })
    return "Q"
  }

  return data?.ticket_number_prefix ?? "Q"
}

function getClientOrThrow(): SupabaseClient {
  const supabase = getSupabaseServerClient()
  if (!supabase) throw new Error("Supabase server client is unavailable")
  return supabase
}

function rawReplyText(message: IncomingMessage): string {
  return (message.text ?? message.contentSummary ?? "").trim()
}

// ============================================================================
// STATE DATA
// ============================================================================

interface QueueStateData {
  services?: CatalogService[]
  /** queue_settings.max_services_per_queue_entry when the list was shown. */
  maxServices?: number
  /** The location whose queue is being joined. Set only for a shop with 2+ usable locations. */
  locationId?: string
  locationName?: string
  /** The locations offered while the "Which location?" list is on screen. */
  locationOptions?: PickableLocation[]
}

function getQueueData(state: ConversationState): QueueStateData {
  return (state.data ?? {}) as QueueStateData
}

// ============================================================================
// ENTRY POINT — called by booking.ts's handleEntryChoice
// ============================================================================

/**
 * True only when the database positively says the shop is closed right now
 * (is_tenant_open_now(), the same function the walk-in trigger uses). Any
 * error is treated as "not closed" — this check exists purely so a customer
 * hears "we're closed" BEFORE picking a service; the trigger on queue_entries
 * is still the real gate and joinQueue() handles its error below.
 */
async function isShopClosedNow(tenantId: string, locationId?: string): Promise<boolean> {
  try {
    const supabase = getClientOrThrow()
    const { data, error } = await supabase.rpc("is_tenant_open_now", {
      p_tenant_id: tenantId,
      ...(locationId ? { p_location_id: locationId } : {}),
    })
    if (error) {
      console.error("[queue] is_tenant_open_now failed, not blocking", { tenantId, error })
      return false
    }
    return data === false
  } catch (error) {
    console.error("[queue] Open-hours check failed, not blocking", { tenantId, error })
    return false
  }
}

/**
 * `phone` is the customer's WhatsApp number. It is only needed when the shop has
 * turned "require a service" off: there is then no list to show and no pick to
 * wait for, so the customer joins the line right here, in this one reply. Callers
 * that don't pass it (or any shop that does ask for a service) get the list.
 */
async function startQueueFlow(
  tenantId: string,
  phone?: string,
  /** Set once the customer has chosen a location (shops with several). Omit it to be asked, or for a single-location shop. */
  location?: { id: string; name: string },
): Promise<ActionResult> {
  // Queue is a per-shop switch. Checked first so every way in (menu tap, typed words,
  // booking.ts hand-off) gets one friendly reply instead of failing at the join step.
  const gateClient = getSupabaseServerClient()
  if (!gateClient || !(await isProductEnabled(gateClient, tenantId, "queue"))) {
    return { reply: "Sorry, this shop doesn't use a walk-in queue here.", buttons: [], nextState: null }
  }

  // Several locations: each has its own line, so ask which one first. One location (or a failed lookup)
  // skips this and everything below works tenant-wide, exactly as before locations existed.
  if (!location) {
    const locations = await loadPickableLocations(gateClient, tenantId)
    if (locations.length >= 2) return queueLocationReply(locations, 0)
  }

  // With a location, "closed" means closed at THAT location (its own hours when it has them).
  if (await isShopClosedNow(tenantId, location?.id)) {
    return { reply: queueShopClosedMessage(), buttons: [], nextState: null }
  }

  if (phone && !(await getQueueRequireServiceSelection(tenantId))) {
    return joinAndReply(tenantId, phone, null, [], 1, location)
  }

  let services: CatalogService[]
  try {
    services = await getBookableServices(tenantId)
    // A service restricted to other locations (service_locations) isn't offered here.
    if (location) {
      services = filterByLocationRows(services, await getServiceLocationRows(gateClient, tenantId), location.id)
    }
  } catch (error) {
    console.error("[queue] Error loading services", { tenantId, error })
    return { reply: queueErrorMessage(), buttons: [], nextState: null }
  }

  if (services.length === 0) {
    return { reply: noServicesMessage(), buttons: [], nextState: null }
  }

  // How many may be picked. Failure means 1: the list then behaves as before.
  let maxServices = 1
  try {
    maxServices = await getMaxServicesPerQueueEntry(tenantId)
  } catch (error) {
    console.error("[queue] Could not read max services, using 1", { tenantId, error })
  }

  return {
    reply: locationPrefix(location) + servicesListMessage(services, maxServices),
    buttons: [],
    nextState: {
      state: QUEUE_STATE_SERVICE_SELECTION,
      data: { services, maxServices, ...(location ? { locationId: location.id, locationName: location.name } : {}) },
    },
  }
}

/** "📍 *Branch*" + a blank line, or "" when there is no location to show. */
function locationPrefix(location?: { name: string }): string {
  return location?.name ? `${locationLine(location.name)}\n\n` : ""
}

/** "Which location would you like to join the queue at?" */
function queueLocationReply(locations: PickableLocation[], page: number): ActionResult {
  return locationListReply({
    body: locationChooseBody("queue"),
    locations,
    page,
    state: QUEUE_STATE_LOCATION_SELECTION,
  })
}

async function handleLocationSelection(tenantId: string, state: ConversationState, message: IncomingMessage): Promise<ActionResult> {
  const options = getQueueData(state).locationOptions ?? []

  const pick = readLocationPick(message, options)
  if (pick.kind === "more") return queueLocationReply(options, pick.page)
  if (pick.kind === "invalid") return { reply: locationPickAgainMessage(), buttons: [], nextState: state }

  // Carries on exactly as the menu's "Join Queue" would, now for the chosen location. joinQueue() re-checks
  // that it is still a live location of this shop.
  return startQueueFlow(tenantId, message.from, { id: pick.location.id, name: pick.location.name })
}

// ============================================================================
// QUEUE SIMULATION — multi-server FIFO, priority-mode-aware.
// Exported so both joinQueue() (below) and the admin dashboard
// (app/admin/page.tsx's getTodaysQueue) can get the same accurate
// numbers for the same underlying queue.
// ============================================================================

export interface QueuePositionInfo {
  position: number
  etaMinutes: number
}

export interface QueueSimulationEntry {
  id: string
  /** 1-based position in line. Called entries (already being served)
   *  are numbered ahead of every waiting entry, in call order. */
  position: number
  /** Minutes until this entry's simulated turn. 0 for a called entry. */
  etaMinutes: number
  /** Only ever true for a booking-linked entry under 'hybrid' mode —
   *  see this file's header. Always false otherwise, including for
   *  plain walk-ins and for 'fifo'/'priority' modes (the latter avoids
   *  lateness by reordering instead of flagging it). */
  runningLate: boolean
}

interface QueueEntryRow {
  id: string
  status: "waiting" | "called"
  joined_at: string
  called_at: string | null
  booking_id: string | null
  services: { duration_minutes: number } | { duration_minutes: number }[] | null
}

interface SimEntry {
  id: string
  joinedAtMillis: number
  calledAtMillis: number | null
  durationMinutes: number
  /** Resolved start_time of the linked booking, in ms — null for a
   *  plain walk-in or if the linked booking couldn't be found. */
  bookingStartMillis: number | null
}

// `row.services` comes back null/empty from the join whenever
// queue_entries.service_id is null — i.e. exactly the walk-in-with-no-
// -service case require_service_selection=false enables. Falling back to
// 0 there (the old behavior) told the simulation this customer takes no
// time to serve, which understated the wait for everyone queued behind
// them. defaultDurationMinutes (queue_settings.default_service_duration_minutes)
// is the tenant's own estimate for that case instead.
function durationFromRow(row: QueueEntryRow, defaultDurationMinutes: number): number {
  const services = row.services
  if (!services) return defaultDurationMinutes
  const entry = Array.isArray(services) ? services[0] : services
  return entry?.duration_minutes ?? defaultDurationMinutes
}

async function getDefaultServiceDurationMinutes(supabase: SupabaseClient, tenantId: string): Promise<number> {
  const { data, error } = await supabase
    .from("queue_settings")
    .select("default_service_duration_minutes")
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error) {
    console.error("[queue] Failed to load default_service_duration_minutes, using fallback", { tenantId, error })
    return DEFAULT_SERVICE_DURATION_MINUTES
  }

  return data?.default_service_duration_minutes ?? DEFAULT_SERVICE_DURATION_MINUTES
}

/**
 * Reads queue_settings.max_services_per_queue_entry. Never throws: a missing
 * row, an error or an out-of-range value all mean 1 (single service), the
 * safe default, so a settings hiccup can never let extra services through.
 */
async function readMaxServicesPerQueueEntry(supabase: SupabaseClient, tenantId: string): Promise<number> {
  const { data, error } = await supabase
    .from("queue_settings")
    .select("max_services_per_queue_entry")
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error) {
    console.error("[queue] Failed to load max_services_per_queue_entry, using 1", { tenantId, error: error.message })
    return 1
  }

  const value = Number(data?.max_services_per_queue_entry)
  return Number.isInteger(value) && value >= 1 && value <= ABSOLUTE_MAX_SERVICES_PER_QUEUE_ENTRY ? value : 1
}

/**
 * Walk-ins only: refuses a join when queue_settings.max_queue_size is already
 * reached. Counts people still in the line (waiting or called); a blank limit
 * means no limit. Fails open on a read error because the database trigger
 * enforce_max_queue_size is the authoritative check.
 */
async function assertQueueNotFull(supabase: SupabaseClient, tenantId: string, locationId?: string): Promise<void> {
  const { data: settings, error } = await supabase
    .from("queue_settings")
    .select("max_queue_size")
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error) {
    console.error("[queue] Failed to load max_queue_size, deferring to the database check", { tenantId, error: error.message })
    return
  }

  // A location's own limit (location_queue_settings) wins over the tenant's, same as the database trigger.
  let max: number | null | undefined = settings?.max_queue_size
  if (locationId) {
    const { data: own, error: ownError } = await supabase
      .from("location_queue_settings")
      .select("max_queue_size")
      .eq("tenant_id", tenantId)
      .eq("location_id", locationId)
      .maybeSingle()
    if (ownError) {
      console.error("[queue] Failed to load the location's max_queue_size, deferring to the database check", { tenantId, error: ownError.message })
      return
    }
    if (own?.max_queue_size !== null && own?.max_queue_size !== undefined) max = own.max_queue_size
  }
  if (max === null || max === undefined) return

  // With a location, only that location's line counts toward the limit (each branch has its own queue).
  let countQuery = supabase
    .from("queue_entries")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .in("status", ["waiting", "called"])
  if (locationId) countQuery = countQuery.eq("location_id", locationId)
  const { count, error: countError } = await countQuery

  if (countError) {
    console.error("[queue] Failed to count the queue, deferring to the database check", { tenantId, error: countError.message })
    return
  }

  if ((count ?? 0) >= max) throw new Error(QUEUE_FULL)
}

/** Exported for the kiosk's Server Actions, which re-check the limit before
 *  looking anything up. */
export async function getMaxServicesPerQueueEntry(tenantId: string): Promise<number> {
  return readMaxServicesPerQueueEntry(getClientOrThrow(), tenantId)
}

/**
 * queue_settings.require_service_selection ("Customers pick a service" vs "No
 * services, one line" in the admin). Never throws: a missing row, an error or any
 * value other than an explicit false means TRUE, so a settings hiccup can only
 * ever show the services list, never silently drop it.
 */
export async function getQueueRequireServiceSelection(tenantId: string): Promise<boolean> {
  try {
    const { data, error } = await getClientOrThrow()
      .from("queue_settings")
      .select("require_service_selection")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (error) {
      console.error("[queue] Failed to load require_service_selection, asking for a service", { tenantId, error: error.message })
      return true
    }
    return data?.require_service_selection !== false
  } catch (error) {
    console.error("[queue] Could not read require_service_selection, asking for a service", { tenantId, error })
    return true
  }
}

/** Keeps the first occurrence of each service id, preserving order. The link
 *  table has one row per (entry, service), so a repeat would fail anyway. */
function dedupeServices(list: CatalogService[]): CatalogService[] {
  const seen = new Set<string>()
  return list.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
}

/**
 * Total service minutes per parent row (queue entry or booking), summed over
 * its link-table rows. A parent with no link rows is simply absent from the
 * map, and the caller falls back to the single-service duration — so rows
 * written before multi-service existed (or by a path that doesn't write link
 * rows yet, e.g. the promote-bookings cron) still get a sensible number.
 *
 * Degrades instead of throwing: this only sharpens a wait estimate, so a
 * failure here must not take the whole queue display down with it.
 */
async function sumServiceMinutesByParent(
  supabase: SupabaseClient,
  table: "queue_entry_services" | "booking_services",
  parentColumn: "queue_entry_id" | "booking_id",
  parentIds: string[],
): Promise<Map<string, number>> {
  const totals = new Map<string, number>()
  if (parentIds.length === 0) return totals

  const { data, error } = await supabase
    .from(table)
    .select(`${parentColumn}, services ( duration_minutes )`)
    .in(parentColumn, parentIds)

  if (error) {
    console.error("[queue] Failed to load multi-service durations, using first service only", {
      table,
      error: error.message,
    })
    return totals
  }

  for (const row of (data ?? []) as unknown as Array<Record<string, unknown>>) {
    const parentId = row[parentColumn] as string
    const joined = row.services as { duration_minutes: number } | { duration_minutes: number }[] | null
    const service = Array.isArray(joined) ? joined[0] : joined
    if (!service) continue
    totals.set(parentId, (totals.get(parentId) ?? 0) + service.duration_minutes)
  }

  return totals
}

/**
 * How many active staff serve the queue. With `locationId`, only those assigned
 * to that location (staff_locations) — a branch's wait time must not count the
 * other branch's staff as servers. Without it, everyone, exactly as before.
 */
async function getActiveStaffCount(supabase: SupabaseClient, tenantId: string, locationId?: string): Promise<number> {
  if (!locationId) {
    const { count, error } = await supabase
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("active", true)

    if (error) throw new Error(`Failed to load staff count: ${error.message}`)
    return count ?? 0
  }

  const here = await getStaffIdsForLocation(supabase, tenantId, locationId)
  if (here.length === 0) return 0
  const { count, error } = await supabase
    .from("staff")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("active", true)
    .in("id", here)

  if (error) throw new Error(`Failed to load staff count: ${error.message}`)
  return count ?? 0
}

async function loadSimEntries(
  supabase: SupabaseClient,
  tenantId: string,
  defaultDurationMinutes: number,
  /** ISO start of the tenant's current local day. Entries that joined before
   *  it are leftovers from a previous day (the stale-queue sweep cancels
   *  them nightly) and must never count towards today's wait estimate. */
  todayStartIso: string,
  /** Only this location's line. Omit for the whole tenant, as before locations existed. */
  locationId?: string,
): Promise<SimEntry[]> {
  let entriesQuery = supabase
    .from("queue_entries")
    .select("id, status, joined_at, called_at, booking_id, services!queue_entries_service_id_fkey ( duration_minutes )")
    .eq("tenant_id", tenantId)
    .in("status", ["waiting", "called"])
    .gte("joined_at", todayStartIso)
  if (locationId) entriesQuery = entriesQuery.eq("location_id", locationId)
  const { data, error } = await entriesQuery

  if (error) throw new Error(`Failed to load queue entries: ${error.message}`)

  const rows = (data ?? []) as unknown as QueueEntryRow[]
  const bookingIds = rows.map((r) => r.booking_id).filter((id): id is string => Boolean(id))

  let bookingStartById = new Map<string, number>()
  if (bookingIds.length > 0) {
    const { data: bookingRows, error: bookingsError } = await supabase
      .from("bookings")
      .select("id, start_time")
      .in("id", bookingIds)

    if (bookingsError) throw new Error(`Failed to load linked bookings: ${bookingsError.message}`)
    bookingStartById = new Map(
      (bookingRows ?? []).map((b: { id: string; start_time: string }) => [b.id, new Date(b.start_time).getTime()]),
    )
  }

  // Multi-service: an entry takes as long as ALL its services. Preference
  // order: the entry's own service list, then (for a promoted booking) the
  // booking's service list, then the single service_id join above, then the
  // tenant default.
  const [queueMinutesById, bookingMinutesById] = await Promise.all([
    sumServiceMinutesByParent(
      supabase,
      "queue_entry_services",
      "queue_entry_id",
      rows.map((r) => r.id),
    ),
    sumServiceMinutesByParent(supabase, "booking_services", "booking_id", bookingIds),
  ])

  return rows.map((row) => ({
    id: row.id,
    joinedAtMillis: new Date(row.joined_at).getTime(),
    calledAtMillis: row.called_at ? new Date(row.called_at).getTime() : null,
    durationMinutes:
      queueMinutesById.get(row.id) ??
      (row.booking_id ? bookingMinutesById.get(row.booking_id) : undefined) ??
      durationFromRow(row, defaultDurationMinutes),
    bookingStartMillis: row.booking_id ? bookingStartById.get(row.booking_id) ?? null : null,
  }))
}

function indexOfEarliestFreeServer(serverFreeAtMillis: number[]): number {
  let minIndex = 0
  for (let i = 1; i < serverFreeAtMillis.length; i++) {
    if (serverFreeAtMillis[i] < serverFreeAtMillis[minIndex]) minIndex = i
  }
  return minIndex
}

/**
 * Runs the N-server simulation: `calledEntries` (already being served)
 * occupy a server until their estimated finish; `processingOrder`
 * (waiting entries, already sorted into whatever order this mode uses)
 * are then assigned one at a time to whichever server frees up soonest.
 * Returns each waiting entry's simulated start time.
 *
 * NOTE ON ACCURACY: queue_entries doesn't record which physical staff
 * member is serving a "called" entry, so a called entry here is
 * greedily assigned to whichever simulated server is free soonest — not
 * necessarily the actual staff member serving it. With normal usage
 * (one entry called at a time, staff free when nobody's called) this
 * converges to the right answer quickly; it can be briefly optimistic
 * right when several customers are called back-to-back. Tracking the
 * real assignment would need a staff_id column on queue_entries, which
 * this change deliberately doesn't add (no evidence it's needed yet).
 */
function runServerSimulation(
  calledEntries: SimEntry[],
  processingOrder: SimEntry[],
  staffCount: number,
  nowMillis: number,
): Map<string, number> {
  const serverFreeAtMillis = new Array(Math.max(staffCount, 1)).fill(nowMillis)

  for (const entry of calledEntries) {
    const finishAt = Math.max(nowMillis, (entry.calledAtMillis ?? nowMillis) + entry.durationMinutes * 60_000)
    const serverIndex = indexOfEarliestFreeServer(serverFreeAtMillis)
    serverFreeAtMillis[serverIndex] = finishAt
  }

  const startAtById = new Map<string, number>()
  for (const entry of processingOrder) {
    const serverIndex = indexOfEarliestFreeServer(serverFreeAtMillis)
    const startAt = serverFreeAtMillis[serverIndex]
    startAtById.set(entry.id, startAt)
    serverFreeAtMillis[serverIndex] = startAt + entry.durationMinutes * 60_000
  }

  return startAtById
}

/**
 * Builds the order waiting entries will actually be served in, per
 * `mode`. 'fifo' and 'hybrid' both use plain joined_at order — 'hybrid'
 * never reorders, it only flags lateness afterward (see
 * getQueueSimulation). 'priority' runs the plain FIFO simulation once to
 * see which booking-linked entries WOULD miss their appointment time,
 * then moves only those to the front (earliest appointment first),
 * leaving every other entry's relative order untouched. This is a
 * heuristic that guarantees a late booking gets the earliest possible
 * service without reshuffling the whole line for bookings that were
 * never going to be late anyway — not a globally optimal schedule.
 */
function buildProcessingOrder(
  waiting: SimEntry[],
  calledEntries: SimEntry[],
  staffCount: number,
  mode: QueuePriorityMode,
  nowMillis: number,
): SimEntry[] {
  const fifoOrder = [...waiting].sort((a, b) => a.joinedAtMillis - b.joinedAtMillis)

  if (mode !== "priority" || fifoOrder.length === 0) {
    return fifoOrder
  }

  const tentativeStartById = runServerSimulation(calledEntries, fifoOrder, staffCount, nowMillis)

  const urgent: SimEntry[] = []
  const rest: SimEntry[] = []
  for (const entry of fifoOrder) {
    const deadline = entry.bookingStartMillis
    const tentativeStart = tentativeStartById.get(entry.id) ?? nowMillis
    const wouldMissDeadline = deadline !== null && tentativeStart > deadline
    if (wouldMissDeadline) urgent.push(entry)
    else rest.push(entry)
  }

  // Earliest appointment first among the ones that need rescuing.
  urgent.sort((a, b) => (a.bookingStartMillis as number) - (b.bookingStartMillis as number))
  return [...urgent, ...rest]
}

/**
 * The single source of truth for "where does everyone currently stand in
 * the queue" — called entries plus waiting entries, tenant-wide (or, with
 * `locationId`, that one location's line, served by that location's staff). Called
 * by joinQueue() right after a new entry is inserted (to answer "what's
 * MY position"), and importable directly by the admin dashboard to show
 * the same numbers for the whole visible queue.
 */
export async function getQueueSimulation(tenantId: string, locationId?: string): Promise<Map<string, QueueSimulationEntry>> {
  const supabase = getClientOrThrow()

  // Resolved once up front so loadSimEntries can use it for every
  // service_id = null row in a single pass, rather than each row
  // re-querying queue_settings.
  const defaultDurationMinutes = await getDefaultServiceDurationMinutes(supabase, tenantId)
  const todayStartIso = startOfTenantDay(await getTenantTimezone(supabase, tenantId, locationId)).toISOString()

  let statusQuery = supabase.from("queue_entries").select("id, status").eq("tenant_id", tenantId).in("status", ["waiting", "called"])
  if (locationId) statusQuery = statusQuery.eq("location_id", locationId)

  const [entries, staffCount, bookingSettings, statusRowsResult] = await Promise.all([
    loadSimEntries(supabase, tenantId, defaultDurationMinutes, todayStartIso, locationId),
    getActiveStaffCount(supabase, tenantId, locationId),
    getBookingSettings(supabase, tenantId),
    statusQuery,
  ])

  if (statusRowsResult.error) {
    throw new Error(`Failed to load queue entry statuses: ${statusRowsResult.error.message}`)
  }

  const statusById = new Map(
    (statusRowsResult.data ?? []).map((r: { id: string; status: "waiting" | "called" }) => [r.id, r.status]),
  )

  const now = Date.now()
  const calledEntries = entries
    .filter((e) => statusById.get(e.id) === "called")
    .sort((a, b) => (a.calledAtMillis ?? 0) - (b.calledAtMillis ?? 0))
  const waitingEntries = entries.filter((e) => statusById.get(e.id) === "waiting")

  const processingOrder = buildProcessingOrder(
    waitingEntries,
    calledEntries,
    staffCount,
    bookingSettings.queuePriorityMode,
    now,
  )
  const startAtById = runServerSimulation(calledEntries, processingOrder, staffCount, now)

  const result = new Map<string, QueueSimulationEntry>()

  calledEntries.forEach((entry, index) => {
    result.set(entry.id, { id: entry.id, position: index + 1, etaMinutes: 0, runningLate: false })
  })

  processingOrder.forEach((entry, index) => {
    const startAt = startAtById.get(entry.id) ?? now
    const etaMinutes = Math.max(0, Math.round((startAt - now) / 60_000))
    const runningLate =
      bookingSettings.queuePriorityMode === "hybrid" &&
      entry.bookingStartMillis !== null &&
      startAt > entry.bookingStartMillis

    result.set(entry.id, {
      id: entry.id,
      position: calledEntries.length + index + 1,
      etaMinutes,
      runningLate,
    })
  })

  return result
}

/** What a visitor to the shop's public page may see about the line: counts and a rounded wait, nothing about people. */
export interface PublicQueueSnapshot {
  /** Customers waiting to be called. */
  waiting: number
  /** Customers called and being served right now. */
  serving: number
  /** About how long someone joining right now would wait, rounded to 5 minutes. 0 = straight in. */
  estimatedWaitMinutes: number
}

/**
 * The line as a visitor to the shop's landing page sees it. Uses the same simulation as
 * getQueueSimulation (same staff count, durations and priority mode), with one extra
 * "you, joining now" entry added at the back, so the number on the page matches what a
 * customer is told when they really join. Tenant-wide. The caller (the public status route)
 * has already checked the shop, the module and the owner's switch; no personal data is returned.
 */
export async function getPublicQueueSnapshot(tenantId: string): Promise<PublicQueueSnapshot> {
  const supabase = getClientOrThrow()
  const defaultDurationMinutes = await getDefaultServiceDurationMinutes(supabase, tenantId)
  const todayStartIso = startOfTenantDay(await getTenantTimezone(supabase, tenantId)).toISOString()

  const [entries, staffCount, bookingSettings, statusRowsResult] = await Promise.all([
    loadSimEntries(supabase, tenantId, defaultDurationMinutes, todayStartIso),
    getActiveStaffCount(supabase, tenantId),
    getBookingSettings(supabase, tenantId),
    supabase.from("queue_entries").select("id, status").eq("tenant_id", tenantId).in("status", ["waiting", "called"]),
  ])
  if (statusRowsResult.error) throw new Error(`Failed to load queue entry statuses: ${statusRowsResult.error.message}`)

  const statusById = new Map((statusRowsResult.data ?? []).map((r: { id: string; status: "waiting" | "called" }) => [r.id, r.status]))
  const now = Date.now()
  const called = entries.filter((e) => statusById.get(e.id) === "called").sort((a, b) => (a.calledAtMillis ?? 0) - (b.calledAtMillis ?? 0))
  const waiting = entries.filter((e) => statusById.get(e.id) === "waiting")

  const joiner: SimEntry = { id: "__new__", joinedAtMillis: now, calledAtMillis: null, durationMinutes: defaultDurationMinutes, bookingStartMillis: null }
  const order = buildProcessingOrder(waiting, called, staffCount, bookingSettings.queuePriorityMode, now)
  const startAt = runServerSimulation(called, [...order, joiner], staffCount, now).get("__new__") ?? now
  const minutes = Math.max(0, (startAt - now) / 60_000)

  return { waiting: waiting.length, serving: called.length, estimatedWaitMinutes: minutes < 3 ? 0 : Math.round(minutes / 5) * 5 || 5 }
}

// ============================================================================
// SHARED CORE — join + position. Called by handleServiceSelection
// (WhatsApp) AND the kiosk's Server Action.
// ============================================================================

export interface JoinQueueParams {
  /** The full catalog entry, not just an id — both callers already have
   *  it in hand. Null when the tenant has queue_settings.require_service_
   *  selection off and the customer was never asked to pick one — the
   *  inserted queue_entries row gets service_id = null, and the wait
   *  estimate falls back to queue_settings.default_service_duration_minutes
   *  (see durationFromRow/getDefaultServiceDurationMinutes above). Callers
   *  (WhatsApp's handleServiceSelection, the kiosk's submitKioskQueueJoin)
   *  are responsible for enforcing require_service_selection themselves
   *  BEFORE calling this — joinQueue() itself doesn't re-check the flag,
   *  it just accepts whatever service (or lack of one) it's given. */
  service: CatalogService | null
  /** Further services in the same visit (multi-service). Omit for the usual
   *  single-service walk-in. Total count, primary included, must not exceed
   *  queue_settings.max_services_per_queue_entry. If `service` is null these
   *  are ignored: no service selection means no services at all. */
  extraServices?: CatalogService[]
  /** Raw or normalized — ensureCustomer() normalizes internally. */
  phone: string
  /** The location whose queue is being joined. Must be a usable location of the tenant (else
   *  LOCATION_NOT_AVAILABLE). Omit it and the database puts the entry in the tenant's default location;
   *  the position and wait are then worked out tenant-wide, exactly as before locations existed. */
  locationId?: string
}

export interface JoinQueueResult {
  /** The new queue_entries row. Used to build the live-tracking link (lib/services/queue-tracking.ts). */
  entryId: string
  customer: Customer
  /** The services actually saved on the entry, primary first. Empty when the
   *  walk-in joined without a service. */
  services: CatalogService[]
  position: number
  etaMinutes: number
  /** Permanent for this entry's lifetime — see formatQueueTicketNumber()
   *  and the queue_entries.ticket_number column comment. This is what
   *  should be printed on a kiosk slip or shown on a "Now Serving"
   *  display; `position` above is a live number that reshuffles as the
   *  queue moves and is NOT safe to print on paper. */
  ticketNumber: number
  /** This tenant's queue_settings.ticket_number_prefix — pass this to
   *  formatQueueTicketNumber() alongside ticketNumber rather than
   *  hardcoding "Q" at the call site. */
  ticketPrefix: string
}

/**
 * Creates the tenant_customers row if needed, inserts the queue_entries
 * row, and returns this customer's position + ETA via the same
 * getQueueSimulation() the admin dashboard uses — so a customer joining
 * by WhatsApp/kiosk and staff looking at the dashboard are always
 * looking at the same number, never two separate calculations that can
 * disagree. The one place a `queue_entries` row gets created from a
 * customer-facing flow.
 *
 * PLAN BILLING: enforces the tenant's plan visit cap via
 * assertWithinVisitLimit(), same as booking.ts's createBooking() — run
 * first and cheapest, before the ticket-number round trip or the insert,
 * for the same "check first, write nothing on failure" reason. This was
 * previously missing here entirely (createBooking() had it, joinQueue()
 * didn't), which meant a walk-in queue join never counted against a
 * Free-plan tenant's cap no matter how many they'd already used — fixed
 * as part of the billing work; see PLAN_VISIT_LIMIT_REACHED handling in
 * handleServiceSelection below for the customer-facing message.
 *
 * TICKET NUMBER ASSIGNMENT: resolved via next_queue_ticket_number() —
 * atomic per (tenant, calendar day in the TENANT's own timezone) — and
 * included in the insert. This is a separate round-trip from the insert
 * itself (not one atomic transaction with it), so a network failure
 * between the two could in principle leave a gap in the day's numbering
 * (a number allocated but never used). That's an acceptable, standard
 * trade-off for this kind of ticketing — the guarantee that actually
 * matters is uniqueness (never two entries sharing a number), not
 * gaplessness, and uniqueness is guaranteed by the counter table's atomic
 * UPSERT regardless.
 *
 * QUEUE SIZE: throws QUEUE_FULL when queue_settings.max_queue_size is reached
 * (waiting + called). The trigger enforce_max_queue_size re-checks it atomically
 * at insert, so two simultaneous joins cannot both take the last place.
 *
 * MULTI-SERVICE: throws QUEUE_TOO_MANY_SERVICES if more services were sent
 * than queue_settings.max_services_per_queue_entry allows (checked first,
 * from the database, never from the client). queue_entry_services is written
 * AFTER the entry because it needs the entry's id; if that second write
 * fails the entry is deliberately NOT rolled back. The insert already fired
 * the "joined" WhatsApp message (see notify_queue_entry), so removing the
 * entry would leave a customer with a message about a place that no longer
 * exists. They keep their place with the primary service only, the error is
 * logged, and the result's `services` says what was really saved.
 *
 * KNOWN GAP: this is currently the ONLY place that assigns a
 * ticket_number. A queue_entries row inserted by any other path — most
 * notably the promote_bookings_to_queue() pg_cron job that unify-with-
 * queue relies on (see booking_settings.unify_with_queue) — will have
 * ticket_number = null unless that job is separately updated to call
 * next_queue_ticket_number() itself. Flagging this rather than silently
 * leaving promoted bookings ticket-less.
 */
export async function joinQueue(tenantId: string, params: JoinQueueParams): Promise<JoinQueueResult> {
  const { service, extraServices = [], phone, locationId } = params
  const supabase = getClientOrThrow()
  // Queue is a per-shop switch (tenant_modules); a shop without it takes no joins from any channel.
  await assertProductEnabled(supabase, tenantId, "queue")
  // A caller-supplied location must be a live location of THIS tenant before anything is counted or written.
  if (locationId) await assertLocationUsable(supabase, tenantId, locationId)

  // Primary first, repeats dropped; empty when the walk-in picked nothing.
  const chosenServices = service ? dedupeServices([service, ...extraServices]) : []

  if (chosenServices.length > (await readMaxServicesPerQueueEntry(supabase, tenantId))) {
    throw new Error(QUEUE_TOO_MANY_SERVICES)
  }

  // Plan enforcement runs first and cheapest — no point assigning a
  // ticket number or claiming anything for a join that's about to be
  // rejected because the tenant is over their monthly visit cap anyway.
  await assertWithinVisitLimit(supabase, tenantId)

  // Walk-in limit (Queue rules > Maximum queue size). Before the ticket number is
  // allocated so a full queue never burns numbers.
  await assertQueueNotFull(supabase, tenantId, locationId)

  // Same minimal (phone-only) customer creation as booking.ts's
  // createBooking() — queueing isn't gated behind full registration
  // either.
  const customer = await ensureCustomer(tenantId, phone)
  const joinedAt = new Date().toISOString()

  const timezone = await getTenantTimezone(supabase, tenantId, locationId)
  const ticketDate = todayInTimezone(timezone)

  // Ticket numbers restart per location per day (the default location keeps the tenant's original counter).
  // Without a location the call is exactly what it was before locations existed.
  const { data: ticketNumber, error: ticketError } = await supabase.rpc("next_queue_ticket_number", {
    ...(locationId ? { p_location_id: locationId } : {}),
    p_tenant_id: tenantId,
    p_ticket_date: ticketDate,
  })

  if (ticketError) throw new Error(`Failed to assign a queue ticket number: ${ticketError.message}`)

  const ticketPrefix = await getTicketNumberPrefix(supabase, tenantId)

  const { data: inserted, error } = await supabase
    .from("queue_entries")
    .insert([
      {
        tenant_id: tenantId,
        customer_id: customer.id,
        service_id: service?.id ?? null,
        status: "waiting",
        joined_at: joinedAt,
        ticket_number: ticketNumber,
        // Only sent when the caller chose a location; otherwise the database fills in the tenant's default.
        ...(locationId ? { location_id: locationId } : {}),
      },
    ])
    .select("id")
    .single()

  if (error) throw new Error(error.message)

  // Full service list, in the order the customer picked them. Not rolled back
  // on failure — see MULTI-SERVICE in this function's doc comment.
  let savedServices = chosenServices
  if (chosenServices.length > 0) {
    const { error: linkError } = await supabase.from("queue_entry_services").insert(
      chosenServices.map((s, index) => ({
        queue_entry_id: inserted.id,
        service_id: s.id,
        tenant_id: tenantId,
        position: index + 1,
      })),
    )
    if (linkError) {
      console.error("[queue] Failed to save the entry's services, keeping the primary only", {
        tenantId,
        queueEntryId: inserted.id,
        error: linkError.message,
      })
      savedServices = chosenServices.slice(0, 1)
    }
  }

  const simulation = await getQueueSimulation(tenantId, locationId)
  const own = simulation.get(inserted.id)

  // Fallbacks below only matter if the simulation somehow doesn't contain
  // the entry we just inserted, which shouldn't happen — defensive, not
  // the expected path. The etaMinutes fallback mirrors durationFromRow's
  // own fallback (service's real duration when we have one, otherwise the
  // same constant durationFromRow would have used).
  return {
    entryId: inserted.id,
    customer,
    services: savedServices,
    position: own?.position ?? 1,
    etaMinutes:
      own?.etaMinutes ??
      (savedServices.length > 0
        ? savedServices.reduce((sum, s) => sum + s.durationMinutes, 0)
        : DEFAULT_SERVICE_DURATION_MINUTES),
    ticketNumber,
    ticketPrefix,
  }
}

// ============================================================================
// STEP: service selection → join immediately
// ============================================================================

/**
 * The menu sent right after a successful join: only the three rows that make
 * sense now — Check Status, My Profile and Cancel Now. (Booking and joining
 * again are left off: the customer is already in the queue.) Filtered from the shared
 * menu by row id, so titles and ids stay defined in one place and a tap is
 * routed by action-router.ts exactly like any other menu tap.
 */
function buildQueuedFollowUp() {
  const menu = buildServicesListMessage("Need anything else while you wait? 👇")
  const keep: string[] = [MENU_ROW_IDS.status, MENU_ROW_IDS.profile, MENU_ROW_IDS.cancel]
  if (!menu.list) return menu
  return {
    ...menu,
    list: {
      ...menu.list,
      sections: menu.list.sections.map((section) => ({
        ...section,
        rows: section.rows.filter((row) => keep.includes(row.id)),
      })),
    },
  }
}

async function handleServiceSelection(tenantId: string, state: ConversationState, message: IncomingMessage): Promise<ActionResult> {
  const data = getQueueData(state)
  const services = data.services ?? []
  const maxServices = data.maxServices ?? 1
  const location = data.locationId ? { id: data.locationId, name: data.locationName ?? "" } : undefined

  const picks = parseServicePicks(rawReplyText(message), services.length, maxServices)
  if (!picks.ok) {
    return {
      reply: picks.reason === "too_many" ? tooManyServicesMessage(maxServices) : invalidSelectionMessage(services.length),
      buttons: [],
      nextState: state,
    }
  }

  const [selectedService, ...extraServices] = picks.indexes.map((i) => services[i])
  return joinAndReply(tenantId, message.from, selectedService, extraServices, maxServices, location)
}

/**
 * Joins the queue and builds the WhatsApp reply, including the friendly replies for
 * every expected refusal. Shared by the numbered-list flow (handleServiceSelection)
 * and the no-service flow (startQueueFlow with the setting off, `selectedService` null).
 */
async function joinAndReply(
  tenantId: string,
  phone: string,
  selectedService: CatalogService | null,
  extraServices: CatalogService[],
  maxServices: number,
  /** The location chosen by the customer (shops with several). Omit for a single-location shop. */
  location?: { id: string; name: string },
): Promise<ActionResult> {
  // Backstop for the router's name gate (name-gate.ts): every WhatsApp join passes through here, so a customer with
  // no name on file is asked before any ticket is created, unless the shop turned "Ask customers for their name" off
  // in Queue rules. (The kiosk and the admin "Add walk-in" call joinQueue() directly and are deliberately not gated.)
  if (await readRequireCustomerName(tenantId, "queue")) {
    const known = await getCustomer(tenantId, phone)
    if (!known?.name) {
      return { reply: ASK_NAME, buttons: [], nextState: { state: NAME_STATE, data: { entry: "queue" } } }
    }
  }

  try {
    const { position, etaMinutes, entryId } = await joinQueue(tenantId, {
      service: selectedService,
      extraServices,
      phone,
      ...(location ? { locationId: location.id } : {}),
    })
    const { showWait } = await getQueueCustomerRules(tenantId)

    return {
      reply:
        locationPrefix(location) +
        (selectedService
          ? joinedQueueMessage(combineServices([selectedService, ...extraServices]), position, etaMinutes, showWait)
          : joinedQueueNoServiceMessage(position, etaMinutes, showWait)) +
        (await queueTrackingNote(getClientOrThrow(), tenantId, entryId)) +
        (await getTenantWebLinkNote(tenantId)),
      buttons: [],
      nextState: null,
      followUp: [buildQueuedFollowUp()],
    }
  } catch (error) {
    if (error instanceof Error && error.message === QUEUE_TOO_MANY_SERVICES) {
      return { reply: tooManyServicesMessage(maxServices), buttons: [], nextState: null }
    }
    if (error instanceof Error && error.message === LOCATION_NOT_AVAILABLE) {
      return { reply: locationUnavailableMessage(), buttons: [], nextState: null }
    }
    if (error instanceof Error && (error.message === QUEUE_FULL || error.message.includes("queue is full"))) {
      // TODO: move into lib/services/messages/queue.ts as queueFullMessage(), like the other replies.
      return {
        reply: "Sorry, the queue is full right now. Please try again a little later.",
        buttons: [],
        nextState: null,
      }
    }
    if (error instanceof Error && error.message === PLAN_VISIT_LIMIT_REACHED) {
      // TODO: move this into lib/services/messages/queue.ts as a proper
      // planLimitReachedMessage(), same as booking.ts's matching TODO —
      // inlined here for now for the same reason: not guessing at that
      // file's conventions mid-merge.
      return {
        reply: "Sorry, this shop has reached its queue limit for this month. Please try again next month, or contact them directly.",
        buttons: [],
        nextState: null,
      }
    }
    // The database refuses a walk-in join in four expected situations
    // (triggers enforce_walkin_business_hours / block_duplicate_queue_entry /
    // enforce_max_queue_size, the last handled above).
    // Each gets its own friendly reply instead of the generic error.
    const dbMessage = error instanceof Error ? error.message : ""
    if (dbMessage.includes("currently closed")) {
      return { reply: queueShopClosedMessage(), buttons: [], nextState: null }
    }
    if (dbMessage.includes("already in the queue")) {
      return { reply: queueAlreadyInQueueMessage(), buttons: [], nextState: null }
    }
    if (dbMessage.includes("already have an upcoming booking")) {
      return { reply: queueHasUpcomingBookingMessage(), buttons: [], nextState: null }
    }
    console.error("[queue] Error joining queue", { tenantId, error })
    return { reply: queueErrorMessage(), buttons: [], nextState: null }
  }
}

// ============================================================================
// STATE DISPATCH
// ============================================================================

async function handleState(tenantId: string, state: ConversationState, message: IncomingMessage): Promise<ActionResult | null> {
  switch (state.state) {
    case QUEUE_STATE_LOCATION_SELECTION:
      return handleLocationSelection(tenantId, state, message)
    case QUEUE_STATE_SERVICE_SELECTION:
      return handleServiceSelection(tenantId, state, message)
    default:
      return null
  }
}

export const queueService = {
  startQueueFlow,
  handleState,
}
