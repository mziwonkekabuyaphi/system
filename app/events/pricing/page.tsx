// app/events/pricing/page.tsx: ZozoEvents licence editions.
// Prices are read from event_licence_editions (lib/services/event-pricing.ts), refreshed hourly.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { getPublicEditions } from "@/lib/services/event-pricing"
import { Faq, type FaqItem } from "../Faq"
import { GET_EVENTS_MAILTO } from "../EventsNav"
import { PlanCards } from "../PlanCards"
import styles from "../events.module.css"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description: "ZozoEvents is event management software licensed yearly. Unlimited tickets, no fee per ticket. Priced in rands.",
}

export default async function EventsPricing() {
  const editions = await getPublicEditions()

  const faqs: readonly FaqItem[] = [
    ["Is there a fee per ticket?", "No. A licence covers unlimited tickets and events for its year, including free and complimentary tickets."],
    ["What sets the editions apart?", "The size of your operation: how many gate devices and staff you have, and whether you need a box office, tables, reserved seating or multi-day events."],
    ["Do you take a percentage of my sales?", "No. Card payments go into your own account."],
    ["Are there any other costs?", "WhatsApp message fees are charged by Meta and are yours to pay. Your card provider charges its own fees. Other Ndithini products you run are billed separately."],
    ["When am I billed?", "Once a year, in South African rand. A licence starts on the 1st of a month and runs for 12 months. We raise the renewal invoice 30 days before it ends."],
    ["What happens if my licence runs out?", "Everything keeps working for 30 days. After that you can’t create new events until you renew. Events already on sale keep selling, and your gate keeps scanning."],
    ["Can I upgrade?", "Yes. Ask us and we’ll move you to a bigger edition."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>One licence. <em>Unlimited tickets.</em></h1>
          <p className={styles.lead}>ZozoEvents is software you license for the year. No fee per ticket, no fee per table, and a good night never costs you more.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <PlanCards editions={editions} />
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Pricing questions</span>
              <h2>The <em>fine print,</em> in plain words.</h2>
              <p>Anything not covered here? Email <a href="mailto:hello@ndithini.com" style={{ color: "var(--accent)", fontWeight: 700 }}>hello@ndithini.com</a> and a person will answer.</p>
            </div>
            <Faq items={faqs} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Get started</span>
        <h2>Run your next event <em>on your own software.</em></h2>
        <p>Request a licence and set up your events, tiers and gates.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_EVENTS_MAILTO}>Request a licence <ArrowUpRight size={17} /></a>
          <Link className={styles.btnGhost} href="/events/guide">Read the guide</Link>
        </div>
      </section>
    </>
  )
}
