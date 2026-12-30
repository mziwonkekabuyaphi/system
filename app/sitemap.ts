// app/sitemap.ts
//
// sitemap.xml that depends on the hostname. A shop's own domain or free subdomain lists its landing page
// (when a site is published). Our own hostnames list just the platform's front page.

import { headers } from "next/headers"
import type { MetadataRoute } from "next"

import { platformOrigin } from "@/lib/domains/custom-domain-routing"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { slugForRequestHost } from "@/lib/site/host-slug"

export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? ""
  const slug = await slugForRequestHost(host)

  if (!slug) {
    const origin = platformOrigin()
    if (!origin) return []
    // The platform's front page and pricing, plus each module's own public marketing pages.
    return [
      { url: `${origin}/` },
      { url: `${origin}/pricing` },
      { url: `${origin}/terms` },
      { url: `${origin}/privacy` },
      ...["/queue", "/queue/how-it-works", "/queue/live", "/queue/docs", "/queue/pricing"].map((path) => ({ url: `${origin}${path}` })),
      ...["/shisha", "/shisha/how-it-works", "/shisha/guide", "/shisha/pricing"].map((path) => ({ url: `${origin}${path}` })),
      ...["/lounge", "/lounge/how-it-works", "/lounge/guide", "/lounge/pricing"].map((path) => ({ url: `${origin}${path}` })),
      ...["/events", "/events/how-it-works", "/events/guide", "/events/pricing"].map((path) => ({ url: `${origin}${path}` })),
      { url: `${origin}/zozostaff` },
      ...["/store", "/store/how-it-works", "/store/guide", "/store/pricing"].map((path) => ({ url: `${origin}${path}` })),
    ]
  }

  const db = getSupabaseServerClient()
  if (!db) return []
  const { data: tenant } = await db.from("tenants").select("id").eq("slug", slug).eq("status", "active").maybeSingle()
  if (!tenant) return []
  const { data: site } = await db.from("tenant_sites").select("is_published, published_at, published").eq("tenant_id", tenant.id).maybeSingle()
  if (!site?.is_published) return []
  // The owner asked search engines to skip the page (Settings > Website > Search and sharing): leave it out of the sitemap too.
  if ((site.published as { seo?: { hideFromSearch?: unknown } } | null)?.seo?.hideFromSearch === true) return []

  return [{ url: `https://${host}/`, lastModified: site.published_at ? new Date(site.published_at as string) : undefined, changeFrequency: "weekly", priority: 1 }]
}
