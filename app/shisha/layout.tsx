// app/shisha/layout.tsx
//
// Wraps every page of the Shisha marketing site (/shisha, /shisha/how-it-works, /shisha/guide,
// /shisha/pricing): fonts, the top bar and the footer. Public: nothing under /shisha needs a login.
// (The staff screens live at /admin and the TV at /display/{slug}/shisha — different routes.)

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { IBM_Plex_Sans } from "next/font/google"

import { ShishaNav } from "./ShishaNav"
import { ShishaFooter } from "./ShishaFooter"
import { HideOnDemo } from "./HideOnDemo"
import styles from "./shisha.module.css"

const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-shisha" })

export const metadata: Metadata = {
  title: { default: "ZozoShisha — session software for shisha venues", template: "%s · ZozoShisha" },
  description:
    "A counter POS, mobile POS for the floor and optional WhatsApp requests, with live session timers, refill alerts and a TV for walk-ins. Sold as an annual licence per venue.",
  openGraph: { title: "ZozoShisha by Ndithini", description: "Shisha venue management: counter POS, floor POS, optional WhatsApp, live timers and a venue TV.", type: "website" },
}

export default function ShishaLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${plex.variable}`}>
      <HideOnDemo><ShishaNav /></HideOnDemo>
      <main id="main">{children}</main>
      <HideOnDemo><ShishaFooter /></HideOnDemo>
    </div>
  )
}
