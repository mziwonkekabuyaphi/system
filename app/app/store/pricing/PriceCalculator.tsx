"use client"

// app/store/pricing/PriceCalculator.tsx
//
// "Estimate your month". Pure arithmetic on the prices the server hands in (read from the billing tables, never typed
// here), using the same rules as the Orders invoice: the plan's monthly fee, orders over the included amount at the
// plan's rate, and the Stock take add-on unless the plan gives it away. Staff are billed separately and aren't in this
// estimate. Nothing is sent anywhere.

import { useMemo, useState } from "react"

import { estimateStoreMonth, type StorePublicPricing } from "@/lib/services/store-pricing"
import styles from "../store.module.css"

function money(cents: number, currency: string): string {
  const n = cents / 100
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function PriceCalculator({ pricing }: { pricing: StorePublicPricing }) {
  const [planKey, setPlanKey] = useState(pricing.plans[0]?.key ?? "")
  const [orders, setOrders] = useState(450)
  const [stockTake, setStockTake] = useState(false)

  const plan = pricing.plans.find((p) => p.key === planKey) ?? pricing.plans[0]
  const est = useMemo(() => (plan ? estimateStoreMonth(plan, pricing, orders, stockTake) : null), [plan, pricing, orders, stockTake])
  if (!plan || !est) return null
  const m = (c: number) => money(c, pricing.currency)
  const stockFree = plan.includedAddons.includes("stock_take")

  return (
    <div className={styles.calc}>
      <div>
        <div className={styles.selectRow} role="group" aria-label="Plan">
          {pricing.plans.map((p) => <button key={p.key} type="button" aria-pressed={p.key === planKey} onClick={() => setPlanKey(p.key)}>{p.name}</button>)}
        </div>
        <div className={styles.field}>
          <label htmlFor="ord">Orders in the month <output>{orders.toLocaleString("en-ZA")}</output></label>
          <input id="ord" type="range" min={0} max={5000} step={10} value={orders} onChange={(e) => setOrders(+e.target.value)} />
          <small>An order counts once it is paid, collected or completed. Cancelled and refunded orders don’t count.</small>
        </div>
        <div className={styles.field}>
          <label htmlFor="stock" style={{ cursor: "pointer" }}>
            <span>Add the Stock take add-on</span>
            <input id="stock" type="checkbox" checked={stockFree || stockTake} disabled={stockFree} onChange={(e) => setStockTake(e.target.checked)} style={{ accentColor: "var(--accent)", width: 18, height: 18 }} />
          </label>
          {stockFree && <small>Included in {plan.name}.</small>}
        </div>
      </div>

      <div className={styles.sum} aria-live="polite">
        <div className={styles.sumRow}><span>{plan.name} monthly fee</span><span>{m(est.baseFeeCents)}</span></div>
        <div className={styles.sumRow}><span>{est.overageOrders.toLocaleString("en-ZA")} orders over {plan.includedOrders.toLocaleString("en-ZA")} included × {m(plan.perOrderCents)}</span><span>{m(est.overageCents)}</span></div>
        <div className={styles.sumRow}><span>Stock take{stockFree ? " (included)" : ""}</span><span>{m(est.stockTakeCents)}</span></div>
        <div className={styles.sumTotal}><span>Estimated month</span><strong>{m(est.totalCents)}</strong></div>
        <p className={styles.fine} style={{ marginTop: 12 }}>Staff are billed separately{plan.includedStaff > 0 ? `, with ${plan.includedStaff} included on ${plan.name}` : ""}.</p>
      </div>
    </div>
  )
}
