// Price colour and aisles of a seated section. Missing table or row = the default look.
import type { SupabaseClient } from "@supabase/supabase-js"

export interface SeatStyle { colour: string; aisles: number[] }
export const DEFAULT_STYLE: SeatStyle = { colour: "#1d5fa8", aisles: [] }

export async function loadSeatStyle(db: SupabaseClient, tenantId: string, ticketTypeId: string): Promise<SeatStyle> {
  const { data } = await db.from("event_seat_section_style").select("colour,aisles").eq("tenant_id", tenantId).eq("ticket_type_id", ticketTypeId).maybeSingle()
  return (data as SeatStyle | null) ?? DEFAULT_STYLE
}
