// app/admin/events/seating-actions.ts
"use server"

/**
 * Reserved seating: lay out sections, block seats, see who sits where. Only for events with "Reserved seating" switched on
 * (and shops that enabled the feature). Seats are created and changed by database functions that check the permission.
 */

import { createSessionClient } from "@/lib/supabase/session-server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { DEFAULT_STYLE, loadSeatStyle, type SeatStyle } from "@/lib/services/seat-style"
import { isModuleEnabled } from "@/lib/tenant/modules"

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface SeatCell {
  id: string
  rowNo: number
  rowLabel: string
  seatNo: number
  seatLabel: string
  blocked: boolean
  /** Set when a live ticket holds this seat. */
  taken: { ticketNumber: string; holder: string | null; used: boolean } | null
}

export interface SeatSection {
  ticketTypeId: string
  name: string
  seated: boolean
  sold: number
  rows: number
  seatsPerRow: number
  seats: SeatCell[]
  style: SeatStyle
}

export interface SeatingData {
  eventName: string
  reserved: boolean
  sections: SeatSection[]
}

export interface SectionLayoutInput {
  ticketTypeId: string
  rows: number
  seatsPerRow: number
  rowStyle: "letters" | "numbers"
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GENERIC = "Something went wrong. Please try again."
// Messages written for the person using this screen. Anything else is hidden behind GENERIC.
const SAFE = /already sold|Cancel them|Switch on reserved seating|1 to 52 rows|1 to 100 seats|at most 5000|That seat is sold|Seat not found|Section not found|Not authorized|not enabled/i

function say(message: string | undefined): string {
  return message && SAFE.test(message) ? message : GENERIC
}

async function scope(permission: "events.view" | "events.manage") {
  const check = await requireTenantPermission(permission)
  if (!check.ok) return { ok: false as const, error: check.error }
  const tenantId = check.member.tenantId
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  if (!(await isModuleEnabled(tenantId, "events"))) return { ok: false as const, error: "Events isn't switched on for your business." }
  return { ok: true as const, db, tenantId }
}

type Row = Record<string, unknown>

async function readAll(page: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    const batch = (data ?? []) as Row[]
    rows.push(...batch)
    if (batch.length < 1000) break
  }
  return rows
}

export async function loadSeating(eventId: string): Promise<Result<SeatingData>> {
  try {
    const s = await scope("events.view")
    if (!s.ok) return s
    if (!UUID_RE.test(eventId)) return { ok: false, error: "Event not found." }
    const { db, tenantId } = s

    const { data: event } = await db.from("events").select("id,name,reserved_seating").eq("tenant_id", tenantId).eq("id", eventId).maybeSingle()
    if (!event) return { ok: false, error: "Event not found." }

    const { data: tiers } = await db.from("event_ticket_types").select("id,name,sold,seated,sort_order").eq("tenant_id", tenantId).eq("event_id", eventId).order("sort_order")
    const seats = await readAll((a, b) =>
      db.from("event_seats").select("id,ticket_type_id,row_no,seat_no,row_label,seat_label,blocked").eq("tenant_id", tenantId).eq("event_id", eventId).order("ticket_type_id").order("row_no").order("seat_no").range(a, b),
    )

    // Who sits where is only shown to people who may see tickets.
    const taken = new Map<string, SeatCell["taken"]>()
    if ((await requireTenantPermission("tickets.view")).ok) {
      const held = await readAll((a, b) =>
        db.from("event_tickets").select("id,seat_id,ticket_number,holder_name,status").eq("tenant_id", tenantId).eq("event_id", eventId).not("seat_id", "is", null).in("status", ["issued", "used"]).order("id").range(a, b),
      )
      for (const t of held) taken.set(String(t.seat_id), { ticketNumber: String(t.ticket_number), holder: (t.holder_name as string | null) ?? null, used: t.status === "used" })
    }

    const sections: SeatSection[] = ((tiers ?? []) as Row[]).map((t) => {
      const mine = seats.filter((x) => x.ticket_type_id === t.id)
      const cells: SeatCell[] = mine.map((x) => ({
        id: String(x.id),
        rowNo: Number(x.row_no),
        rowLabel: String(x.row_label),
        seatNo: Number(x.seat_no),
        seatLabel: String(x.seat_label),
        blocked: x.blocked === true,
        taken: taken.get(String(x.id)) ?? null,
      }))
      return {
        ticketTypeId: String(t.id),
        name: String(t.name),
        seated: t.seated === true,
        sold: Number(t.sold) || 0,
        rows: new Set(cells.map((c) => c.rowNo)).size,
        seatsPerRow: cells.reduce((m, c) => Math.max(m, c.seatNo), 0),
        seats: cells,
        style: DEFAULT_STYLE,
      }
    })
    await Promise.all(sections.map(async (x) => { x.style = await loadSeatStyle(db, tenantId, x.ticketTypeId) }))
    return { ok: true, data: { eventName: String(event.name), reserved: event.reserved_seating === true, sections } }
  } catch (err) {
    console.error("[seating] load failed", err)
    return { ok: false, error: GENERIC }
  }
}

/** Creates the seats of the sections given (rows 0 removes a section's seating). Refused once a section has sold tickets. */
export async function saveSeatLayout(eventId: string, sections: SectionLayoutInput[]): Promise<Result<{ seats: number }>> {
  try {
    const s = await scope("events.manage")
    if (!s.ok) return s
    if (!UUID_RE.test(eventId) || sections.some((x) => !UUID_RE.test(x.ticketTypeId))) return { ok: false, error: "Event not found." }
    const payload = sections.map((x) => ({
      ticket_type_id: x.ticketTypeId,
      rows: Math.round(Number(x.rows) || 0),
      seats_per_row: Math.round(Number(x.seatsPerRow) || 0),
      row_style: x.rowStyle === "numbers" ? "numbers" : "letters",
    }))
    const session = await createSessionClient()
    const { data, error } = await session.rpc("event_save_seat_layout", { p_event_id: eventId, p_sections: payload })
    if (error) return { ok: false, error: say(error.message) }
    return { ok: true, data: { seats: Number(data) || 0 } }
  } catch (err) {
    console.error("[seating] save failed", err)
    return { ok: false, error: GENERIC }
  }
}

export async function setSeatBlocked(seatId: string, blocked: boolean): Promise<Result<null>> {
  try {
    const s = await scope("events.manage")
    if (!s.ok) return s
    if (!UUID_RE.test(seatId)) return { ok: false, error: "Seat not found." }
    const session = await createSessionClient()
    const { error } = await session.rpc("event_set_seat_blocked", { p_seat_id: seatId, p_blocked: blocked === true })
    if (error) return { ok: false, error: say(error.message) }
    return { ok: true, data: null }
  } catch (err) {
    console.error("[seating] block failed", err)
    return { ok: false, error: GENERIC }
  }
}

/** Price colour and aisles. Allowed after sales: it changes only how the map looks. */
export async function saveSectionStyle(ticketTypeId: string, colour: string, aisles: number[], curve: number, shape: "rows" | "tables"): Promise<Result<null>> {
  const s = await scope("events.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(ticketTypeId) || !/^#[0-9a-f]{6}$/i.test(colour)) return { ok: false, error: GENERIC }
  const { data: tier } = await s.db.from("event_ticket_types").select("id,sold").eq("tenant_id", s.tenantId).eq("id", ticketTypeId).maybeSingle()
  if (!tier) return { ok: false, error: "Section not found." }
  const clean = [...new Set(aisles.filter((n) => Number.isInteger(n) && n > 0 && n < 100))].sort((a, b) => a - b)
  const was = (await loadSeatStyle(s.db, s.tenantId, ticketTypeId)).shape
  if (Number(tier.sold) > 0 && was !== shape) return { ok: false, error: "Tickets are already sold, so the layout type can't change." }
  const { error } = await s.db.from("event_seat_section_style").upsert({ ticket_type_id: ticketTypeId, tenant_id: s.tenantId, colour, aisles: clean, curve: [1, 2, 3].includes(curve) ? curve : 0, shape: shape === "tables" ? "tables" : "rows" })
  return error ? { ok: false, error: GENERIC } : { ok: true, data: null }
}
