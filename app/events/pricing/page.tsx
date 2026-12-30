// app/events/pricing/page.tsx: ZozoEvents plans, with a bill estimator.
// Prices are read from the billing tables (lib/services/event-pricing.ts), the same ones the invoices use, refreshed hourly.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { getEventPublicPricing, randsFromCents } from "@/lib/services/event-pricing"
import { Faq, type FaqItem } from "../Faq"
import { GET_EVENTS_MAILTO } from "../EventsNav"
import { PlanCards } from "../PlanCards"
import styles from "../events.module.css"
import { PriceCalculator } from "./PriceCalculator"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description: "ZozoEvents pricing: pay a fixed fee per ticket with no monthly fee, or move to a monthly plan with tickets included. Billed in rands.",
}

export default async function EventsPricing() {
  const pricing = await getEventPublicPricing()
  const f = (c: number) => randsFromCents(c, pricing.currency)
  const standard = pricing.plans[0]

  const faqs: readonly FaqItem[] = [
    ["What counts as a ticket?", "Every ticket that is issued or used, including free tiers and complimentary tickets, because they are issued and scanned like any other. Cancelled and refunded tickets are not charged."],
    ["Is a multi-day pass charged once?", "Yes. A full pass or a day pass is one ticket, however many days it covers."],
    ["What is the box office fee?", `A fee of ${f(pricing.boxOfficeCents)} for each ticket sold at the counter, on top of the ticket fee. On a plan that includes the Box office add-on, there is no extra fee.`],
    ["What is the table fee?", `${f(pricing.tableCents)} for each table booked, unless your plan includes Tables and Tabs. It covers the booking, not what your customers spend on their bar tab.`],
    ["Do you take a percentage of my sales?", "No. You pay a fixed fee per ticket or a monthly plan. Card payments go into your own account."],
    ["Are staff billed separately?", "Yes, per person, unless your plan includes some. If you also run another Ndithini product, your staff are still billed once, not once per product."],
    ["When am I billed?", "Monthly, in South African rand, for the month before. Owners and managers can see the current month’s estimate on the Billing page at any time. If you switch Events off but sold tickets that month, those sales are still billed."],
    ["Can I change plans?", "Yes. Ask us and we’ll move you. The plan you’re on when the invoice is made applies to the whole month, so move before the 1st if you want the new terms to cover last month."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>Pay per ticket, <em>or go flat.</em></h1>
          <p className={styles.lead}>{standard && standard.monthlyFeeCents === 0 ? `Standard has no monthly fee: ${f(standard.perTicketCents)} for each ticket you sell. ` : ""}Busy venues can move to a monthly plan with tickets included and a lower price for the rest. Billed monthly in South African rand.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <PlanCards pricing={pricing} />
          <p className={styles.fine} style={{ textAlign: "center" }}>Every plan includes WhatsApp sales, the gate scanner, refunds and analytics. Plans differ in how tickets, the box office and tables are charged.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Estimate your month</span>
            <h2>What would <em>your venue</em> pay?</h2>
            <p>Pick a plan and move the sliders to match a typical month. It uses the same arithmetic as your invoice.</p>
          </div>
          <PriceCalculator pricing={pricing} />
        </div>
      </section>

      <section className={styles.section}>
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
        <span className={styles.kicker}>Start small</span>
        <h2>Sell your first <em>ticket tonight.</em></h2>
        <p>Ask us to switch ZozoEvents on and set up your first event, tiers and gate today.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_EVENTS_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <Link className={styles.btnGhost} href="/events/guide">Read the guide</Link>
        </div>
      </section>
    </>
  )
}
