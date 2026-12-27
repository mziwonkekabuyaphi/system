// app/api/site/ics/route.ts
//
// "Add to calendar" for an event on a shop's Events landing page: GET /api/site/ics?slug=<shop>&event=<event id> returns a standard
// .ics file that Apple Calendar, Google Calendar and Outlook all open.
//
// What this route will and will not do:
//   - Only for a shop whose site is PUBLISHED on the Events template, with the Website and Events modules on, AND only when the owner
//     switched "Add to calendar" on (read from the PUBLISHED content, never from the request).
//   - Only for an ACTIVE event of that shop. The event's own name, description, place and times come from the database; nothing from the
//     request is ever written into the file except the ids used to look it up, and those must match a strict pattern first.
//   - Every kind of "no" (bad ids, unknown shop, unpublished, switch off, unknown event) is the same plain 404, so the route can't be
//     used to find out which shops or events exist. Rate-limited per visitor address.
import { NextRequest, NextResponse } from "next/server"

import { loadEventDays } from "@/lib/services/event-days"
import { buildIcs, icsFileName } from "@/lib/site/ics"
import { sanitizeContent } from "@/lib/site/types"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"

export const dynamic = "force-dynamic"

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/i
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/
const LIMIT = 30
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

const notFound = () => new NextResponse("Not found", { status: 404, headers: { "cache-control": "public, s-maxage=60", "content-type": "text/plain; charset=utf-8" } })

export async function GET(request: NextRequest) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"
  if (!allowed(ip)) return new NextResponse("Too many requests", { status: 429, headers: { "cache-control": "no-store" } })

  const slug = request.nextUrl.searchParams.get("slug")?.trim() ?? ""
  const eventId = request.nextUrl.searchParams.get("event")?.trim() ?? ""
  if (!SLUG.test(slug) || !EVENT_ID.test(eventId)) return notFound()

  try {
    const db = getSupabaseServerClient()
    if (!db) return new NextResponse("Unavailable", { status: 503, headers: { "cache-control": "no-store" } })

    const { data: tenant, error: tenantError } = await db.from("tenants").select("id, name").eq("slug", slug).eq("status", "active").maybeSingle()
    if (tenantError) return new NextResponse("Unavailable", { status: 503, headers: { "cache-control": "no-store" } })
    if (!tenant) return notFound()
    const tenantId = tenant.id as string

    const [webOn, eventsOn] = await Promise.all([isModuleEnabled(tenantId, "web"), isModuleEnabled(tenantId, "events")])
    if (!webOn || !eventsOn) return notFound()

    const { data: site, error: siteError } = await db
      .from("tenant_sites")
      .select("published, is_published, template, published_template")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (siteError) return new NextResponse("Unavailable", { status: 503, headers: { "cache-control": "no-store" } })
    if (!site?.is_published || !site.published) return notFound()
    if ((site.published_template ?? site.template) !== "events") return notFound()
    if (!sanitizeContent(site.published, tenant.name as string, "events").show.calendar) return notFound()

    const { data: ev, error: eventError } = await db
      .from("events")
      .select("id, name, description, location, start_time, end_time")
      .eq("tenant_id", tenantId)
      .eq("id", eventId)
      .eq("status", "active")
      .maybeSingle()
    if (eventError) return new NextResponse("Unavailable", { status: 503, headers: { "cache-control": "no-store" } })
    if (!ev) return notFound()

    const start = new Date(String(ev.start_time))
    if (Number.isNaN(start.getTime())) return notFound()
    const end = ev.end_time ? new Date(String(ev.end_time)) : null
    const days = (await loadEventDays(db, tenantId, [String(ev.id)])).get(String(ev.id))
    const body = buildIcs({
      days: days?.map((d) => ({ start: new Date(d.startsAt), end: new Date(d.endsAt), label: d.label })),
      id: String(ev.id),
      name: String(ev.name),
      description: (ev.description as string | null) ?? null,
      location: (ev.location as string | null) ?? null,
      start,
      end: end && !Number.isNaN(end.getTime()) ? end : null,
    })
    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": `attachment; filename="${icsFileName(String(ev.name))}"`,
        "cache-control": "public, s-maxage=300, stale-while-revalidate=600",
        "x-content-type-options": "nosniff",
      },
    })
  } catch {
    return new NextResponse("Unavailable", { status: 503, headers: { "cache-control": "no-store" } })
  }
}
