import type { Metadata } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { SalonSidebar } from "../../SalonSidebar"
import { AnalyticsDashboard } from "../../dashboard/analytics/AnalyticsDashboard"
import frame from "./frame.module.css"

export const metadata: Metadata = {
  title: "ZozoQueue analytics — visits, waits and busiest days",
  description: "See waiting times, busiest hours, returning customers and demand by service for your shop.",
}

// Same two fonts as the real admin (app/admin/layout.tsx).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" })

// Keep in step with app/admin/analytics/AnalyticsDashboard.tsx.
const REPORTS = [
  ["Bookings", "Cancellation rate, lead time, appointments by staff member, busiest hours and days."],
  ["Queue", "Average wait, average service time, walk-ins against bookings, and when people join."],
  ["Customers", "First-time and returning customers, and how your customer list grows."],
  ["Services", "Which services are in demand."],
  ["Staff", "Appointments and hours by team member."],
  ["Messaging", "Conversations, messages in and out, and chats that need a person."],
]

export default function AnalyticsPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Know when you’re busy and how long people wait.</h1>
          <p className={hero.lead}>
            ZozoQueue counts your bookings and queue as you work. Look at the last 7, 30 or 90 days, or choose your own dates, and
            compare with the period before.
          </p>
        </div>
      </section>

      <section className={styles.dashSection}>
        <div className={styles.wrapWide} style={{ maxWidth: 1160 }}>
          <div className={styles.sectionHead}>
            <h2>Try the reports.</h2>
          </div>
          <p className={styles.dashIntro}>The same Analytics screen you get, with made-up figures. Change the dates or open another tab.</p>
          <div className={`${frame.window} ${inter.variable} ${spaceGrotesk.variable}`}>
            <SalonSidebar active="Analytics" shop={{ name: "Mzido’s Barbershop", initial: "M", services: [] }} />
            <div data-admin-theme="cream" className={`text-ink [font-family:var(--font-inter)] ${frame.main}`}>
              <AnalyticsDashboard />
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>What you can look at</h2>
          </div>
          <p className={styles.sectionIntro}>You see the reports for the products you have switched on. Staff need permission to open them.</p>
          <ul className={own.cases}>
            {REPORTS.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
