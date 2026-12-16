"use client"

// app/lounge/pricing/PriceCalculator.tsx
//
// "Estimate your month". Pure arithmetic on the plans the server hands in (they come from lounge_billing_plans,
// never typed here), using the SAME calculator the invoice and the shop's Billing panel use
// (calculateLoungeBilling in lib/services/product-billing.ts), so the estimate can't drift from the bill.
// Nothing is sent anywhere.

import { useMemo, useState } from "react"

import { calculateLoungeBilling, type LoungePlan } from "@/lib/services/product-billing"
import styles from "../lounge.module.css"

function money(cents: number, currency: string): string {
  const n = cents / 100
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function PriceCalculator({ plans }: { plans: LoungePlan[] }) {
  const [planKey, setPlanKey] = useState(plans.find((p) => p.priceCents > 0)?.key ?? plans[0]?.key ?? "")
  const [members, setMembers] = useState(250)
  const [staff, setStaff] = useState(6)

  const plan = plans.find((p) => p.key === planKey) ?? plans[0]
  const calc = useMemo(() => (plan ? calculateLoungeBilling(plan, members, staff) : null), [plan, members, staff])
  if (!plan || !calc) return null
  const m = (c: number) => money(c, plan.currency)

  return (
    <div className={styles.calc}>
      <div>
        <div className={styles.selectRow} role="group" aria-label="Plan">
          {plans.map((p) => (
            <button key={p.key} type="button" aria-pressed={p.key === planKey} onClick={() => setPlanKey(p.key)}>{p.name}</button>
          ))}
        </div>
        <div className={styles.field}>
          <label htmlFor="mem">Active members at month end <output>{members.toLocaleString("en-ZA")}</output></label>
          <input id="mem" type="range" min={0} max={2000} step={10} value={members} onChange={(e) => setMembers(+e.target.value)} />
          <small>Counted on the last day of the month: active members who haven’t passed their end date.</small>
        </div>
        <div className={styles.field}>
          <label htmlFor="staff">Active staff accounts <output>{staff}</output></label>
          <input id="staff" type="range" min={0} max={40} step={1} value={staff} onChange={(e) => setStaff(+e.target.value)} />
        </div>
      </div>

      <div className={styles.sum} aria-live="polite">
        <div className={styles.sumRow}><span>{plan.name} plan</span><span>{m(calc.baseFeeCents)}</span></div>
        <div className={styles.sumRow}><span>{calc.overageMembers.toLocaleString("en-ZA")} members over {calc.includedMembers.toLocaleString("en-ZA")} × {m(calc.memberRateCents)}</span><span>{m(calc.memberChargeCents)}</span></div>
        <div className={styles.sumRow}><span>{calc.extraStaff} staff over {calc.includedStaff} × {m(plan.extraStaffPriceCents)}</span><span>{m(calc.extraStaffFeeCents)}</span></div>
        <div className={styles.sumTotal}><span>Estimated month</span><strong>{m(calc.totalCents)}</strong></div>
      </div>
    </div>
  )
}
