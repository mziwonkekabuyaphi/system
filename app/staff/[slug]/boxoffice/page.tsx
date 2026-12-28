// The box office on a staff phone: /staff/your-shop/boxoffice. Anyone not allowed goes to the staff home.
import type { Metadata, Viewport } from "next"
import { notFound, redirect } from "next/navigation"
import type { CSSProperties } from "react"
import { IDLE_SECONDS } from "@/lib/staff-unlock"
import { findStaffShop, staffLinks } from "../data"
import { loadTill } from "./actions"
import { BoxOfficeScreen } from "./BoxOfficeScreen"
import "../staff.css"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Box office", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function StaffBoxOfficePage({ params }: { params: Promise<{ slug: string }> }) {
  const shop = await findStaffShop((await params).slug)
  if (!shop) notFound()
  const links = await staffLinks(shop.slug)
  // Opening the page doesn't restart the idle time: only using it does.
  const first = await loadTill(shop.slug, false)
  if (!first.ok && first.signedOut) redirect(links.home)

  return (
    <div className="st" style={shop.brandVars as CSSProperties}>
      <header className="st-head">
        <a href={links.home} aria-label="Back to my screens">‹</a>
        <h1>Box office</h1>
      </header>
      <main className="st-body">
        <BoxOfficeScreen slug={shop.slug} home={links.home} initial={first.ok ? first.till : null} idleSeconds={IDLE_SECONDS} />
      </main>
    </div>
  )
}
