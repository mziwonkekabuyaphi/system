// app/api/site/status/route.ts
//
// The two live pills on a shop's landing page: "Open now · closes 21:00" (every template) and
// "3 people waiting · about 15 min" (Booking & Queue only). The page itself is cached, so components/site/LiveStatus.tsx asks
// this route after it loads (and again every minute while the tab is visible).
//
// What this route will and will not say:
//   - Only for a shop whose site is PUBLISHED, with the Website module and at least one of the published
//     template's modules on. Anything else (unknown shop, unpublished, module off) gets
//     { open: null, queue: null }, the same answer for every case, so the route can't be used to find out
//     which shops exist or what they run.
//   - "Open now" only when the owner switched it on in Settings > Website (show.openNow), "waiting" only
//     on the Booking & Queue template when they switched on show.queueStatus AND the Queue module is on.
//     Open now always reads Settings > Business hours; a shop with none saved shows nothing. The switches come from the
//     PUBLISHED content, never from the request.
//   - Counts and times only. No names, phone numbers or ticket numbers ever leave this route.
//   - Hours are judged in the SHOP's timezone, not the visitor's.
//   - Abuse: each address is limited per minute (kept in memory only, never stored), and the answer is
//     cacheable for 30 seconds so a busy page costs the database one read, not one per visitor.
//   - If the database can't be read the route answers 503, which LiveStatus treats as "keep what's shown".

import { NextResponse, type NextRequest } from "next/server"

import { safeTimezone } from "@/app/admin/tz"
import { SHISHA_LIVE_STATUSES } from "@/app/admin/shisha/shisha-types"
import { getPublicQueueSnapshot, type PublicQueueSnapshot } from "@/lib/services/queue"
import { busyLevel, countFreeDevices, type SiteBusy } from "@/lib/site/busy"
import { openStatus, type HourRow, type OpenStatus } from "@/lib/site/open-now"
import { TEMPLATES, isTemplate, sanitizeContent } from "@/lib/site/types"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"

export const dynamic = "force-dynamic"

/** What LiveStatus reads. A null part means "don't draw that pill". */
export interface SiteStatusResponse {
  open: OpenStatus | null
  queue: PublicQueueSnapshot | null
  /** Shisha only: "quiet / getting busy / busy", from how many hookahs are free. A level, never a count. */
  busy: SiteBusy | null
}

const NOTHING: SiteStatusResponse = { open: null, queue: null, busy: null }
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/i
const LIMIT = 90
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

const json = (body: SiteStatusResponse, status = 200, cache = "public, s-maxage=30, stale-while-revalidate=60") =>
  NextResponse.json(body, { status, headers: { "cache-control": cache } })

export async function GET(request: NextRequest) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"
  if (!allowed(ip)) return json(NOTHING, 429, "no-store")

  const slug = request.nextUrl.searchParams.get("slug")?.trim() ?? ""
  if (!SLUG.test(slug)) return json(NOTHING)

  try {
    const db = getSupabaseServerClient()
    if (!db) return json(NOTHING, 503, "no-store")

    const { data: tenant, error: tenantError } = await db.from("tenants").select("id, name").eq("slug", slug).eq("status", "active").maybeSingle()
    if (tenantError) return json(NOTHING, 503, "no-store")
    if (!tenant) return json(NOTHING)
    const tenantId = tenant.id as string

    if (!(await isModuleEnabled(tenantId, "web"))) return json(NOTHING)

    const { data: site, error: siteError } = await db
      .from("tenant_sites")
      .select("published, is_published, template, published_template")
      .eq("tenant_id", tenantId)
      .maybeSingle()
    if (siteError) return json(NOTHING, 503, "no-store")
    if (!site?.is_published || !site.published) return json(NOTHING)

    const template = isTemplate(site.published_template) ? site.published_template : isTemplate(site.template) ? site.template : "shisha"

    // Same rule as the page itself: the template stays online only while one of its modules is on.
    const modules = TEMPLATES.find((t) => t.id === template)?.modules ?? []
    const enabled = await Promise.all(modules.map((m) => isModuleEnabled(tenantId, m)))
    if (!enabled.some(Boolean)) return json(NOTHING)
    const queueOn = template === "booking" && (await isModuleEnabled(tenantId, "queue"))

    const content = sanitizeContent(site.published, tenant.name as string, template)
    const wantOpen = content.show.openNow
    const wantQueue = (content.show.queueStatus || content.show.serviceEstimates) && queueOn
    const wantBusy = template === "shisha" && content.show.busyStatus
    if (!wantOpen && !wantQueue && !wantBusy) return json(NOTHING)

    let open: OpenStatus | null = null
    if (wantOpen) {
      const [hours, settings] = await Promise.all([
        db.from("business_hours").select("day_of_week, is_closed, open_time, close_time").eq("tenant_id", tenantId),
        db.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle(),
      ])
      if (hours.error || settings.error) return json(NOTHING, 503, "no-store")
      const status = openStatus((hours.data ?? []) as HourRow[], safeTimezone((settings.data?.timezone as string | null) ?? null))
      // "unknown" (no hours saved) draws nothing rather than guessing.
      open = status.state === "unknown" ? null : status
    }

    const queue = wantQueue ? await getPublicQueueSnapshot(tenantId) : null

    // How busy the lounge is: the counter's own rule (a hookah is free when it isn't in maintenance and has no live session).
    // A failed read, or a shop with no hookahs set up, draws nothing rather than guessing.
    let busy: SiteBusy | null = null
    if (wantBusy) {
      const [devices, live] = await Promise.all([
        db.from("shisha_devices").select("id, status, archived_at").eq("tenant_id", tenantId),
        db.from("shisha_sessions").select("device_id").eq("tenant_id", tenantId).in("status", SHISHA_LIVE_STATUSES),
      ])
      if (!devices.error && !live.error) {
        const liveIds = new Set(((live.data ?? []) as { device_id: string | null }[]).map((r) => r.device_id).filter((id): id is string => Boolean(id)))
        const { free, total } = countFreeDevices(
          ((devices.data ?? []) as { id: string; status: string | null; archived_at: string | null }[]).map((d) => ({ id: d.id, status: d.status, archived: d.archived_at !== null })),
          liveIds,
        )
        const level = busyLevel(free, total)
        busy = level ? { level } : null
      }
    }
    return json({ open, queue, busy })
  } catch {
    return json(NOTHING, 503, "no-store")
  }
}
