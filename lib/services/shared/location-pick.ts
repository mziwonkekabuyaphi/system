// lib/services/shared/location-pick.ts
/**
 * The WhatsApp "Which location?" step, shared by booking.ts and queue.ts.
 * ------------------------------------------------------------------------
 * A shop with TWO OR MORE usable locations (tenant_locations) asks the customer which branch before showing
 * services, times or the queue. A shop with ONE location never sees this step: loadPickableLocations()
 * returns [] for it and every flow behaves exactly as it did before locations existed.
 *
 * Row ids use the "bk_" prefix on purpose. action-router.ts skips its reset-word check for taps that start with
 * bk_, so a branch called "Menu Street" or "Stop Shop" can't throw the customer back to the main menu.
 * Typed numbers (and typed names) still work, same as the other tap lists.
 *
 * Only the lookup touches the database. The list and the reading of a reply are plain functions.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ActionResult } from "@/lib/types/action"
import type { ConversationState } from "@/lib/services/state"

import { getTenantLocations } from "@/lib/services/shared/locations"
import { listReply, pageRows, tappedNumber } from "@/lib/services/shared/tap-lists"

/** Row id of a location in the list: "bk_loc:<index into the list kept in state>". */
export const TAP_LOCATION = "bk_loc:"
/** Same "More ▸" prefix booking.ts uses, so the router treats it as a list tap too. */
const TAP_LOCATION_MORE = "bk_more:"

/** WhatsApp list limits: row title 24 characters, row description 72. */
const ROW_TITLE_MAX = 24
const ROW_DESCRIPTION_MAX = 72

/** What conversation state remembers about each location offered. Kept small. */
export interface PickableLocation {
  id: string
  name: string
  address?: string | null
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/**
 * The locations a customer can choose between: every usable location of the shop, default first, but ONLY
 * when there are two or more. One location (or none, or a failed lookup) returns [] meaning "don't ask": the
 * caller carries on tenant-wide exactly as before locations existed. Never throws.
 */
export async function loadPickableLocations(supabase: SupabaseClient, tenantId: string): Promise<PickableLocation[]> {
  try {
    const all = await getTenantLocations(supabase, tenantId)
    if (all.length < 2) return []
    return all.map((l) => ({ id: l.id, name: l.name, address: l.address }))
  } catch (error) {
    console.error("[location-pick] Could not load the locations, not asking", { tenantId, error })
    return []
  }
}

/**
 * The "Which location?" list as the whole reply. `state` is the calling flow's own location state name and
 * `data` is whatever else that flow wants kept while the customer chooses (for example the staff member they
 * asked for). The offered locations are stored under `locationOptions`.
 */
export function locationListReply(args: {
  body: string
  locations: PickableLocation[]
  page: number
  state: string
  data?: Record<string, unknown>
}): ActionResult {
  const rows = pageRows(
    args.locations,
    args.page,
    0,
    (location, i) => ({
      id: `${TAP_LOCATION}${i}`,
      title: truncate(location.name, ROW_TITLE_MAX),
      ...(location.address ? { description: truncate(location.address, ROW_DESCRIPTION_MAX) } : {}),
    }),
    TAP_LOCATION_MORE,
  )
  return listReply(args.body, "Choose location", [{ title: "Locations", rows }], {
    state: args.state,
    data: { ...(args.data ?? {}), locationOptions: args.locations } as ConversationState["data"],
  })
}

export type LocationPick =
  | { kind: "picked"; location: PickableLocation }
  | { kind: "more"; page: number }
  | { kind: "invalid" }

/**
 * Reads the customer's answer to the location list: a tapped row, the "More ▸" row, or (old chats, typing)
 * a number or the location's name.
 */
export function readLocationPick(message: IncomingMessage, options: PickableLocation[]): LocationPick {
  const page = tappedNumber(message, TAP_LOCATION_MORE)
  if (page !== null) return { kind: "more", page }

  const raw = (message.text ?? message.contentSummary ?? "").trim()
  const index = tappedNumber(message, TAP_LOCATION) ?? Number(raw) - 1
  const byIndex = Number.isInteger(index) ? options[index] : undefined
  if (byIndex) return { kind: "picked", location: byIndex }

  // A typed name, but only when the customer didn't tap something else.
  if (!message.interactiveId && raw) {
    const lower = raw.toLowerCase()
    const byName = options.find((o) => o.name.trim().toLowerCase() === lower)
    if (byName) return { kind: "picked", location: byName }
  }
  return { kind: "invalid" }
}
