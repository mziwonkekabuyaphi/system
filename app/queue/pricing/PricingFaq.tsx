// app/queue/pricing/PricingFaq.tsx
//
// "Pricing questions": a dark green intro card beside numbered question cards.
// Plain <details>, so it works without JavaScript; the shared name keeps one answer open at a time.

import { ArrowUpRight, Plus } from "lucide-react"
import styles from "./pricingFaq.module.css"

export function PricingFaq({ faqs }: { faqs: [string, string][] }) {
  return (
    <div className={styles.layout}>
      <aside className={styles.intro}>
        <h2 className={styles.title}>Pricing questions.</h2>
        <p>Straight answers about plans, visits, WhatsApp fees and paying us.</p>
        <div className={styles.help}>
          <p>Still not sure which plan fits?</p>
          <a className={styles.contact} href="mailto:hello@ndithini.com">
            Ask us <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </aside>
      <div className={styles.list}>
        {faqs.map(([question, answer], i) => (
          <details key={question} className={styles.item} name="pricing-faq" open={i === 0}>
            <summary>
              <span className={styles.number} aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className={styles.question}>{question}</span>
              <span className={styles.toggle} aria-hidden="true">
                <Plus size={18} strokeWidth={2.5} />
              </span>
            </summary>
            <p className={styles.answer}>{answer}</p>
          </details>
        ))}
      </div>
    </div>
  )
}
