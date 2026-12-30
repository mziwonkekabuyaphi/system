import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { loadSeatAvailability } from "@/lib/services/event-extras"
import { heldSeatIds, readSeatLink } from "@/lib/services/seat-link"
import { DEFAULT_STYLE, loadSeatStyle } from "@/lib/services/seat-style"
import Picker from "./Picker"

export const dynamic = "force-dynamic"
export const metadata = { title: "Pick your seats", robots: { index: false } }

export default async function SeatsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const link = readSeatLink(token)
  const supabase = getSupabaseServerClient()
  const rows = link && supabase ? await loadSeatAvailability(supabase, link.tenantId, link.tierId) : []
  if (!link || !supabase || rows.length === 0) return <main style={{ padding: 24, fontFamily: "system-ui" }}>This link has expired. Go back to WhatsApp and start again.</main>
  const mine = await heldSeatIds(supabase, link.tenantId, link.holdKey)
  const look = (await loadSeatStyle(supabase, link.tenantId, link.tierId)) ?? DEFAULT_STYLE
  return <Picker look={look} token={token} quantity={link.quantity} mine={mine} seats={rows.map((s) => ({ ...s, available: s.available || mine.includes(s.id) }))} />
}
