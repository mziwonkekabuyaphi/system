// app/track/[token]/queue-data.ts
//
// Server-only loader for the public QUEUE tracker. Same idea as data.ts (orders): the token IS the credential, matched
// exactly (32 hex chars, 122 random bits), read with the service-role client, and trimmed through
// buildQueueTrackingModel before it reaches the page. Nothing about other customers leaves the server except
// "N people ahead".
//
// The place in line and the wait come from getQueueSimulation(): the same numbers the admin queue screen shows,
// so the page and the shop never disagree.

import { cache } from "react"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { TRACKING_TOKEN_RE } from "@/lib/services/orders/orders.tracking"
import { getQueueSimulation } from "@/lib/services/queue"
import { TICKET_NUMBER_DIGITS } from "@/lib/services/ticket-format"
import { buildQueueTrackingModel, type QueueSlot, type QueueTrackingModel } from "@/lib/services/queue-tracking-model"
import { readableOn, safeTimezone, text, waDigits, type TrackingShop } from "./data"

export type QueueTrackingLookup =
  | { status: "ok"; model: QueueTrackingModel; shop: TrackingShop; serverNow: string }
  | { status: "not_found" }
  | { status: "error" }

type Slot = { position: number; etaMinutes: number; runningLate: boolean }

// A busy night has many open pages, each refreshing every 30 s. The simulation reads several tables, so one result is
// shared for a few seconds per shop/location instead of being rebuilt for every visitor.
const SIM_TTL_MS = 10_000
const simCache = new Map<string, { at: number; value: Map<string, Slot> }>()

async function slotFor(tenantId: string, locationId: string | null, entryId: string): Promise<QueueSlot | null> {
  const key = `${tenantId}:${locationId ?? ""}`
  try {
    let hit = simCache.get(key)
    if (!hit || Date.now() - hit.at > SIM_TTL_MS) {
      const value = (await getQueueSimulation(tenantId, locationId ?? undefined)) as Map<string, Slot>
      if (simCache.size > 200) simCache.clear()
      hit = { at: Date.now(), value }
      simCache.set(key, hit)
    }
    return hit.value.get(entryId) ?? null
  } catch (e) {
    // The page still works without numbers: "You're in the queue" with the live status.
    console.error("[track] queue simulation failed:", e instanceof Error ? e.message : e)
    return null
  }
}

const ENTRY_SELECT = "id, tenant_id, status, ticket_number, joined_at, called_at, completed_at, service_id, location_id, staff_id, customer_id"

/** One lookup per request (page + metadata share it). */
export const loadQueueTracking = cache(async (token: string): Promise<QueueTrackingLookup> => {
  if (!TRACKING_TOKEN_RE.test(token)) return { status: "not_found" }
  const db = getSupabaseServerClient()
  if (!db) return { status: "error" }

  const { data: entry, error } = await db.from("queue_entries").select(ENTRY_SELECT).eq("tracking_token", token).maybeSingle()
  if (error) {
    console.error("[track] queue entry lookup failed:", error.message)
    return { status: "error" }
  }
  if (!entry) return { status: "not_found" }

  const e = entry as {
    id: string; tenant_id: string; status: string; ticket_number: number | null; joined_at: string
    called_at: string | null; completed_at: string | null; service_id: string | null; location_id: string | null
    staff_id: string | null; customer_id: string | null
  }
  const tenantId = String(e.tenant_id)

  const [tenant, branding, settings, queueSettings, customer, staff, extra, integrations] = await Promise.all([
    db.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    db.from("tenant_branding").select("display_name,logo_url,primary_color,remove_powered_by").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_settings").select("timezone,brand_name,contact_phone").eq("tenant_id", tenantId).maybeSingle(),
    db.from("queue_settings").select("ticket_number_prefix,notify_before_turn_position,show_estimated_wait,allow_position_check").eq("tenant_id", tenantId).maybeSingle(),
    e.customer_id ? db.from("tenant_customers").select("full_name").eq("id", e.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    // Only shown once the customer has been called, and only the first name (see the model).
    e.staff_id && e.status === "called" ? db.from("staff").select("name").eq("id", e.staff_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("queue_entry_services").select("service_id, position").eq("queue_entry_id", e.id).order("position", { ascending: true }),
    db.from("tenant_whatsapp_integrations").select("display_phone_number,status").eq("tenant_id", tenantId).limit(5),
  ])

  // Services in the order the customer picked them; fall back to the single service on the entry.
  const serviceIds = ((extra.data ?? []) as Array<{ service_id: string }>).map((r) => r.service_id)
  if (serviceIds.length === 0 && e.service_id) serviceIds.push(e.service_id)
  let services: string[] = []
  if (serviceIds.length > 0) {
    const { data: rows } = await db.from("services").select("id,name").in("id", serviceIds)
    const nameById = new Map(((rows ?? []) as Array<{ id: string; name: string }>).map((r) => [r.id, r.name]))
    services = serviceIds.map((id) => nameById.get(id)).filter((n): n is string => !!n)
  }

  const b = (branding.data ?? {}) as Record<string, unknown>
  const s = (settings.data ?? {}) as Record<string, unknown>
  const q = (queueSettings.data ?? {}) as Record<string, unknown>
  const timezone = safeTimezone(s.timezone)
  const logo = text(b.logo_url)
  const accent = text(b.primary_color)
  const accentOk = accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : null
  const integ = ((integrations.data ?? []) as Array<{ display_phone_number: string | null; status: unknown }>).find((r) => String(r.status) === "active")

  // Only a waiting customer needs the simulation (position + wait).
  const slot = e.status === "waiting" ? await slotFor(tenantId, e.location_id, e.id) : null
  const now = new Date()

  const model = buildQueueTrackingModel(
    {
      status: e.status,
      ticket_number: e.ticket_number,
      joined_at: e.joined_at,
      called_at: e.called_at,
      completed_at: e.completed_at,
      customer_name: (customer.data as { full_name?: string | null } | null)?.full_name ?? null,
      services,
      staff_name: (staff.data as { name?: string | null } | null)?.name ?? null,
    },
    slot,
    {
      ticketPrefix: text(q.ticket_number_prefix) ?? "Q",
      ticketDigits: TICKET_NUMBER_DIGITS,
      showPosition: q.allow_position_check !== false,
      showWait: q.show_estimated_wait !== false,
      nearlyAhead: Number.isFinite(Number(q.notify_before_turn_position)) ? Number(q.notify_before_turn_position) : 2,
      timezone,
    },
    now,
  )

  return {
    status: "ok",
    model,
    serverNow: now.toISOString(),
    shop: {
      name: text(b.display_name) ?? text(s.brand_name) ?? text((tenant.data as { name?: string } | null)?.name) ?? "Your visit",
      logoUrl: logo && /^https:\/\//i.test(logo) ? logo : null,
      accent: accentOk,
      onAccent: readableOn(accentOk),
      showPoweredBy: b.remove_powered_by !== true,
      timezone,
      contactPhone: waDigits(integ?.display_phone_number) ?? waDigits(s.contact_phone),
    },
  }
})
