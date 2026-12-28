// The shisha counter on a staff phone: /staff/your-shop/counter. Anyone not allowed goes to the staff home.
import type { Metadata, Viewport } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { notFound, redirect } from "next/navigation"
import type { CSSProperties } from "react"
import { findStaffShop, staffLinks } from "../data"
import { IDLE_SECONDS } from "@/lib/staff-unlock"
import { loadCounter } from "./actions"
import { CounterScreen } from "./CounterScreen"
import "../staff.css"

// The counter is the admin's, so it needs the admin's fonts and theme colours.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" })

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Shisha counter", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function StaffCounterPage({ params }: { params: Promise<{ slug: string }> }) {
  const shop = await findStaffShop((await params).slug)
  if (!shop) notFound()
  const links = await staffLinks(shop.slug)
  // Opening the page doesn't restart the idle time: only using it does.
  const first = await loadCounter(shop.slug, false)
  if (!first.ok && first.signedOut) redirect(links.home)
  const { data: look } = await shop.db.from("tenant_branding").select("admin_theme").eq("tenant_id", shop.tenantId).maybeSingle()

  return (
    <div
      data-admin-theme={(look as { admin_theme?: string } | null)?.admin_theme === "dark" ? "dark" : "cream"}
      className={`${inter.variable} ${spaceGrotesk.variable} min-h-dvh bg-admin-body text-ink [font-family:var(--font-inter)] antialiased`}
    >
      {/* Only the header uses the staff styles: they would override the counter's own buttons. */}
      <div className="st" style={{ ...shop.brandVars, minHeight: 0, background: "transparent" } as CSSProperties}>
        <header className="st-head">
          <a href={links.home} aria-label="Back to my screens">‹</a>
          <h1>Shisha counter</h1>
        </header>
      </div>
      <CounterScreen
        slug={shop.slug}
        home={links.home}
        initial={first.ok ? first.snap : null}
        timezone={first.ok ? first.timezone : ""}
        idleSeconds={IDLE_SECONDS}
      />
    </div>
  )
}
