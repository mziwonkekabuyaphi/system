// app/api/site/seats/route.ts
//
// The seat map on a shop's Events landing page: which seats of one section are free right now.
// Public on purpose (the page is public), so it shows only row/seat labels and free or taken: never ids,
// names or ticket numbers. Only for an active event that has reserved seating and a section with a seat map.
// Abuse: each address is limited per minute (kept in memory only, never stored).

import { NextResponse, type NextRequest } from "next/server"

import { isOnSaleNow } from "@/lib/services/event-windows"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"

export const dynamic = "force-dynamic"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/i
const LIMIT = 60
const WINDOW_MS = 60_000
const hits = new Map<string, { count: number; resetAt: number }>()

function allowed(key: string): boolean {
  const now = Date.now()
  if (hits.size > 5_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k)
  const h = hits.get(key)
  if (!h || h.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return true
  }
  h.count += 1
  return h.count <= LIMIT
}

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "cache-control": status === 200 ? "public, max-age=0, s-maxage=5, stale-while-revalidate=10" : "no-store" } })

export async function GET(request: NextRequest) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"
  if (!allowed(ip)) return json({ error: "Too many requests" }, 429)

  const slug = request.nextUrl.searchParams.get("slug") ?? ""
  const tier = request.nextUrl.searchParams.get("tier") ?? ""
  if (!SLUG_RE.test(slug) || !UUID_RE.test(tier)) return json({ error: "Not found" }, 404)

  const db = getSupabaseServerClient()
  if (!db) return json({ error: "Unavailable" }, 503)

  const { data: tenant } = await db.from("tenants").select("id").eq("slug", slug).eq("status", "active").maybeSingle()
  if (!tenant) return json({ error: "Not found" }, 404)
  const tenantId = tenant.id as string
  if (!(await isModuleEnabled(tenantId, "events"))) return json({ error: "Not found" }, 404)

  const { data: type } = await db
    .from("event_ticket_types")
    .select("id, event_id, seated, is_active, sales_starts_at, sales_ends_at")
    .eq("tenant_id", tenantId)
    .eq("id", tier)
    .maybeSingle()
  if (!type || type.seated !== true || type.is_active !== true || !isOnSaleNow(type)) return json({ error: "Not found" }, 404)

  const { data: event } = await db.from("events").select("id, status, reserved_seating").eq("tenant_id", tenantId).eq("id", type.event_id).maybeSingle()
  if (!event || event.status !== "active" || event.reserved_seating !== true) return json({ error: "Not found" }, 404)

  const { data, error } = await db.rpc("event_seat_availability_whatsapp", { p_tenant_id: tenantId, p_ticket_type_id: tier })
  if (error || !data) {
    console.error("[site-seats] availability failed", error?.message)
    return json({ error: "Unavailable" }, 503)
  }

  const rows: Array<{ label: string; seats: Array<{ n: string; free: boolean }> }> = []
  for (const s of data as Array<{ row_no: number; row_label: string; seat_label: string; available: boolean }>) {
    let row = rows[rows.length - 1]
    if (!row || row.label !== s.row_label) {
      row = { label: s.row_label, seats: [] }
      rows.push(row)
    }
    row.seats.push({ n: s.seat_label, free: s.available === true })
  }
  return json({ rows })
}
