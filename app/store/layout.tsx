// app/store/layout.tsx
//
// Wraps every page of the WhatsApp Online Store marketing site (/store, /store/how-it-works, /store/guide, /store/pricing):
// fonts, the top bar and the footer. Public: nothing under /store needs a login. Only /admin is gated by the session
// middleware, so no routing change is needed (same as /shisha, /lounge and /events). The staff screens live at /admin/orders
// (the module is called Order Management inside the admin).

import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Plus_Jakarta_Sans } from "next/font/google"

import { StoreNav } from "./StoreNav"
import { StoreFooter } from "./StoreFooter"
import styles from "./store.module.css"

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap", variable: "--font-jakarta" })

export const metadata: Metadata = {
  title: { default: "WhatsApp Online Store: let customers order, pay and collect on WhatsApp", template: "%s · WhatsApp Online Store" },
  description:
    "Take orders on WhatsApp for takeaways, bottle stores, bakeries and shops. Customers browse, pay and choose collection, delivery or dine-in, and your team runs every order from one live board.",
  openGraph: {
    title: "WhatsApp Online Store by Ndithini",
    description: "Online ordering on WhatsApp: menu, payment, delivery drivers, stock and a live order board in one place.",
    type: "website",
  },
}

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.page} ${jakarta.variable}`}>
      <StoreNav />
      <main id="main">{children}</main>
      <StoreFooter />
    </div>
  )
}
