"use server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { readSeatLink } from "@/lib/services/seat-link"

export async function holdSeats(token: string, seatIds: string[]): Promise<{ ok: boolean; message: string }> {
  const link = readSeatLink(token)
  const supabase = getSupabaseServerClient()
  if (!link || !supabase) return { ok: false, message: "This link has expired. Go back to WhatsApp and start again." }
  if (!Array.isArray(seatIds) || seatIds.length !== link.quantity) return { ok: false, message: `Choose ${link.quantity} seat(s).` }
  const { error } = await supabase.rpc("event_hold_seats_whatsapp", { p_tenant_id: link.tenantId, p_ticket_type_id: link.tierId, p_seat_ids: seatIds, p_hold_key: link.holdKey })
  if (error) return { ok: false, message: error.message.includes("just taken") ? "Someone just took one of those seats. Please pick again." : "Couldn't hold those seats. Please try again." }
  return { ok: true, message: "Seats held for 15 minutes. Go back to WhatsApp and send: done" }
}
