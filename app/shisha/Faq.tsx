// app/shisha/Faq.tsx — one FAQ list used by the overview and pricing pages.
import styles from "./shisha.module.css"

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
