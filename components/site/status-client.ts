// components/site/status-client.ts
//
// One shared, short-lived fetch of /api/site/status for everything on a landing page that shows live data (the hero's
// "Open now" / queue pills, and the wait estimate under each service). Without this, every service row would ask the server
// separately. Browser-only: imported by client components.

import type { SiteStatusResponse } from "@/app/api/site/status/route"

const TTL_MS = 20_000
let cache: { slug: string; at: number; data: SiteStatusResponse } | null = null
let inflight: { slug: string; promise: Promise<SiteStatusResponse | null> } | null = null

export function fetchSiteStatus(slug: string): Promise<SiteStatusResponse | null> {
  if (cache && cache.slug === slug && Date.now() - cache.at < TTL_MS) return Promise.resolve(cache.data)
  if (inflight && inflight.slug === slug) return inflight.promise
  const promise = fetch(`/api/site/status?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return null
      const data = (await res.json()) as SiteStatusResponse
      cache = { slug, at: Date.now(), data }
      return data
    })
    .catch(() => null) // offline or blocked: callers keep whatever they show
    .finally(() => {
      inflight = null
    })
  inflight = { slug, promise }
  return promise
}
