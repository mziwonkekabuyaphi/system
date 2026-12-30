import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { BookingPayDemo } from "../../BookingPayDemo"

export const metadata: Metadata = {
  title: "ZozoQueue booking payments — get paid when customers book",
  description: "Ask customers to pay by card when they book on WhatsApp or at the kiosk.",
}

// Keep in step with lib/services/booking.ts, lib/payments and app/admin/booking/BookingRulesDrawer.tsx.
const POINTS = [
  ["Full price up front", "The customer pays the total for the services they picked. Services priced at 0 are booked without payment."],
  ["WhatsApp and kiosk", "WhatsApp customers get a payment link. The kiosk shows a QR code to scan."],
  ["Held for 15 minutes", "The booking is confirmed once they pay. If they don’t, the time is released."],
  ["Paid too late?", "If money arrives after the time was released, a refund is attempted automatically. You’re told if you need to do it yourself."],
  ["Your own provider", "Connect Yoco, Ozow, PayFast, Paystack or Peach Payments. The money goes to your account."],
  ["Refunds stay with you", "If you decline or cancel a paid booking, refund it from your payment provider."],
  ["Your own bookings", "Bookings your team adds in the dashboard are never charged."],
]

export default function PaymentsPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Get paid when they book.</h1>
          <p className={hero.lead}>Ask for card payment on WhatsApp and at the kiosk, so a booked time is a paid time.</p>
          <p className={hero.lead}>On the Business plan. You can leave it off and keep bookings free.</p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>See how a paid booking goes.</h2>
          </div>
          <BookingPayDemo />
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>How it works</h2>
          </div>
          <ul className={own.cases}>
            {POINTS.map(([title, text]) => (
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
