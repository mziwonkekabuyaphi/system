// Server-only: find the shop for the staff home from its slug.
import { cache } from "react"
import { headers } from "next/headers"
import { isPlatformHostname, normalizeHost } from "@/lib/domains/custom-domain-routing"
import { isSitesHostname } from "@/lib/domains/sites-domain"
import { isProductEnabled } from "@/lib/services/plans"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { buildBrandVars } from "../../scan/[slug]/branding"

export const findStaffShop = cache(async (slug: string) => {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return null
  const db = getSupabaseServerClient()
  if (!db) return null
  const { data: row, error } = await db.from("tenants").select("id,name,status").eq("slug", slug).maybeSingle()
  if (error) throw new Error(error.message)
  if (!row) return null
  const tenantId = String(row.id)
  const [branding, enabled] = await Promise.all([
    db.from("tenant_branding").select("display_name,logo_url,primary_color,secondary_color").eq("tenant_id", tenantId).maybeSingle(),
    isProductEnabled(db, tenantId, "staff"),
  ])
  const b = branding.data as any
  const logo: string | null = b?.logo_url ?? null
  return {
    db,
    tenantId,
    slug,
    name: String(b?.display_name || row.name),
    logoUrl: logo && /^https:\/\//i.test(logo) ? logo : null,
    brandVars: buildBrandVars(b?.primary_color, b?.secondary_color),
    open: row.status === "active" && enabled,
  }
})

/** On a shop's own domain the address already names the shop: /scan, not /scan/{slug}. */
export async function staffLinks(slug: string) {
  const host = normalizeHost((await headers()).get("host") ?? "")
  const own = !!host && (isSitesHostname(host) || !isPlatformHostname(host))
  const home = own ? "/staff" : `/staff/${slug}`
  return {
    home,
    /** The scanners keep their own addresses; every other screen lives under /staff. */
    screen: (path: string) => (path !== "scan" && path !== "checkin" ? `${home}/${path}` : own ? `/${path}` : `/${path}/${slug}`),
  }
}
