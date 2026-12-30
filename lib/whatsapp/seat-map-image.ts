// lib/whatsapp/seat-map-image.ts
// Renders the seat map and uploads it so WhatsApp can fetch it. Never throws: the text seat step must still work.
import { createHash } from "crypto"

import { loadSeatStyle } from "@/lib/services/seat-style"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { renderSeatMapPng, type MapSeat } from "@/lib/whatsapp/seat-map-render"

const BUCKET = "ticket-qrcodes"
/** Bigger sections would be unreadable on a phone. */
const MAX_SEATS = 800

export async function seatMapMedia(tenantId: string, seats: MapSeat[], highlight: string[], tierId: string): Promise<{ url: string; caption: string }[]> {
  try {
    const supabase = getSupabaseServerClient()
    if (!supabase || seats.length === 0 || seats.length > MAX_SEATS) return []
    const png = await renderSeatMapPng(seats, highlight, await loadSeatStyle(supabase, tenantId, tierId))
    // Named by content, so a changed map never shows a cached old picture.
    const path = `${tenantId}/seat-maps/${createHash("sha256").update(png).digest("hex").slice(0, 32)}.png`
    const { error } = await supabase.storage.from(BUCKET).upload(path, png, { contentType: "image/png", upsert: true })
    if (error) throw error
    return [{ url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, caption: highlight.length > 0 ? "Seat map: suggested seats in green" : "Seat map" }]
  } catch (err) {
    console.error("[seat-map] image failed", err instanceof Error ? err.message : String(err))
    return []
  }
}
