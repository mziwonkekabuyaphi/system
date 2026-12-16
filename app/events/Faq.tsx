// app/events/Faq.tsx: one FAQ list used by the overview and pricing pages (same markup as the Shisha FAQ, Events styles).
import styles from "./events.module.css"

export type FaqItem = readonly [question: string, answer: string]

export function Faq({ items }: { items: readonly FaqItem[] }) {
  return (
    <div className={styles.faqList}>
      {items.map(([q, a]) => (
        <details key={q} className={styles.faq}>
          <summary>{q}<span aria-hidden="true">+</span></summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  )
}
