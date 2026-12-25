// The staff home, e.g. /staff/your-shop. An unpaired phone sees only the pairing form;
// a paired staff member sees only the screens their manager ticked. ?pair=1 pairs again.
import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"
import { normalizeHost, isPlatformHostname } from "@/lib/domains/custom-domain-routing"
import { isSitesHostname } from "@/lib/domains/sites-domain"
import { findStaffAccess } from "@/lib/staff-access"
import { STAFF_SCREENS } from "@/lib/staff-screen-list"
import { findStaffShop } from "./data"
import { PairForm } from "./PairForm"
import "./staff.css"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Staff", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

/** On a shop's own domain the address already names the shop: /scan, not /scan/{slug}. */
async function screenHref(path: string, slug: string) {
  const host = normalizeHost((await headers()).get("host") ?? "")
  const ownDomain = !!host && (isSitesHostname(host) || !isPlatformHostname(host))
  return ownDomain ? `/${path}` : `/${path}/${slug}`
}

export default async function StaffHomePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ pair?: string }> }) {
  const shop = await findStaffShop((await params).slug)
  if (!shop) notFound()

  const pairing = (await searchParams).pair === "1"
  const staff = shop.open && !pairing ? await findStaffAccess(shop.db, shop.tenantId) : null
  const screens = await Promise.all(
    STAFF_SCREENS.filter((s) => staff?.screens.includes(s.key)).map(async (s) => ({ ...s, href: await screenHref(s.path, shop.slug) })),
  )

  return (
    <div className="st" style={shop.brandVars as CSSProperties}>
      <header className="st-head">
        {shop.logoUrl && <img src={shop.logoUrl} alt="" />}
        <h1>{shop.name}</h1>
      </header>
      <main className="st-body">
        {!shop.open ? (
          <div className="st-card"><p>Staff screens aren't available for this shop.</p></div>
        ) : !staff ? (
          <PairForm slug={shop.slug} />
        ) : (
          <>
            <h2>Hi {staff.name}</h2>
            {screens.map((s) => (
              // A plain link: each screen loads its own styles fresh.
              <a key={s.key} className="st-link" href={s.href}>
                <strong>{s.label}</strong>
                <span>{s.about}</span>
              </a>
            ))}
            {screens.length === 0 && (
              <div className="st-card"><p>No screens yet. Ask your manager to tick them for you, then reload this page.</p></div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
