import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { DashboardDemo } from "../../DashboardDemo"

export const metadata: Metadata = {
  title: "ZozoQueue queue management — one live list for walk-ins and bookings",
  description: "Call the next customer, add walk-ins and set the rules for your line.",
}

// Keep in step with app/admin/queue/QueueManager.tsx and QueueRulesDrawer.tsx.
const DAILY = [
  ["Call next", "One button calls the person who has waited longest, or call anyone on the list."],
  ["Add a walk-in", "Put someone in line yourself when they come to the counter."],
  ["Find anyone", "Search the list, or filter by service and by how they joined."],
  ["Finish or remove", "Mark a visit done, or take someone out of the line."],
]

const RULES = [
  ["How people join", "Allow walk-ins to join on WhatsApp, at the kiosk, or both."],
  ["Heads-up before their turn", "Choose how many people ahead a customer is told they’re nearly up."],
  ["Call automatically", "When a staff member is free, the next person can be called for you."],
  ["Limits and estimates", "Set a maximum queue size, and show or hide the estimated wait."],
]

function Cases({ items }: { items: string[][] }) {
  return (
    <ul className={own.cases}>
      {items.map(([title, text]) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  )
}

export default function QueueManagementPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Always know who’s next.</h1>
          <p className={hero.lead}>Walk-ins and arriving bookings sit in one live list that your team runs from the dashboard.</p>
        </div>
      </section>

      <section className={styles.dashSection}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Watch the line move.</h2>
          </div>
          <DashboardDemo initialView="queue" only />
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>At the counter</h2>
          </div>
          <Cases items={DAILY} />
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Your rules</h2>
          </div>
          <Cases items={RULES} />
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
