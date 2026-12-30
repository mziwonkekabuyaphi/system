// Price colour and aisles of a seated section. Missing table or row = the default look.
import type { SupabaseClient } from "@supabase/supabase-js"

export interface SeatStyle { colour: string; aisles: number[]; curve: number; shape: "rows" | "tables" }
export const DEFAULT_STYLE: SeatStyle = { colour: "#1d5fa8", aisles: [], curve: 0, shape: "rows" }

export async function loadSeatStyle(db: SupabaseClient, tenantId: string, ticketTypeId: string): Promise<SeatStyle> {
  const { data } = await db.from("event_seat_section_style").select("colour,aisles,curve,shape").eq("tenant_id", tenantId).eq("ticket_type_id", ticketTypeId).maybeSingle()
  return (data as SeatStyle | null) ?? DEFAULT_STYLE
}

/** How far (px) the seat at position i of a row of n drops: the middle drops most, so the ends wrap toward the stage. */
export function curveDrop(i: number, n: number, curve: number, step: number): number {
  if (n < 2) return 0
  const t = (i / (n - 1)) * 2 - 1
  return Math.round(curve * step * (1 - t * t))
}

/** Centre of chair i of n, evenly round a circle of radius r, starting at the top. */
export function chairPos(i: number, n: number, r: number): { x: number; y: number } {
  const a = (i / Math.max(1, n)) * 2 * Math.PI - Math.PI / 2
  return { x: Math.round(r * Math.cos(a)), y: Math.round(r * Math.sin(a)) }
}
