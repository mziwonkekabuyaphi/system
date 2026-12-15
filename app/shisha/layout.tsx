// app/shisha/layout.tsx
//
// Wraps every page of the Shisha marketing site (/shisha, /shisha/how-it-works, /shisha/guide,
// /shisha/pricing): fonts, the top bar and the footer. Public: nothing under /shisha needs a login.
// (The staff screens live at /admin and the TV at /display/{slug}/shisha — different routes.)

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Fraunces } from "next/font/google"

import { ShishaNav } from "./ShishaNav"
import { ShishaFooter } from "./ShishaFooter"
import styles from "./shisha.module.css"

const fraunces = Fraunces({ subsets: ["latin"], display: "swap", variable: "--font-fraunces" })

export const metadata: Metadata = {
  title: { default: "ZozoShisha — run your shisha lounge on live timers", template: "%s · ZozoShisha" },
  description:
    "A counter POS, mobile POS for the floor and optional WhatsApp requests, with live session timers, refill alerts and a TV for walk-ins. Pay per session and per refill, or choose a monthly plan with staff included.",
  openGraph: { title: "ZozoShisha by Ndithini", description: "Shisha lounge management: counter POS, floor POS, optional WhatsApp, live timers and a lounge TV.", type: "website" },
}

export default function ShishaLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${fraunces.variable}`}>
      <ShishaNav />
      <main id="main">{children}</main>
      <ShishaFooter />
    </div>
  )
}
