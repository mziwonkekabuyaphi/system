// app/store/pricing/page.tsx: WhatsApp Online Store plans, with a bill estimator.
// Prices are read from the billing tables (lib/services/store-pricing.ts), the same ones the invoices use, refreshed hourly.

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"

import { getStorePublicPricing, randsFromCents } from "@/lib/services/store-pricing"
import { Faq, type FaqItem } from "../Faq"
import { GET_STORE_MAILTO } from "../StoreNav"
import { PlanCards } from "../PlanCards"
import styles from "../store.module.css"
import { PriceCalculator } from "./PriceCalculator"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "Pricing",
  description: "WhatsApp Online Store pricing: a flat monthly fee with orders included, then a small price for each extra order. Billed in rands.",
}

export default async function StorePricing() {
  const pricing = await getStorePublicPricing()
  const f = (c: number) => randsFromCents(c, pricing.currency)
  const standard = pricing.plans[0]

  const faqs: readonly FaqItem[] = [
    ["What counts as an order?", "An order counts once it is paid, collected or completed, in the month it was first paid, collected or completed. Cancelled, failed and refunded orders are not charged."],
    ["What happens if I go over my included orders?", `You stay on your plan and pay for each extra order${standard ? `, for example ${f(standard.perOrderCents)} each on ${standard.name}` : ""}. Nothing is cut off.`],
    ["What is the Stock take add-on?", `A flat ${f(pricing.stockTakeCents)} a month unless your plan includes it. It lets you count your shelf, save as you go and correct all your stock at once, and it keeps a history of every count.`],
    ["Are staff billed separately?", "Yes, per person, unless your plan includes some. If you also run another Ndithini product, your staff are still billed once, not once per product."],
    ["What do I charge my customers?", "Whatever you like. You set your own prices, delivery fees and minimums. The fees on this page are what you pay Ndithini, and card payments go into your own account."],
    ["When am I billed?", "Monthly, in South African rand, for the month before. Owners and managers can see the current month’s estimate on the Billing page at any time. If you switch the Online Store off but took orders that month, those orders are still billed."],
    ["Can I change plans?", "Yes. Ask us and we’ll move you. The plan you’re on when the invoice is made applies to the whole month, so move before the 1st if you want the new terms to cover last month."],
  ]

  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Pricing</span>
          <h1>One flat fee, <em>orders included.</em></h1>
          <p className={styles.lead}>{standard ? `Standard is ${f(standard.monthlyFeeCents)} a month and includes ${standard.includedOrders.toLocaleString("en-ZA")} orders. ` : ""}Busier shops can move to a plan with more orders included and a lower price for the rest. Billed monthly in South African rand.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <PlanCards pricing={pricing} />
          <p className={styles.fine} style={{ textAlign: "center" }}>Every plan includes the WhatsApp ordering assistant, the live order board, delivery drivers and your website shop. Plans differ in how many orders are included and what they cost beyond that.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Estimate your month</span>
            <h2>What would <em>your shop</em> pay?</h2>
            <p>Pick a plan and move the slider to match a typical month. It uses the same arithmetic as your invoice.</p>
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
        <h2>Take your first order <em>tonight.</em></h2>
        <p>Ask us to switch the Online Store on and set up your menu, delivery areas and board today.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_STORE_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <Link className={styles.btnGhost} href="/store/guide">Read the guide</Link>
        </div>
      </section>
    </>
  )
}
