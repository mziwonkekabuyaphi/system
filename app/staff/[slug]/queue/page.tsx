// The live queue on a staff phone: /staff/your-shop/queue. Anyone not allowed goes to the staff home.
import type { Metadata, Viewport } from "next"
import { notFound, redirect } from "next/navigation"
import type { CSSProperties } from "react"
import { findStaffShop, staffLinks } from "../data"
import { loadStaffQueue } from "./actions"
import { QueueScreen } from "./QueueScreen"
import "../staff.css"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Live queue", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function StaffQueuePage({ params }: { params: Promise<{ slug: string }> }) {
  const shop = await findStaffShop((await params).slug)
  if (!shop) notFound()
  const links = await staffLinks(shop.slug)
  const first = await loadStaffQueue(shop.slug)
  if (!first.ok && first.signedOut) redirect(links.home)

  return (
    <div className="st" style={shop.brandVars as CSSProperties}>
      <header className="st-head">
        <a href={links.home} aria-label="Back to my screens">‹</a>
        <h1>Live queue</h1>
      </header>
      <main className="st-body">
        {first.ok ? (
          <QueueScreen slug={shop.slug} home={links.home} initial={first.queue} />
        ) : (
          <div className="st-card"><p role="alert">{first.error} Reload the page to try again.</p></div>
        )}
      </main>
    </div>
  )
}
