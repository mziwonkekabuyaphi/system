// app/store/PlanCards.tsx: the Online Store plans (Standard, Plus, Pro), from the billing tables (never typed here).
// Used by the home page teaser and the pricing page.
import { Check } from "lucide-react"

import { randsFromCents, type StorePublicPricing } from "@/lib/services/store-pricing"
import styles from "./store.module.css"

const nf = (n: number) => n.toLocaleString("en-ZA")

export function PlanCards({ pricing }: { pricing: StorePublicPricing }) {
  const f = (c: number) => randsFromCents(c, pricing.currency)
  const hotKey = pricing.plans.find((p) => p.key !== "standard" && p.monthlyFeeCents > 0)?.key
  return (
    <div className={styles.planGrid}>
      {pricing.plans.map((p) => {
        const stockFree = p.includedAddons.includes("stock_take")
        return (
          <article key={p.key} className={`${styles.planCard} ${p.key === hotKey ? styles.hot : ""}`}>
            <small>{p.name}</small>
            <div className={styles.price}>{f(p.monthlyFeeCents)}<span> / month</span></div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>Includes {nf(p.includedOrders)} orders a month, then {f(p.perOrderCents)} each.</p>
            <ul>
              <li><Check /><span>The WhatsApp ordering assistant, live order board and delivery drivers</span></li>
              <li><Check /><span>{stockFree ? <><b style={{ color: "var(--ink)" }}>Stock take included</b>, counted and corrected in one go</> : <>Stock take add-on: {f(pricing.stockTakeCents)} a month</>}</span></li>
              <li><Check /><span>{p.includedStaff > 0 ? <><b style={{ color: "var(--ink)" }}>{p.includedStaff} staff included</b>, then the per-staff rate</> : "Staff are billed separately, per person"}</span></li>
            </ul>
          </article>
        )
      })}
    </div>
  )
}
