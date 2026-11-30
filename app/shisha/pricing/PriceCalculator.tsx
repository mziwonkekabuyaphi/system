"use client"

// app/shisha/pricing/PriceCalculator.tsx
//
// "Estimate your month". Pure arithmetic on the rates the server hands in (they come from the
// billing tables, never typed here): sessions × session fee + refills × refill fee, plus the per-head
// staff fee for a Shisha-only lounge. Nothing is sent anywhere.

import { useMemo, useState } from "react"
import styles from "../shisha.module.css"

export type Rates = { sessionFee: number; refillFee: number; staffFee: number; currency: string }

function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function PriceCalculator({ rates }: { rates: Rates }) {
  const [sessions, setSessions] = useState(400)
  const [refillsPer, setRefillsPer] = useState(1)
  const [staff, setStaff] = useState(4)
  const [shishaOnly, setShishaOnly] = useState(true)

  const calc = useMemo(() => {
    const refills = Math.round(sessions * refillsPer)
    const sessionCost = sessions * rates.sessionFee
    const refillCost = refills * rates.refillFee
    const staffCost = shishaOnly ? staff * rates.staffFee : 0
    return { refills, sessionCost, refillCost, staffCost, total: sessionCost + refillCost + staffCost }
  }, [sessions, refillsPer, staff, shishaOnly, rates])

  const m = (n: number) => money(n, rates.currency)

  return (
    <div className={styles.calc}>
      <div>
        <div className={styles.field}>
          <label htmlFor="sess">Sessions a month <output>{sessions.toLocaleString("en-ZA")}</output></label>
          <input id="sess" type="range" min={0} max={3000} step={10} value={sessions} onChange={(e) => setSessions(+e.target.value)} />
          <small>About {Math.round(sessions / 30)} a day.</small>
        </div>
        <div className={styles.field}>
          <label htmlFor="ref">Refills per session <output>{refillsPer}</output></label>
          <input id="ref" type="range" min={0} max={4} step={0.5} value={refillsPer} onChange={(e) => setRefillsPer(+e.target.value)} />
          <small>An average across the month. Many sessions have none.</small>
        </div>
        <div className={styles.field}>
          <label htmlFor="staff">Active staff accounts <output>{staff}</output></label>
          <input id="staff" type="range" min={0} max={25} step={1} value={staff} onChange={(e) => setStaff(+e.target.value)} />
        </div>
        <label className={styles.toggleRow}>
          <input type="checkbox" checked={shishaOnly} onChange={(e) => setShishaOnly(e.target.checked)} />
          My lounge only runs Shisha (no ZozoQueue Booking or Queue)
        </label>
      </div>

      <div className={styles.sum} aria-live="polite">
        <div className={styles.sumRow}><span>{sessions.toLocaleString("en-ZA")} sessions × {m(rates.sessionFee)}</span><b>{m(calc.sessionCost)}</b></div>
        <div className={styles.sumRow}><span>{calc.refills.toLocaleString("en-ZA")} refills × {m(rates.refillFee)}</span><b>{m(calc.refillCost)}</b></div>
        <div className={styles.sumRow}><span>{shishaOnly ? `${staff} staff × ${m(rates.staffFee)}` : "Staff (in your Booking/Queue plan)"}</span><b>{shishaOnly ? m(calc.staffCost) : "included"}</b></div>
        <div className={styles.sumTotal}><span>Estimated monthly bill</span><strong>{m(calc.total)}</strong></div>
      </div>
    </div>
  )
}
