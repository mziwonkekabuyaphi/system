import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { ScannerDemo } from "../../ScannerDemo"

export const metadata: Metadata = {
  title: "ZozoQueue booking scanner — check booked customers in by phone",
  description: "Scan the QR code on a booking ticket with a phone to check the customer in. No special scanner needed.",
}

// Keep in step with app/checkin/[slug] and app/admin/booking/CheckInScannerCard.tsx.
const POINTS = [
  ["Runs on a phone", "Open your shop’s check-in link in the browser and pair the phone with a one-time code. You can remove a phone at any time."],
  ["No ticket, no problem", "Type the booking reference, ticket number or the customer’s phone number instead."],
  ["Once is once", "A second scan says they’re already checked in, even from another phone."],
  ["See the day", "Counts of who has checked in, who is still expected and who was refused, plus today’s arrivals by staff member."],
  ["Two styles", "Classic opens the camera when you tap. Express keeps it open for a busy door."],
  ["Your rules and words", "Choose when check-in opens, how late is too late, and what the screen says."],
]

export default function BookingScannerPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Scan the ticket. They’re checked in.</h1>
          <p className={hero.lead}>
            Your team scans a booked customer’s QR code with a phone and sees straight away whether they can be checked in.
          </p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Try a scan.</h2>
          </div>
          <IndustryProvider locked>
            <ScannerDemo />
          </IndustryProvider>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>What you get</h2>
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

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Where the QR code comes from</h2>
          </div>
          <p className={styles.sectionIntro}>
            On the Business plan, customers who book on WhatsApp can get a ticket with a QR code, in your colours.
            Without it, check them in by typing their reference or phone number.
          </p>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
