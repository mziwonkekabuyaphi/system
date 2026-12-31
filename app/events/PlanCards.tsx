// app/events/PlanCards.tsx: the licence editions, from the database (never typed here).
// Used by the home page teaser and the pricing page.
import { ArrowUpRight, Check } from "lucide-react"

import { randsFromCents } from "@/lib/services/event-pricing"
import type { LicenceEdition } from "@/lib/services/event-licence"
import styles from "./events.module.css"

export function PlanCards({ editions }: { editions: LicenceEdition[] }) {
  const hotKey = editions[1]?.key
  return (
    <div className={styles.planGrid}>
      {editions.map((e, i) => {
        const has = (k: string) => e.features.includes(k)
        const from = e.key === "enterprise"
        return (
          <article key={e.key} className={`${styles.planCard} ${e.key === hotKey ? styles.hot : ""}`}>
            <small>{e.name}</small>
            <div className={styles.price}>{randsFromCents(e.annualPriceCents, e.currency)}<span> / year</span></div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{from ? "Starting price. Unlimited tickets." : "Unlimited tickets and events."}</p>
            <ul>
              <li><Check /><span>{i === 0 ? "WhatsApp sales, gate scanning, refunds and analytics" : `Everything in ${editions[i - 1].name}`}</span></li>
              <li><Check /><span><b style={{ color: "var(--ink)" }}>{e.maxGateDevices} gate devices</b> and {e.maxStaff} staff</span></li>
              {has("box_office") && <li><Check /><span>Box office for counter sales</span></li>}
              {has("vvip") && <li><Check /><span>Tables and tabs</span></li>}
              {has("reserved_seating") && <li><Check /><span>Reserved seating</span></li>}
              {has("multi_day") && <li><Check /><span>Multi-day events</span></li>}
              {from && <li><Check /><span>Priority support</span></li>}
            </ul>
            <a className={styles.btnGhost} style={{ marginTop: "auto", justifyContent: "center" }} href={`mailto:hello@ndithini.com?subject=${encodeURIComponent(`ZozoEvents ${e.name} licence`)}`}>
              Request a licence <ArrowUpRight size={15} />
            </a>
          </article>
        )
      })}
    </div>
  )
}
