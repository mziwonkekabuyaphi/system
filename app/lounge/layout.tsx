// app/lounge/layout.tsx
//
// Wraps every page of the ZozoLounge marketing site (/lounge, /lounge/how-it-works, /lounge/guide, /lounge/pricing):
// fonts, the top bar and the footer. Public: nothing under /lounge needs a login. Only /admin is gated by the session
// middleware, so no routing change is needed (same as /shisha). The staff screens live at /admin/lounge.

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Newsreader } from "next/font/google"

import { LoungeNav } from "./LoungeNav"
import { LoungeFooter } from "./LoungeFooter"
import styles from "./lounge.module.css"

const newsreader = Newsreader({ subsets: ["latin"], display: "swap", style: ["normal", "italic"], variable: "--font-newsreader" })

export const metadata: Metadata = {
  title: { default: "ZozoLounge: run your members’ venue at the door and on the floor", template: "%s · ZozoLounge" },
  description:
    "Member IDs on WhatsApp, an ID check at the door, timed pod sessions, a cleaning gate and a closing checklist. Run an adults-only members’ venue from one screen, from R0 a month.",
  openGraph: {
    title: "ZozoLounge by Ndithini",
    description: "Members’ venue management: Member IDs, a door check, timed pod sessions, cleaning and closing, in one place.",
    type: "website",
  },
}

export default function LoungeLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${newsreader.variable}`}>
      <LoungeNav />
      <main id="main">{children}</main>
      <LoungeFooter />
    </div>
  )
}
