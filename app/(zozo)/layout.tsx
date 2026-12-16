// app/(zozo)/layout.tsx
//
// Wraps the ZozoApp PLATFORM site: the home page ("/") and /pricing. This is the front door where every module is
// sold; each module has its own website under its own route (/queue, /shisha, /lounge, more to come).
// "(zozo)" is a route group: it adds this layout to these pages without adding anything to the address.
// Public: nothing here needs a login. (Staff screens live at /admin, platform owner screens at /platform.)

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Bricolage_Grotesque } from "next/font/google"

import { ZozoNav } from "./ZozoNav"
import { ZozoFooter } from "./ZozoFooter"
import styles from "./zozo.module.css"

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", variable: "--font-bricolage" })

export const metadata: Metadata = {
  title: { default: "ZozoApp: one platform for bookings, queues, lounges, events and more", template: "%s · ZozoApp" },
  description:
    "ZozoApp is a platform of modules for service and hospitality businesses: bookings and queues, shisha lounges, members’ lounges, events, ordering, tables, a customer wallet, staff and payroll. Switch on only what you need.",
  openGraph: {
    title: "ZozoApp by Ndithini",
    description: "One platform, many modules: bookings and queues, shisha, lounges, events and more.",
    type: "website",
  },
}

export default function ZozoLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${bricolage.variable}`}>
      <ZozoNav />
      <main id="main">{children}</main>
      <ZozoFooter />
    </div>
  )
}
