// The shisha floor on a staff phone: /staff/your-shop/floor. Anyone not allowed goes to the staff home.
import type { Metadata, Viewport } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { notFound, redirect } from "next/navigation"
import type { CSSProperties } from "react"
import { findStaffShop, staffLinks } from "../data"
import { loadFloor } from "./actions"
import { FloorScreen } from "./FloorScreen"
import "../staff.css"

// The floor screen is the admin's, so it needs the admin's fonts and theme colours.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" })

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Shisha floor", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function StaffFloorPage({ params }: { params: Promise<{ slug: string }> }) {
  const shop = await findStaffShop((await params).slug)
  if (!shop) notFound()
  const links = await staffLinks(shop.slug)
  const first = await loadFloor(shop.slug)
  if (!first.ok && first.signedOut) redirect(links.home)
  const { data: look } = await shop.db.from("tenant_branding").select("admin_theme").eq("tenant_id", shop.tenantId).maybeSingle()

  return (
    <div
      data-admin-theme={(look as { admin_theme?: string } | null)?.admin_theme === "dark" ? "dark" : "cream"}
      className={`${inter.variable} ${spaceGrotesk.variable} min-h-dvh bg-admin-body text-ink [font-family:var(--font-inter)] antialiased`}
    >
      {/* Only the header uses the staff styles: they would override the floor screen's own buttons. */}
      <div className="st" style={{ ...shop.brandVars, minHeight: 0, background: "transparent" } as CSSProperties}>
        <header className="st-head">
          <a href={links.home} aria-label="Back to my screens">‹</a>
          <h1>Shisha floor</h1>
        </header>
      </div>
      {first.ok ? (
        <FloorScreen slug={shop.slug} home={links.home} initial={first.snap} timezone={first.timezone} />
      ) : (
        <p role="alert" className="m-4 rounded-2xl border border-line bg-card p-4 text-sm text-accent">{first.error}</p>
      )}
    </div>
  )
}
