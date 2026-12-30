"use client"

// app/shisha/pricing/PriceCalculator.tsx
//
// "Estimate your month". Works out the bill on EVERY plan and points at the cheapest. The numbers come from the
// server (the billing tables, never typed here) and the plan maths is the same function the invoice job uses
// (calculateShishaPlanBilling), so this can't disagree with a real bill. Nothing is sent anywhere.
//
//   Pay as you go : sessions x session fee + refills x refill fee, plus a per-head staff fee
//   A plan        : monthly fee + sessions/refills above the plan's allowance + staff above the plan's included staff
// A venue that also runs Booking, Queue or Lounge has its staff billed there, so staff cost nothing here.

import { useMemo, useState } from "react"
import { calculateShishaPlanBilling, type ShishaPlan } from "@/lib/services/product-billing"
import styles from "../shisha.module.css"

export type Rates = { sessionFee: number; refillFee: number; staffFee: number; currency: string }

type Line = [label: string, rands: number]
type Row = { key: string; name: string; total: number; lines: Line[] }

function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function PriceCalculator({ rates, plans }: { rates: Rates; plans: ShishaPlan[] }) {
  const [sessions, setSessions] = useState(400)
  const [refillsPer, setRefillsPer] = useState(1)
  const [staff, setStaff] = useState(4)
  const [shishaOnly, setShishaOnly] = useState(true)

  const calc = useMemo(() => {
    const refills = Math.round(sessions * refillsPer)
    const inOtherPlan = "Staff (in your Booking, Queue or Lounge plan)"

    const paygSessions = sessions * rates.sessionFee
    const paygRefills = refills * rates.refillFee
    const freeStaff = plans.find((p) => p.isPayAsYouGo)?.includedStaff ?? 0
    const paidStaff = Math.max(staff - freeStaff, 0)
    const paygStaff = shishaOnly ? paidStaff * rates.staffFee : 0
    const rows: Row[] = [
      {
        key: "payg",
        name: "Pay as you go",
        total: paygSessions + paygRefills + paygStaff,
        lines: [
          [`${sessions.toLocaleString("en-ZA")} sessions × ${money(rates.sessionFee, rates.currency)}`, paygSessions],
          [`${refills.toLocaleString("en-ZA")} refills × ${money(rates.refillFee, rates.currency)}`, paygRefills],
          [shishaOnly ? `${paidStaff} staff × ${money(rates.staffFee, rates.currency)}` : inOtherPlan, paygStaff],
        ],
      },
    ]

    for (const plan of plans.filter((p) => !p.isPayAsYouGo)) {
      if (plan.billingPeriod === "year") {
        const b = calculateShishaPlanBilling(plan, { sessions, refills }, shishaOnly ? staff : null, false)
        const share = plan.priceCents / 1200
        rows.push({ key: plan.key, name: plan.hookahLimit ? `${plan.name} (up to ${plan.hookahLimit} hookahs)` : plan.name, total: share + b.extraStaffFeeCents / 100, lines: [
          [`${plan.name} yearly licence, per month`, share],
          [shishaOnly ? (plan.unlimitedStaff ? "Unlimited staff" : `${b.extraStaff} extra staff`) : inOtherPlan, b.extraStaffFeeCents / 100],
        ] })
        continue
      }
      const b = calculateShishaPlanBilling(plan, { sessions, refills }, shishaOnly ? staff : null)
      const over = b.overageSessions + b.overageRefills
      rows.push({
        key: plan.key,
        name: plan.name,
        total: b.totalCents / 100,
        lines: [
          [`${plan.name} monthly fee`, b.baseFeeCents / 100],
          [
            over > 0
              ? `${over.toLocaleString("en-ZA")} sessions and refills over the ${plan.includedUses.toLocaleString("en-ZA")} included`
              : `${plan.includedUses.toLocaleString("en-ZA")} sessions and refills included`,
            b.usageChargeCents / 100,
          ],
          [
            shishaOnly
              ? b.extraStaff > 0
                ? `${b.extraStaff} staff over the ${plan.includedStaff} included`
                : `${plan.includedStaff} staff included`
              : inOtherPlan,
            b.extraStaffFeeCents / 100,
          ],
        ],
      })
    }

    const best = rows.reduce((a, b) => (b.total < a.total ? b : a))
    return { refills, rows, best }
  }, [sessions, refillsPer, staff, shishaOnly, rates, plans])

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
          My venue only runs Shisha (no ZozoQueue Booking, Queue or Lounge)
        </label>
      </div>

      <div className={styles.sum} aria-live="polite">
        {calc.rows.length > 1 && (
          <>
            <p className={styles.fine} style={{ margin: "0 0 4px" }}>Your monthly bill on each plan</p>
            {calc.rows.map((r) => (
              <div key={r.key} className={styles.sumRow}>
                <span>
                  {r.name}
                  {r.key === calc.best.key ? " · best for you" : ""}
                </span>
                <b style={r.key === calc.best.key ? { color: "var(--gold)" } : undefined}>{m(r.total)}</b>
              </div>
            ))}
            <p className={styles.fine} style={{ margin: "16px 0 4px" }}>How {calc.best.name} adds up</p>
          </>
        )}
        {calc.best.lines.map(([label, rands]) => (
          <div key={label} className={styles.sumRow}>
            <span>{label}</span>
            <b>{rands === 0 && label.startsWith("Staff (") ? "included" : m(rands)}</b>
          </div>
        ))}
        <div className={styles.sumTotal}>
          <span>{calc.rows.length > 1 ? `Estimated monthly bill on ${calc.best.name}` : "Estimated monthly bill"}</span>
          <strong>{m(calc.best.total)}</strong>
        </div>
      </div>
    </div>
  )
}
