// app/admin/events/attendee-actions.ts
"use server"

/** Attendee names: see who holds each ticket, fix a name at the door, export the list. */

import { createSessionClient } from "@/lib/supabase/session-server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isModuleEnabled } from "@/lib/tenant/modules"

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface AttendeeRow {
  ticketId: string
  ticketNumber: string
  tier: string
  seat: string | null
  holderName: string | null
  buyerName: string | null
  buyerPhone: string | null
  status: string
  checkedIn: boolean
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GENERIC = "Something went wrong. Please try again."

async function scope() {
  const check = await requireTenantPermission("tickets.view")
  if (!check.ok) return { ok: false as const, error: check.error }
  const tenantId = check.member.tenantId
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  if (!(await isModuleEnabled(tenantId, "events"))) return { ok: false as const, error: "Events isn't switched on for your business." }
  return { ok: true as const, db, tenantId }
}

type Row = Record<string, unknown>

async function loadRows(eventId: string): Promise<Result<AttendeeRow[]>> {
  const s = await scope()
  if (!s.ok) return s
  if (!UUID_RE.test(eventId)) return { ok: false, error: "Event not found." }
  const { db, tenantId } = s

  const tickets: Row[] = []
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await db
      .from("event_tickets")
      .select("id,ticket_number,ticket_type_id,customer_id,customer_phone,status,entries_used,holder_name,seat_label")
      .eq("tenant_id", tenantId)
      .eq("event_id", eventId)
      .in("status", ["issued", "used"])
      .order("ticket_number")
      .range(from, from + 999)
    if (error) return { ok: false, error: GENERIC }
    tickets.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) break
  }

  const { data: tiers } = await db.from("event_ticket_types").select("id,name").eq("tenant_id", tenantId).eq("event_id", eventId)
  const tierName = new Map(((tiers ?? []) as Row[]).map((t) => [String(t.id), String(t.name)]))
  const customerIds = [...new Set(tickets.map((t) => t.customer_id).filter((v): v is string => typeof v === "string"))]
  const customers = new Map<string, { name: string | null; phone: string | null }>()
  for (let i = 0; i < customerIds.length; i += 200) {
    const { data } = await db.from("tenant_customers").select("id,full_name,phone").eq("tenant_id", tenantId).in("id", customerIds.slice(i, i + 200))
    for (const c of (data ?? []) as Row[]) customers.set(String(c.id), { name: (c.full_name as string | null) ?? null, phone: (c.phone as string | null) ?? null })
  }

  return {
    ok: true,
    data: tickets.map((t) => {
      const buyer = typeof t.customer_id === "string" ? customers.get(t.customer_id) : undefined
      return {
        ticketId: String(t.id),
        ticketNumber: String(t.ticket_number),
        tier: tierName.get(String(t.ticket_type_id)) ?? "Ticket",
        seat: (t.seat_label as string | null) ?? null,
        holderName: (t.holder_name as string | null) ?? null,
        buyerName: buyer?.name ?? null,
        buyerPhone: buyer?.phone ?? (t.customer_phone as string | null) ?? null,
        status: String(t.status),
        checkedIn: Number(t.entries_used) > 0,
      }
    }),
  }
}

export async function loadAttendees(eventId: string): Promise<Result<AttendeeRow[]>> {
  try {
    return await loadRows(eventId)
  } catch (err) {
    console.error("[attendees] load failed", err)
    return { ok: false, error: GENERIC }
  }
}

/** Sets (or, with an empty name, clears) the name on a ticket. The database checks the permission. */
export async function setTicketHolder(ticketId: string, name: string): Promise<Result<null>> {
  try {
    const s = await scope()
    if (!s.ok) return s
    if (!UUID_RE.test(ticketId)) return { ok: false, error: "Ticket not found." }
    const session = await createSessionClient()
    const { error } = await session.rpc("event_set_ticket_holder", { p_ticket_id: ticketId, p_name: name })
    if (error) return { ok: false, error: /2 to 80/.test(error.message) ? "A name needs 2 to 80 characters." : /Not authorized/.test(error.message) ? "You don't have permission to name tickets." : GENERIC }
    return { ok: true, data: null }
  } catch (err) {
    console.error("[attendees] set name failed", err)
    return { ok: false, error: GENERIC }
  }
}

function csvCell(value: string | null): string {
  let v = value ?? ""
  // A name starting with = + - @ would run as a formula when the file is opened in a spreadsheet.
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`
  return `"${v.replace(/"/g, '""')}"`
}

/** The attendee list as CSV text (name, ticket, seat, buyer, checked in). */
export async function exportAttendeesCsv(eventId: string): Promise<Result<string>> {
  try {
    const res = await loadRows(eventId)
    if (!res.ok) return res
    const head = ["Name on ticket", "Ticket number", "Ticket type", "Seat", "Bought by", "Buyer phone", "Checked in"]
    const lines = res.data.map((r) => [r.holderName, r.ticketNumber, r.tier, r.seat, r.buyerName, r.buyerPhone, r.checkedIn ? "Yes" : "No"].map(csvCell).join(","))
    return { ok: true, data: [head.map(csvCell).join(","), ...lines].join("\r\n") }
  } catch (err) {
    console.error("[attendees] export failed", err)
    return { ok: false, error: GENERIC }
  }
}
