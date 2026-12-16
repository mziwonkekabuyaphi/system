// app/events/layout.tsx
//
// Wraps every page of the ZozoEvents marketing site (/events, /events/how-it-works, /events/guide, /events/pricing):
// fonts, the top bar and the footer. Public: nothing under /events needs a login. Only /admin is gated by the session
// middleware, so no routing change is needed (same as /shisha and /lounge). The staff screens live at /admin/events,
// and the gate scanner at /scan/<shop>.

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Bricolage_Grotesque } from "next/font/google"

import { EventsNav } from "./EventsNav"
import { EventsFooter } from "./EventsFooter"
import styles from "./events.module.css"

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", variable: "--font-bricolage" })

export const metadata: Metadata = {
  title: { default: "ZozoEvents: sell tickets on WhatsApp, scan them at the gate", template: "%s · ZozoEvents" },
  description:
    "Ticketing for clubs, promoters and venues. Sell on WhatsApp and at the box office, scan at the gate from any phone, and book tables with a bar tab. No monthly fee on Standard.",
  openGraph: {
    title: "ZozoEvents by Ndithini",
    description: "Ticketing and gate control: WhatsApp sales, box office, gate scanning and VIP tables in one place.",
    type: "website",
  },
}

export default function EventsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${bricolage.variable}`}>
      <EventsNav />
      <main id="main">{children}</main>
      <EventsFooter />
    </div>
  )
}
