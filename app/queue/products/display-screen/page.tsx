import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { DisplayDemo } from "../../DisplayDemo"

export const metadata: Metadata = {
  title: "ZozoQueue display screen — your queue on the waiting-room TV",
  description: "Show the live queue, today’s bookings and your menu on any TV with a browser.",
}

const POINTS = [
  ["No app to install", "Open one link in the TV’s browser and leave it. No login, and nobody has to operate it."],
  ["You choose what it shows", "Pick rotating slides or a live board, switch screens on and off, and reword the headings."],
  ["Private by default", "Customer phone numbers are always masked."],
]

export default function DisplayScreenPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Everyone in the waiting area can see where they stand.</h1>
          <p className={hero.lead}>
            The ZozoQueue display screen puts your live queue, today’s bookings and your menu on a TV, and keeps itself up to date.
          </p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Try the screen and its settings.</h2>
          </div>
          <IndustryProvider locked>
            <DisplayDemo />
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

      <QueueFooter />
    </div>
  )
}
