import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { DashboardDemo } from "../../DashboardDemo"

export const metadata: Metadata = {
  title: "ZozoQueue appointment management — bookings, reminders and your diary",
  description: "Take bookings on WhatsApp and at the kiosk, send reminders and manage every appointment in one place.",
}

// Keep in step with app/admin/booking/.
const DAILY = [
  ["One diary", "Bookings from WhatsApp, the kiosk and your team land in the same place, by day or week."],
  ["Add it yourself", "Book someone in from the dashboard, and repeat it every week or two."],
  ["Approve if you want to", "Hold new requests until you accept or decline them."],
  ["Reminders", "Send a WhatsApp reminder with buttons to confirm or say they can’t make it."],
]

const RULES = [
  ["When people can book", "Set the minimum notice, how far ahead, and whether same-day is allowed."],
  ["Changes and cancellations", "Decide whether customers can move or cancel a booking, and by when."],
  ["Choosing a person", "Let customers ask for a specific team member on WhatsApp."],
  ["Into the queue", "Confirmed bookings can join the walk-in line shortly before they start."],
  ["Payment", "On the Business plan, ask customers to pay when they book."],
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

export default function AppointmentManagementPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Fill your diary without the back and forth.</h1>
          <p className={hero.lead}>Customers choose from your open times, and two bookings can’t take the same slot with the same person.</p>
        </div>
      </section>

      <section className={styles.dashSection}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>See bookings arrive.</h2>
          </div>
          <DashboardDemo initialView="bookings" only />
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Running the day</h2>
          </div>
          <Cases items={DAILY} />
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Your booking rules</h2>
          </div>
          <Cases items={RULES} />
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
