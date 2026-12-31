// app/sitemap.ts
//
// sitemap.xml that depends on the hostname. A shop's own domain or free subdomain lists its landing page
// (when a site is published). Our own hostnames list just the platform's front page.

import { headers } from "next/headers"
import type { MetadataRoute } from "next"

import { platformOrigin } from "@/lib/domains/custom-domain-routing"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { slugForRequestHost } from "@/lib/site/host-slug"
import { INDUSTRY_PAGES, industryHref } from "./queue/industryPages"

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
      ...["/queue", "/queue/how-it-works", "/queue/industries", "/queue/products/display-screen", "/queue/products/whatsapp-sms", "/queue/products/kiosk", "/queue/products/analytics", "/queue/products/queue-management", "/queue/products/appointment-management", "/queue/products/booking-scanner", "/queue/products/payments", "/queue/products/staff-management", "/queue/docs", "/queue/pricing"].map((path) => ({ url: `${origin}${path}` })),
      ...INDUSTRY_PAGES.map((p) => ({ url: `${origin}${industryHref(p.slug)}` })),
      ...["/shisha", "/shisha/how-it-works", "/shisha/guide", "/shisha/pricing", "/shisha/products/counter", "/shisha/products/floor-pos", "/shisha/products/tv-display", "/shisha/products/payments", "/shisha/products/analytics"].map((path) => ({ url: `${origin}${path}` })),
      ...["/lounge", "/lounge/how-it-works", "/lounge/guide", "/lounge/pricing"].map((path) => ({ url: `${origin}${path}` })),
      ...["/events", "/events/how-it-works", "/events/guide", "/events/pricing"].map((path) => ({ url: `${origin}${path}` })),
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
