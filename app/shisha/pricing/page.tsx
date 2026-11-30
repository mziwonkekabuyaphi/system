// app/shisha/pricing/page.tsx — pay-per-use pricing for Shisha, with a bill estimator.
// Rates are read from the billing tables (lib/services/shisha-pricing.ts) and refreshed hourly.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { formatRate, getShishaPublicRates } from "@/lib/services/shisha-pricing"
import { Faq, type FaqItem } from "../Faq"
import styles from "../shisha.module.css"
import { PriceCalculator } from "./PriceCalculator"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description: "ZozoShisha is pay-as-you-go: a small fee per session and per refill, billed monthly in rands. No monthly plan fee.",
}

export default async function ShishaPricing() {
  const rates = await getShishaPublicRates()
  const f = (n: number) => formatRate(n, rates.currency)

  const faqs: readonly FaqItem[] = [
    ["Is there a monthly plan fee?", "No. Shisha isn’t part of any plan. You pay a fee when a session starts and another each time a hookah is refilled. A month with no sessions has no usage fees."],
    ["What do I charge my own customers?", "Whatever you like. You set the price of every flavour and the price of a refill (or make refills free). The fees on this page are what you pay Ndithini, not what your customers pay."],
    ["When am I billed?", `Usage is counted in calendar months on South African time and invoiced monthly. Owners and managers can see this month’s sessions, refills and running total inside the Shisha page at any time, so there are no surprises.`],
    ["What about staff?", `A lounge that only runs Shisha pays ${f(rates.staffFee)} per active staff member each month. If you also run ZozoQueue Booking or Queue, staff are already included in that plan and aren’t billed a second time. Staff you switch off aren’t counted.`],
    ["Can my rates be different?", "The rates shown are our standard ones. If your lounge has an arrangement with us, your own rates apply automatically and show in your Billing page."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>Pay for what you <em>serve.</em></h1>
          <p className={styles.lead}>No plans to compare and nothing to outgrow. A small fee for each session and each refill, billed monthly in South African rand.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.priceGrid}>
            <div className={`${styles.priceCard} ${styles.hot}`}><small>Every session</small><div className={styles.price}>{f(rates.sessionFee)}<span> / session</span></div><p>Counted when a session starts, whether it’s requested on WhatsApp or started at the counter.</p></div>
            <div className={styles.priceCard}><small>Every refill</small><div className={styles.price}>{f(rates.refillFee)}<span> / refill</span></div><p>Counted each time a hookah is refilled with fresh coal.</p></div>
          </div>
          <p className={styles.fine} style={{ textAlign: "center" }}>
            Shisha-only lounges also pay {f(rates.staffFee)} per active staff member each month. Included in your plan if you also run Booking or Queue.
          </p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Estimate your month</span>
            <h2>What would <em>your lounge</em> pay?</h2>
            <p>Move the sliders to match a typical month. It’s only arithmetic on the rates above.</p>
          </div>
          <PriceCalculator rates={rates} />
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Pricing questions</span>
              <h2>The <em>fine print,</em> in plain words.</h2>
              <p>Anything not covered here? Email <a href="mailto:hello@ndithini.com" style={{ color: "var(--ember)", fontWeight: 700 }}>hello@ndithini.com</a> and a person will answer.</p>
            </div>
            <Faq items={faqs} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Start with one hookah</span>
        <h2>See your floor <em>on one screen.</em></h2>
        <p>Ask us to switch Shisha on and add your first hookah, flavour and station today.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha">Ask us to switch it on <ArrowUpRight size={17} /></a>
          <Link className={styles.btnGhost} href="/shisha/guide">Read the guide</Link>
        </div>
      </section>
    </>
  )
}
