import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { KioskDemo } from "../../KioskDemo"
import { KioskPrinter } from "../../KioskPrinter"

export const metadata: Metadata = {
  title: "ZozoQueue kiosk — self check-in for walk-ins",
  description: "A self-serve kiosk where walk-ins join the queue or book a time, with your wording and colours.",
}

const POINTS = [
  ["Queue, bookings or both", "Choose what the kiosk offers, and whether customers pick a service."],
  ["Your words and colours", "Change the headings and buttons to suit your business."],
  ["Resets itself", "After a spell of inactivity it returns to the welcome screen, ready for the next person. You set how long."],
  ["Works on their phone too", "The same steps open from a link your WhatsApp assistant sends."],
]

export default function KioskProductPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Let walk-ins check themselves in.</h1>
          <p className={hero.lead}>
            Put a tablet or kiosk by your door. Customers join the queue or book a time, and your team carries on working.
          </p>
          <p className={hero.lead}>Included with the Growth and Business plans.</p>
        </div>
      </section>

      <IndustryProvider locked>
        <section>
          <div className={styles.wrapWide}>
            <div className={styles.sectionHead}>
              <h2>Try the kiosk and its settings.</h2>
            </div>
            <KioskDemo />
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
            <KioskPrinter />
            <p className={styles.sectionIntro}>
              Printing needs a computer at the kiosk running our print helper, connected to an Epson TM-T88V receipt printer.
              Without a printer, the ticket still shows on screen.
            </p>
          </div>
        </section>
      </IndustryProvider>

      <QueueFooter />
    </div>
  )
}
