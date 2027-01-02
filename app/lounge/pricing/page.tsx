// app/lounge/pricing/page.tsx: ZozoShisha Lounge plans, with a bill estimator.
// Plans are read from lounge_billing_plans (lib/services/lounge-pricing.ts), the same table the invoices use, and refreshed hourly.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { getLoungePublicPlans, randsFromCents } from "@/lib/services/lounge-pricing"
import { Faq, type FaqItem } from "../Faq"
import { GET_LOUNGE_MAILTO } from "../LoungeNav"
import { PlanCards } from "../PlanCards"
import styles from "../lounge.module.css"
import { PriceCalculator } from "./PriceCalculator"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description: "ZozoShisha Lounge plans start at R0 a month. A flat monthly fee with staff and active members included, billed in rands.",
}

export default async function LoungePricing() {
  const plans = await getLoungePublicPlans()
  const starter = plans[0]
  const f = (c: number) => randsFromCents(c, starter?.currency ?? "ZAR")

  const faqs: readonly FaqItem[] = [
    ["What counts as an active member?", "A member whose status is active and who hasn’t passed their end date. We count them on the last day of each month, so someone who joins and leaves in the middle of the month doesn’t change your bill."],
    ["What happens if I go over my members or staff?", `You stay on your plan and pay a small rate for each extra one${starter ? `, for example ${f(plans[plans.length - 1]?.memberOverageCents ?? 0)} per extra member on ${plans[plans.length - 1]?.name ?? "the top plan"}` : ""}. Nothing is cut off.`],
    ["Are staff billed separately?", "No. Staff are included in your plan up to the number shown, and extra staff are billed on the same invoice. If you also run ZozoShisha, your staff are still billed once, not once per product."],
    ["What do I charge my own members?", "Whatever you like. You set the price and period of each membership plan and the price of each hire item. The fees on this page are what you pay Ndithini, not what your members pay."],
    ["When am I billed?", "Monthly, in South African rand. Owners and managers can see the current month’s estimate inside the Billing page at any time, so there are no surprises."],
    ["Can my plan be different?", "The plans shown are our standard ones. If your venue has an arrangement with us, it applies automatically and shows on your Billing page."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>Start free. <em>Grow into a plan.</em></h1>
          <p className={styles.lead}>One flat monthly fee, with staff and active members included. Go over and you pay a small rate for each extra one. Billed monthly in South African rand.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <PlanCards plans={plans} />
          <p className={styles.fine} style={{ textAlign: "center" }}>Every plan includes the door, the floor, membership plans, the cleaning gate and the closing checklist. Plans differ only in size.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Estimate your month</span>
            <h2>What would <em>your venue</em> pay?</h2>
            <p>Pick a plan and move the sliders to match a typical month. It’s the same arithmetic your invoice uses.</p>
          </div>
          <PriceCalculator plans={plans} />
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
        <h2>Open your first <em>pod tonight.</em></h2>
        <p>Ask us to switch ZozoShisha Lounge on and set up your first plan, pod and house rules today.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_LOUNGE_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <Link className={styles.btnGhost} href="/lounge/guide">Read the guide</Link>
        </div>
      </section>
    </>
  )
}
