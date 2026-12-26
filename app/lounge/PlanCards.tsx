// app/lounge/PlanCards.tsx: the three Lounge billing plans, from lounge_billing_plans (never typed here).
// Used by the home page teaser and the pricing page.
import { Check } from "lucide-react"

import { randsFromCents } from "@/lib/services/lounge-pricing"
import type { LoungePlan } from "@/lib/services/product-billing"
import { tvSummary } from "@/lib/services/lounge-tv"
import styles from "./lounge.module.css"

const nf = (n: number) => n.toLocaleString("en-ZA")

export function PlanCards({ plans }: { plans: LoungePlan[] }) {
  // Highlight the first paid plan, like the "most venues" pick. Starter is free, so it never gets the highlight.
  const hotKey = plans.find((p) => p.priceCents > 0)?.key
  return (
    <div className={styles.planGrid}>
      {plans.map((p) => {
        const f = (c: number) => randsFromCents(c, p.currency)
        return (
          <article key={p.key} className={`${styles.planCard} ${p.key === hotKey ? styles.hot : ""}`}>
            <small>{p.name}</small>
            <div className={styles.price}>{p.priceCents === 0 ? "R0" : f(p.priceCents)}<span> / month</span></div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{p.priceCents === 0 ? "Free to start." : "One flat monthly fee."}</p>
            <ul>
              <li><Check /><span><b style={{ color: "var(--ink)" }}>{nf(p.includedMembers)} active members</b> included, then {f(p.memberOverageCents)} each</span></li>
              <li><Check /><span><b style={{ color: "var(--ink)" }}>{nf(p.includedStaff)} staff</b> included, then {f(p.extraStaffPriceCents)} each</span></li>
              <li><Check /><span>Door, floor, plans, cleaning gate and closing checklist on every plan</span></li>
              {tvSummary(p.includedAddons) && <li><Check /><span><b style={{ color: "var(--ink)" }}>TV display:</b> {tvSummary(p.includedAddons)}</span></li>}
            </ul>
          </article>
        )
      })}
    </div>
  )
}
