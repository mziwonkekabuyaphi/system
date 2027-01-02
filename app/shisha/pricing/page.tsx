// app/shisha/pricing/page.tsx — pricing for Shisha: pay as you go, or a monthly plan, with a bill estimator.
// Rates and plans are read from the billing tables (lib/services/shisha-pricing.ts) and refreshed hourly, so this page
// can never disagree with what a venue is actually billed.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { formatRate, getShishaPublicPlans, getShishaPublicRates } from "@/lib/services/shisha-pricing"
import { Faq, type FaqItem } from "../Faq"
import styles from "../shisha.module.css"
import { PriceCalculator } from "./PriceCalculator"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "ZozoShisha pricing: pay as you go with a small fee per session and per refill, or a monthly plan with staff, sessions and refills included. Billed monthly in rands.",
}

export default async function ShishaPricing() {
  const [rates, plans] = await Promise.all([getShishaPublicRates(), getShishaPublicPlans()])
  const f = (n: number) => formatRate(n, rates.currency)
  const cents = (c: number, currency = rates.currency) => formatRate(c / 100, currency)
  const paid = plans.filter((p) => !p.isPayAsYouGo)
  const hasPlans = paid.length > 0

  const faqs: readonly FaqItem[] = [
    [
      "Is there a monthly fee?",
      hasPlans
        ? "Only if you choose a plan. Pay as you go has no monthly fee: you pay a fee when a session starts and another each time a hookah is refilled, and a month with no sessions has no usage fees. A plan has a monthly fee with a set number of staff, sessions and refills included, and you only pay extra above those."
        : "No. You pay a fee when a session starts and another each time a hookah is refilled. A month with no sessions has no usage fees.",
    ],
    ["What do I charge my own customers?", "Whatever you like. You set the price of every flavour and the price of a refill (or make refills free). The fees on this page are what you pay Ndithini, not what your customers pay."],
    ["When am I billed?", `Usage is counted in calendar months on South African time and invoiced monthly. Owners and managers can see this month’s sessions, refills and running total inside the Shisha page at any time, so there are no surprises.`],
    [
      "What about staff?",
      hasPlans
        ? `On a plan, a number of staff are included and each extra active staff member costs a small monthly fee. On pay as you go, a venue that only runs Shisha pays ${f(rates.staffFee)} per active staff member each month. If you also run ZozoQueue Booking or Queue, staff are already included there and aren’t billed a second time. Staff you switch off aren’t counted.`
        : `A venue that only runs Shisha pays ${f(rates.staffFee)} per active staff member each month. If you also run ZozoQueue Booking or Queue, staff are already included in that plan and aren’t billed a second time. Staff you switch off aren’t counted.`,
    ],
    ["Is Lounge billed separately?", "No. ZozoShisha Lounge is included with the Plus plan and higher. Pay as you go does not include it."],
    ...(hasPlans
      ? ([
          ["Which should I pick?", "Use the estimator below. It works out your bill on every plan from your own numbers and shows the cheapest. As a rule, pay as you go suits a new or quiet venue, and a plan suits a venue with steady volume and a few staff."],
          ["Can I change plan later?", "Yes, just ask us and we’ll switch you. A plan is charged by the whole calendar month, so there is never a part-month or two plans at once."],
        ] as FaqItem[])
      : []),
    ["Can my rates be different?", "The rates shown are our standard ones. If your venue has an arrangement with us, your own rates apply automatically and show in your Billing page."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>{hasPlans ? <>Pay for what you <em>serve,</em> or pick a plan.</> : <>Pay for what you <em>serve.</em></>}</h1>
          <p className={styles.lead}>
            {hasPlans
              ? "Start with pay as you go and no monthly fee, or choose a monthly plan with staff, sessions and refills included. Everything is billed monthly in South African rand."
              : "No plans to compare and nothing to outgrow. A small fee for each session and each refill, billed monthly in South African rand."}
          </p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.planGrid}>
            <div className={`${styles.priceCard} ${styles.hot}`}>
              <small>Pay as you go</small>
              <div className={styles.price}>{f(rates.sessionFee)}<span> / session</span></div>
              <ul className={styles.planList}>
                <li>No monthly fee</li>
                <li>{f(rates.refillFee)} per refill</li>
                <li>{plans.find((p) => p.isPayAsYouGo)?.includedStaff ?? 0} staff included, then {f(rates.staffFee)} each per month (Shisha-only venues)</li>
                <li>A month with no sessions costs nothing in usage</li>
              </ul>
            </div>

            {paid.map((p) => (
              <div key={p.key} className={styles.priceCard}>
                <small>{p.name}</small>
                <div className={styles.price}>{cents(p.priceCents, p.currency)}<span> / {p.billingPeriod}</span></div>
                {p.billingPeriod === "month" && p.description && <p>{p.description}</p>}
                <ul className={styles.planList}>
                  {p.billingPeriod === "year" && <li>{p.hookahLimit ? `Up to ${p.hookahLimit} hookahs` : "Unlimited hookahs"}</li>}
                  {["plus", "venue", "unlimited"].includes(p.key) && <li>Members’ Lounge included: door check-in, pods and TV screens</li>}
                  <li>{p.unlimitedStaff ? "Unlimited staff" : `${p.includedStaff} staff included, then ${cents(p.extraStaffPriceCents, p.currency)} each per month`}</li>
                  <li>{p.billingPeriod === "year" ? "Unlimited" : p.includedUses.toLocaleString("en-ZA")} sessions and refills{p.billingPeriod === "year" ? "" : " included"}</li>
                  {p.billingPeriod === "month" && <li>Then {cents(p.sessionOverageCents, p.currency)} per session and {cents(p.refillOverageCents, p.currency)} per refill</li>}
                </ul>
              </div>
            ))}
          </div>
          <p className={styles.fine} style={{ textAlign: "center" }}>
            {hasPlans
              ? "On pay as you go, staff are billed per head only if you don’t also run Booking or Queue. On a plan, staff are included up to the number shown."
              : `Shisha-only venues also pay ${f(rates.staffFee)} per active staff member each month. Included in your plan if you also run Booking or Queue.`}
          </p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Estimate your month</span>
            <h2>What would <em>your venue</em> pay?</h2>
            <p>Move the sliders to match a typical month. It’s only arithmetic on the rates above{hasPlans ? ", and it shows the cheapest option for you" : ""}.</p>
          </div>
          <PriceCalculator rates={rates} plans={plans} />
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
