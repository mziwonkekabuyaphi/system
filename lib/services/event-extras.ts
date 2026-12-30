// lib/services/event-extras.ts
// Reserved seating and attendee names. Both are opt-in twice: the shop switches the feature on (Event settings),
// then each event switches it on. Read with select("*") so a database without the migration reads as "off".

import { loadSeatStyle } from "@/lib/services/seat-style"
import type { SupabaseClient } from "@supabase/supabase-js"

export interface EventExtraSettings {
  /** The shop may use reserved seating on its events. */
  seatingEnabled: boolean
  /** The shop may ask for a name on each ticket. */
  attendeeNamesEnabled: boolean
}

export const DEFAULT_EVENT_EXTRAS: EventExtraSettings = { seatingEnabled: false, attendeeNamesEnabled: false }

export function eventExtrasFromRow(row: Record<string, unknown> | null | undefined): EventExtraSettings {
  if (!row) return DEFAULT_EVENT_EXTRAS
  return { seatingEnabled: row.seating_enabled === true, attendeeNamesEnabled: row.attendee_names_enabled === true }
}

export async function loadEventExtras(supabase: SupabaseClient, tenantId: string): Promise<EventExtraSettings> {
  try {
    const { data } = await supabase.from("tenant_event_settings").select("*").eq("tenant_id", tenantId).maybeSingle()
    return eventExtrasFromRow(data as Record<string, unknown> | null)
  } catch {
    return DEFAULT_EVENT_EXTRAS
  }
}

// ----------------------------------------------------------------------------
// Seats on WhatsApp
// ----------------------------------------------------------------------------

export interface SeatRow {
  id: string
  rowNo: number
  rowLabel: string
  seatNo: number
  seatLabel: string
  available: boolean
  /** "Row", or "Table" for a table section. */
  noun?: string
}

/** Every sellable seat of a section with whether it is free right now. [] = not a seated section (or any problem). */
async function readSeats(supabase: SupabaseClient, tenantId: string, ticketTypeId: string): Promise<SeatRow[]> {
  try {
    const { data, error } = await supabase.rpc("event_seat_availability_whatsapp", { p_tenant_id: tenantId, p_ticket_type_id: ticketTypeId })
    if (error || !data) return []
    return (data as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.seat_id),
      rowNo: Number(r.row_no),
      rowLabel: String(r.row_label),
      seatNo: Number(r.seat_no),
      seatLabel: String(r.seat_label),
      available: r.available === true,
    }))
  } catch (error) {
    console.error("[event-extras] seat availability failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
    return []
  }
}

export async function loadSeatAvailability(supabase: SupabaseClient, tenantId: string, ticketTypeId: string): Promise<SeatRow[]> {
  const seats = await readSeats(supabase, tenantId, ticketTypeId)
  if (seats.length === 0) return seats
  const noun = (await loadSeatStyle(supabase, tenantId, ticketTypeId)).shape === "tables" ? "Table" : "Row"
  return seats.map((s) => ({ ...s, noun }))
}

/**
 * Best available, the same rule the database uses when nobody chooses: the front-most row with `qty` seats side by
 * side (centred in that run); otherwise the front-most free seats, even if apart. null = not enough seats.
 */
export function bestSeats(seats: SeatRow[], qty: number): string[] | null {
  const free = seats.filter((s) => s.available).sort((a, b) => a.rowNo - b.rowNo || a.seatNo - b.seatNo)
  if (qty < 1 || free.length < qty) return null
  const byRow = new Map<number, SeatRow[]>()
  for (const s of free) byRow.set(s.rowNo, [...(byRow.get(s.rowNo) ?? []), s])
  for (const [, row] of [...byRow.entries()].sort((a, b) => a[0] - b[0])) {
    let run: SeatRow[] = []
    const runs: SeatRow[][] = []
    for (const s of row) {
      if (run.length > 0 && s.seatNo === run[run.length - 1].seatNo + 1) run.push(s)
      else {
        if (run.length > 0) runs.push(run)
        run = [s]
      }
    }
    if (run.length > 0) runs.push(run)
    const fit = runs.find((r) => r.length >= qty)
    if (fit) {
      const start = Math.floor((fit.length - qty) / 2)
      return fit.slice(start, start + qty).map((s) => s.id)
    }
  }
  return free.slice(0, qty).map((s) => s.id)
}

/** "Row B · seats 2, 3" (several rows: "Row B · seat 2; Row C · seat 4"). */
export function seatsText(seats: SeatRow[], ids: string[]): string {
  const chosen = ids.map((id) => seats.find((s) => s.id === id)).filter((s): s is SeatRow => Boolean(s))
  const byRow = new Map<string, SeatRow[]>()
  for (const s of chosen.sort((a, b) => a.rowNo - b.rowNo || a.seatNo - b.seatNo)) byRow.set(s.rowLabel, [...(byRow.get(s.rowLabel) ?? []), s])
  return [...byRow.entries()].map(([row, list]) => `${chosen[0].noun ?? "Row"} ${row} · seat${list.length > 1 ? "s" : ""} ${list.map((s) => s.seatLabel).join(", ")}`).join("; ")
}

/** [1,2,3,4,7,8] -> "1-4, 7, 8". */
export function freeNumbersText(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j - i >= 2 ? `${sorted[i]}-${sorted[j]}` : sorted.slice(i, j + 1).join(", "))
    i = j + 1
  }
  return parts.join(", ")
}

/** "5 6", "5,6", "5-8" or "5 and 6" -> [5, 6]. Empty when there are no numbers. */
export function parseSeatNumbers(text: string): number[] {
  const out: number[] = []
  const clean = text.replace(/[–—]/g, "-")
  for (const m of clean.matchAll(/(\d{1,3})\s*-\s*(\d{1,3})|(\d{1,3})/g)) {
    if (m[3] !== undefined) out.push(Number(m[3]))
    else {
      const from = Number(m[1])
      const to = Number(m[2])
      for (let n = from; n <= to && n - from < 100; n++) out.push(n)
    }
  }
  return out
}
