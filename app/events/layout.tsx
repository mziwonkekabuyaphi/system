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
  title: { default: "ZozoEvents: event management software", template: "%s · ZozoEvents" },
  description:
    "Event management software for venues and promoters. Sell on WhatsApp, scan at the gate from any phone, and run your box office and tables. Licensed yearly.",
  openGraph: {
    title: "ZozoEvents by Ndithini",
    description: "Event management software: WhatsApp sales, box office, gate scanning and VIP tables in one place.",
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
