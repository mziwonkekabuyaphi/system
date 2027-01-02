// app/queue/PlanTable.tsx
//
// The plan comparison table on /queue/pricing (and PlansSection). Every feature is listed once and
// ticked for the plans that include it. Plans, prices and features come from the database via
// getPublicPricing(); the extra rows that aren't modules yet are in lib/services/plan-matrix.ts.
//
// On phones each feature name gets its own line with the ticks underneath, so all plans stay
// visible without sideways scrolling. Pass showCtas to add a sign-up button under each plan.

import { Check, Minus, ArrowUpRight } from "lucide-react"
import styles from "./planTable.module.css"
import { money, type PublicPlan } from "@/lib/services/pricing"
import { buildFeatureGroups } from "@/lib/services/plan-matrix"

const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"

/** This plan's column is highlighted. */
const FEATURED_PLAN_KEY = "growth"

function visitsText(plan: PublicPlan): string {
  if (plan.visitsPerStaff !== null) return `${plan.visitsPerStaff.toLocaleString("en-US")} per staff`
  if (plan.visitLimit === null) return "Unlimited"
  return `${plan.visitLimit.toLocaleString("en-US")}${plan.visitLimitPeriod === "lifetime" ? " once off" : ""}`
}

function staffText(plan: PublicPlan): string {
  if (plan.staffLimit === null) return "Unlimited"
  return plan.staffLimit === 1 ? "1 person" : `Up to ${plan.staffLimit}`
}

export function PlanTable({ plans, showCtas = false }: { plans: PublicPlan[]; showCtas?: boolean }) {
  const groups = buildFeatureGroups(plans)
  const limits: [string, (p: PublicPlan) => string][] = [
    ["Visits a month", visitsText],
    ["Staff", staffText],
  ]
  const col = (key: string) => (key === FEATURED_PLAN_KEY ? styles.featured : undefined)
  const columns = { "--plan-count": plans.length } as React.CSSProperties

  return (
    <div className={styles.card} style={columns}>
      <table className={styles.table} role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" className={styles.corner}>
              Features
            </th>
            {plans.map((plan) => (
              <th key={plan.key} scope="col" role="columnheader" className={col(plan.key)}>
                <span className={styles.name}>{plan.name}</span>
                <span className={styles.price}>{money(plan.priceCents, plan.currency)}</span>
                <span className={styles.unit}>{plan.priceCents > 0 ? "a month" : "free"}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {limits.map(([label, text]) => (
            <tr key={label} role="row">
              <th scope="row" role="rowheader">
                {label}
              </th>
              {plans.map((plan) => (
                <td key={plan.key} role="cell" className={col(plan.key)}>
                  <span className={styles.limit}>{text(plan)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {groups.map((group) => (
          <tbody key={group.title} role="rowgroup">
            <tr role="row">
              <th scope="colgroup" role="columnheader" colSpan={plans.length + 1} className={styles.group}>
                {group.title}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.key} role="row">
                <th scope="row" role="rowheader">
                  {row.name}
                </th>
                {plans.map((plan, i) => (
                  <td key={plan.key} role="cell" className={col(plan.key)}>
                    {row.included[i] ? (
                      <span className={styles.tick}>
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </span>
                    ) : (
                      <Minus size={16} strokeWidth={3} className={styles.none} aria-hidden="true" />
                    )}
                    <span className={styles.srOnly}>{row.included[i] ? "Included" : "Not included"}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
        {showCtas && (
          <tfoot role="rowgroup">
            <tr role="row">
              <td role="cell" className={styles.corner} />
              {plans.map((plan) => (
                <td key={plan.key} role="cell" className={col(plan.key)}>
                  <a className={styles.cta} href={SIGN_UP_URL} aria-label={`Sign up for ${plan.name}`}>
                    {plan.priceCents === 0 ? "Start free" : "Choose"}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}
