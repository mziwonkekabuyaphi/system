// Public booking check-in, e.g. /checkin/your-shop. ?pair=1 opens the pairing screen.
import type { Metadata, Viewport } from "next"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"
import { findStaffAccess } from "@/lib/staff-access"
import { findShop, phoneName } from "./data"
import { CheckInApp } from "./CheckInApp"
import { PairScreen } from "./PairScreen"
import "./checkin.css"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Booking check-in", robots: { index: false, follow: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function CheckInPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ pair?: string }> }) {
  const found = await findShop((await params).slug)
  if (!found) notFound()
  const pairing = (await searchParams).pair === "1"
  const staff = found.open && !pairing ? await findStaffAccess(found.db, found.tenantId) : null
  return (
    <div className="ci" style={found.shop.brandVars as CSSProperties}>
      {!found.open ? (
        <p className="ci-message">Check-in isn't available for this shop.</p>
      ) : staff && !staff.screens.includes("checkin") ? (
        <p className="ci-message">Hi {staff.name}, booking check-in isn't ticked for you. Ask a manager.</p>
      ) : pairing || !(await phoneName(found)) ? (
        <PairScreen slug={found.shop.slug} name={found.shop.name} />
      ) : (
        <CheckInApp shop={found.shop} />
      )}
    </div>
  )
}
