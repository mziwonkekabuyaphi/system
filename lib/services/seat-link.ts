// Signed, short-lived link to the tap-to-pick seat page, plus the seat holds it makes.
import { createHmac, timingSafeEqual } from "crypto"
import type { SupabaseClient } from "@supabase/supabase-js"

export interface SeatLink { tenantId: string; tierId: string; quantity: number; holdKey: string; expires: number }

const secret = () => process.env.SEAT_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ""
const sign = (body: string) => createHmac("sha256", secret()).update(`seat-link:${body}`).digest("base64url")

/** null when the app address or a signing secret isn't configured: the chat flow then carries on without a link. */
export function seatLinkUrl(link: Omit<SeatLink, "expires">): string | null {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "")
  if (!base || !secret()) return null
  const body = Buffer.from(JSON.stringify({ ...link, expires: Date.now() + 30 * 60_000 })).toString("base64url")
  return `${base.includes("://") ? base : `https://${base}`}/seats/${body}.${sign(body)}`
}

export function readSeatLink(token: string): SeatLink | null {
  const [body, mac] = token.split(".")
  if (!body || !mac || !secret()) return null
  const a = Buffer.from(mac)
  const b = Buffer.from(sign(body))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  const link = JSON.parse(Buffer.from(body, "base64url").toString()) as SeatLink
  return link.expires > Date.now() ? link : null
}

export async function heldSeatIds(supabase: SupabaseClient, tenantId: string, holdKey: string): Promise<string[]> {
  const { data } = await supabase.from("event_seat_holds").select("seat_id").eq("tenant_id", tenantId).eq("hold_key", holdKey).gt("expires_at", new Date().toISOString())
  return ((data ?? []) as { seat_id: string }[]).map((r) => r.seat_id)
}

export async function releaseSeats(supabase: SupabaseClient, tenantId: string, holdKey: string): Promise<void> {
  await supabase.from("event_seat_holds").delete().eq("tenant_id", tenantId).eq("hold_key", holdKey)
}
