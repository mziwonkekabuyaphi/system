import type { Metadata } from "next"
import Link from "next/link"
import "../../auth/theme.css"
import styles from "../demo.module.css"
import hero from "../liveHero.module.css"
import own from "../industries.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"
import { INDUSTRIES } from "../industries"
import { INDUSTRY_PAGES, industryHref } from "../industryPages"

export const metadata: Metadata = {
  title: "ZozoQueue by industry — use cases and working demos",
  description: "See how barbershops, clinics, workshops, restaurants and more use ZozoQueue for bookings and walk-in queues.",
}

export default function IndustriesPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="industries" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>What kind of business do you run?</h1>
          <p className={hero.lead}>Choose yours to see its use cases and try the screens with its own wording and colours.</p>
          <ul className={own.grid}>
            {INDUSTRY_PAGES.map((p) => {
              const brand = INDUSTRIES.find((i) => i.id === p.id)?.brand
              return (
                <li key={p.slug}>
                  <Link href={industryHref(p.slug)} style={{ borderTopColor: brand?.main ?? "var(--qless-navy)" }}>
                    <strong>{p.name}</strong>
                    <span>{p.summary}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Customers reach you on their phone or at your door. You run both from one place.</h2>
          </div>
          <ul className={own.cases}>
            <li>
              <h3>WhatsApp</h3>
              <p>Customers message the number they already have saved, at any hour, to book, reschedule or cancel.</p>
            </li>
            <li>
              <h3>Self-serve kiosk</h3>
              <p>A tablet by your door where walk-ins book a time or join the queue themselves, with a printed ticket.</p>
            </li>
            <li>
              <h3>One diary</h3>
              <p>Both book against the same diary and join the same queue, so customers can’t clash.</p>
            </li>
          </ul>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
