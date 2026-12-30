// Pricing page. Plans, prices and features are read from the database.
import "../../auth/theme.css"
import styles from "../demo.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"
import { PlanCards } from "../PlanCards"
import pricingStyles from "./pricing.module.css"
import { getPublicPricing, freePlanFaq } from "@/lib/services/pricing"

export const metadata = {
  title: "ZozoQueue pricing — one price for your team size",
  description: "Flat monthly ZozoQueue plans in South African Rand, chosen by team size. No per-visit fee on paid plans.",
}
export const revalidate = 300

export default async function PricingPage() {
  const pricing = await getPublicPricing()
  const plans = pricing?.plans ?? []
  const faqs: [string, string][] = [
    ["Is there a free plan?", freePlanFaq(plans)],
    ["Do I pay per visit?", "No. Paid plans have one monthly price with no visit limit. Choose the plan by the size of your team."],
    ["Who pays for WhatsApp messages?", "You pay Meta directly for the number you connect, usually a few cents per message. It is not part of your ZozoQueue price or invoice."],
    ["What if my team grows?", "Move up to the next plan from the Billing page in your admin."],
    ["How do I pay?", "You receive a monthly invoice. We agree the payment method with you when you upgrade."],
  ]
  return (
    <div className={`${styles.page} ${pricingStyles.pricingPage}`}>
      <QueueNav current="pricing" />
      <section className={pricingStyles.pricingIntro}>
        <div className={styles.wrapWide}>
          <div className={pricingStyles.introCopy}>
            <h1>One price for your team. Busy days cost nothing extra.</h1>
            <p>Pick the plan that matches how many people work with you.</p>
            <p className={pricingStyles.feeNote}>WhatsApp message fees are paid to Meta, not to us.</p>
          </div>
          {pricing ? (
            <div className={pricingStyles.pricingPlans}>
              <PlanCards plans={plans} showCtas />
            </div>
          ) : (
            <p>
              Our pricing is being updated. <a href="mailto:hello@ndithini.com">Get in touch</a> and we’ll send it to you.
            </p>
          )}
        </div>
      </section>
      <section id="pricing-faq">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <h2>Pricing questions.</h2>
          </div>
          <div className={styles.faqList}>
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <QueueFooter />
    </div>
  )
}
