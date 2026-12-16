// app/events/PlanCards.tsx: the Events plans (Standard, Plus, Pro), from the billing tables (never typed here).
// Used by the home page teaser and the pricing page.
import { Check } from "lucide-react"

import { randsFromCents, type EventPublicPricing } from "@/lib/services/event-pricing"
import styles from "./events.module.css"

const nf = (n: number) => n.toLocaleString("en-ZA")

export function PlanCards({ pricing }: { pricing: EventPublicPricing }) {
  const f = (c: number) => randsFromCents(c, pricing.currency)
  const hotKey = pricing.plans.find((p) => p.monthlyFeeCents > 0)?.key
  return (
    <div className={styles.planGrid}>
      {pricing.plans.map((p) => {
        const flat = p.monthlyFeeCents > 0
        const boxFree = p.includedAddons.includes("box_office")
        const tableFree = p.includedAddons.includes("vvip")
        return (
          <article key={p.key} className={`${styles.planCard} ${p.key === hotKey ? styles.hot : ""}`}>
            <small>{p.name}</small>
            <div className={styles.price}>{flat ? f(p.monthlyFeeCents) : f(p.perTicketCents)}<span>{flat ? " / month" : " / ticket"}</span></div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{flat ? `Includes ${nf(p.includedTickets)} tickets a month, then ${f(p.perTicketCents)} each.` : "No monthly fee. You only pay for tickets you sell."}</p>
            <ul>
              <li><Check /><span>Tickets on WhatsApp, the box office and the gate scanner</span></li>
              <li><Check /><span>{boxFree ? <><b style={{ color: "var(--ink)" }}>Box office included</b>, no extra fee per counter ticket</> : <>Box office: {f(pricing.boxOfficeCents)} extra per counter ticket</>}</span></li>
              <li><Check /><span>{tableFree ? <><b style={{ color: "var(--ink)" }}>Tables and tabs included</b>, no fee per table</> : <>Tables and tabs: {f(pricing.tableCents)} per table booked</>}</span></li>
              <li><Check /><span>{p.includedStaff > 0 ? <><b style={{ color: "var(--ink)" }}>{p.includedStaff} staff included</b>, then the per-staff rate</> : "Staff are billed separately, per person"}</span></li>
            </ul>
          </article>
        )
      })}
    </div>
  )
}
