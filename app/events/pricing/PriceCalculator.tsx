"use client"

// app/events/pricing/PriceCalculator.tsx
//
// "Estimate your month". Pure arithmetic on the prices the server hands in (read from the billing tables, never typed
// here), using the same rules as the Events invoice: the plan's monthly fee, tickets over the included amount at the
// plan's rate, box-office tickets and tables at the add-on rates unless the plan gives that add-on away. Staff are
// billed separately and aren't in this estimate. Nothing is sent anywhere.

import { useMemo, useState } from "react"

import { estimateEventMonth, type EventPublicPricing } from "@/lib/services/event-pricing"
import styles from "../events.module.css"

function money(cents: number, currency: string): string {
  const n = cents / 100
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function PriceCalculator({ pricing }: { pricing: EventPublicPricing }) {
  const [planKey, setPlanKey] = useState(pricing.plans[0]?.key ?? "")
  const [tickets, setTickets] = useState(600)
  const [boxPct, setBoxPct] = useState(20)
  const [tables, setTables] = useState(8)

  const plan = pricing.plans.find((p) => p.key === planKey) ?? pricing.plans[0]
  const boxOffice = Math.round((tickets * boxPct) / 100)
  const est = useMemo(() => (plan ? estimateEventMonth(plan, pricing, tickets, boxOffice, tables) : null), [plan, pricing, tickets, boxOffice, tables])
  if (!plan || !est) return null
  const m = (c: number) => money(c, pricing.currency)

  return (
    <div className={styles.calc}>
      <div>
        <div className={styles.selectRow} role="group" aria-label="Plan">
          {pricing.plans.map((p) => <button key={p.key} type="button" aria-pressed={p.key === planKey} onClick={() => setPlanKey(p.key)}>{p.name}</button>)}
        </div>
        <div className={styles.field}>
          <label htmlFor="tix">Tickets sold in the month <output>{tickets.toLocaleString("en-ZA")}</output></label>
          <input id="tix" type="range" min={0} max={3000} step={10} value={tickets} onChange={(e) => setTickets(+e.target.value)} />
          <small>Include free and complimentary tickets: they are issued and scanned, so they count.</small>
        </div>
        <div className={styles.field}>
          <label htmlFor="box">Share sold at the box office <output>{boxPct}% ({boxOffice.toLocaleString("en-ZA")} tickets)</output></label>
          <input id="box" type="range" min={0} max={100} step={5} value={boxPct} onChange={(e) => setBoxPct(+e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="tbl">Tables booked <output>{tables}</output></label>
          <input id="tbl" type="range" min={0} max={100} step={1} value={tables} onChange={(e) => setTables(+e.target.value)} />
        </div>
      </div>

      <div className={styles.sum} aria-live="polite">
        {est.baseFeeCents > 0 && <div className={styles.sumRow}><span>{plan.name} monthly fee</span><span>{m(est.baseFeeCents)}</span></div>}
        <div className={styles.sumRow}><span>{est.overageTickets.toLocaleString("en-ZA")} tickets{plan.includedTickets > 0 ? ` over ${plan.includedTickets.toLocaleString("en-ZA")} included` : ""} × {m(plan.perTicketCents)}</span><span>{m(est.ticketCents)}</span></div>
        <div className={styles.sumRow}><span>Box office{plan.includedAddons.includes("box_office") ? " (included)" : `: ${boxOffice.toLocaleString("en-ZA")} × ${m(pricing.boxOfficeCents)}`}</span><span>{m(est.boxOfficeCents)}</span></div>
        <div className={styles.sumRow}><span>Tables{plan.includedAddons.includes("vvip") ? " (included)" : `: ${tables} × ${m(pricing.tableCents)}`}</span><span>{m(est.tableCents)}</span></div>
        <div className={styles.sumTotal}><span>Estimated month</span><strong>{m(est.totalCents)}</strong></div>
        <p className={styles.fine} style={{ marginTop: 12 }}>Staff are billed separately{plan.includedStaff > 0 ? `, with ${plan.includedStaff} included on ${plan.name}` : ""}.</p>
      </div>
    </div>
  )
}
