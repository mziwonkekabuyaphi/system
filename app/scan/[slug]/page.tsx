// app/scan/[slug]/page.tsx
//
// Mobile gate scanner for one tenant, e.g.  /scan/mziwonke-spa-salon
// Open it on a phone at the entrance (or "Add to Home Screen"). It wears the tenant's branding
// (logo, colours, name) from tenant_branding and checks people into that tenant's active events.
//
// NO LOGIN: the tenant comes from the URL. Unless the shop switches on "only paired devices"
// (lib/scanner/device.ts), anyone with the link can scan for that tenant.

import type { CSSProperties } from "react"
import type { Metadata, Viewport } from "next"
import { notFound } from "next/navigation"
import { cookies } from "next/headers"
import { scannerCookieName, scannerDeviceAllowed } from "@/lib/scanner/device"
import { PairScreen } from "./PairScreen"
import { loadOpenEvents, resolveScanTenant } from "./data"
import { ScanHeader } from "./ScanHeader"
import { ExpressScanner } from "./ExpressScanner"
import { ScannerApp } from "./ScannerApp"
import { findStaffAccess } from "@/lib/staff-access"
import { themeColor } from "./branding"
import "./scanner.css"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const found = await resolveScanTenant(slug)
  const tenant = found.status === "ok" ? found.tenant : found.status === "unavailable" ? found.tenant : null
  return {
    title: `${tenant?.name ?? "Gate"} · Gate scanner`,
    robots: { index: false, follow: false },
    // Lets "Add to Home Screen" open it full screen on phones.
    appleWebApp: { capable: true, title: `${tenant?.name ?? "Gate"} Scanner`, statusBarStyle: "black-translucent" },
  }
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const { slug } = await params
  const found = await resolveScanTenant(slug)
  const tenant = found.status === "ok" ? found.tenant : found.status === "unavailable" ? found.tenant : null
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: themeColor(tenant?.brandVars["--brand"]),
  }
}

/** Same fonts and icons as the original scanner. */
function Assets() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap"
      />
      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" />
    </>
  )
}

export default async function ScanPage({ params, searchParams }: Props & { searchParams: Promise<{ pair?: string }> }) {
  const { slug } = await params
  const found = await resolveScanTenant(slug)
  if (found.status === "not_found") notFound()

  if (found.status === "unavailable") {
    const tenant = found.tenant
    return (
      <>
        <Assets />
        <div className="ndi-scan" style={(tenant?.brandVars ?? {}) as CSSProperties}>
          <ScanHeader name={tenant?.name ?? "Gate scanner"} logoUrl={tenant?.logoUrl ?? null} sync={null} />
          <div className="unavailable">
            <div className="unavailable-card">
              <i className="fa-solid fa-lock" aria-hidden="true" />
              <h2>Scanner unavailable</h2>
              <p>{found.message}</p>
            </div>
          </div>
        </div>
      </>
    )
  }

  // "Only paired devices" (Settings > Event settings): check before loading anything about the shop's events.
  const token = (await cookies()).get(scannerCookieName(found.tenantId))?.value
  // ?pair=1 opens the pairing screen on purpose, so phones can be paired BEFORE the switch is turned on.
  const pairing = (await searchParams).pair === "1"
  const staff = pairing ? null : await findStaffAccess(found.db, found.tenantId)
  if (staff && !staff.screens.includes("gate")) {
    return (
      <>
        <Assets />
        <div className="ndi-scan" style={found.tenant.brandVars as CSSProperties}>
          <ScanHeader name={found.tenant.name} logoUrl={found.tenant.logoUrl} sync={null} />
          <div className="unavailable">
            <div className="unavailable-card">
              <i className="fa-solid fa-lock" aria-hidden="true" />
              <h2>Not on your list</h2>
              <p>Hi {staff.name}, the gate scanner isn&apos;t ticked for you. Ask a manager.</p>
            </div>
          </div>
        </div>
      </>
    )
  }
  if (pairing || (!staff && !(await scannerDeviceAllowed(found.db, found.tenantId, token)))) {
    return (
      <>
        <Assets />
        <PairScreen slug={slug} tenant={found.tenant} />
      </>
    )
  }

  const events = await loadOpenEvents(found.db, found.tenantId)
  // The tenant chooses in Settings > Event settings > Scanner. No choice saved = the classic scanner.
  if (found.tenant.scanner.style === "express") {
    return (
      <>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" />
        <ExpressScanner tenant={found.tenant} initialEvents={events} />
      </>
    )
  }
  return (
    <>
      <Assets />
      <ScannerApp tenant={found.tenant} initialEvents={events} />
    </>
  )
}
