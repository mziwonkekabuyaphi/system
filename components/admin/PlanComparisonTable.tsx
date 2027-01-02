// components/admin/PlanComparisonTable.tsx
// The plan table on the admin Billing page (and its public demo): every feature listed once,
// ticked for the plans that include it.

import { Check, Minus } from "lucide-react"
import { formatCents, formatCentsCompact } from "@/lib/services/billing-calculator"
import type { Plan } from "@/lib/services/plans"
import { buildFeatureGroups, type MatrixFeature } from "@/lib/services/plan-matrix"

function visitsText(plan: Plan): string {
  if (plan.visitsPerStaff !== null) return `${plan.visitsPerStaff.toLocaleString("en-ZA")} per staff`
  if (plan.visitLimit === null) return "Unlimited"
  return `${plan.visitLimit.toLocaleString("en-ZA")}${plan.visitLimitPeriod === "lifetime" ? " once off" : ""}`
}

function staffText(plan: Plan): string {
  if (plan.extraStaffPriceCents !== null) {
    const limit = plan.staffLimit === null ? "no limit" : `up to ${plan.staffLimit}`
    return `${plan.includedStaff} included, then ${formatCents(plan.extraStaffPriceCents, plan.currency)} each (${limit})`
  }
  if (plan.staffLimit === null) return "Unlimited"
  return plan.staffLimit === 1 ? "1 person" : `Up to ${plan.staffLimit}`
}

export function PlanComparisonTable({
  plans,
  planModules,
  currentPlanKey,
  currentPriceCents,
  upgradeDisabled,
  onSelectUpgrade,
  buttonClassName,
}: {
  plans: Plan[]
  planModules: Record<string, MatrixFeature[]>
  currentPlanKey: string
  currentPriceCents: number
  upgradeDisabled: boolean
  onSelectUpgrade: (plan: Plan) => void
  buttonClassName: string
}) {
  const groups = buildFeatureGroups(plans.map((p) => ({ key: p.key, features: planModules[p.key] ?? [] })))
  const hasVisitRate = plans.some((p) => p.pricePerVisitCents !== null)
  const limits: [string, (p: Plan) => string][] = [
    ["Visits a month", visitsText],
    ["Staff", staffText],
  ]
  if (hasVisitRate) {
    limits.push(["Extra visits", (p) => (p.pricePerVisitCents === null ? "No fee" : `${formatCents(p.pricePerVisitCents, p.currency)} each`)])
  }
  const col = (key: string) => `px-0.5 py-2.5 sm:px-3 ${key === currentPlanKey ? "bg-accent/10" : ""}`
  const feature = "py-2.5 pl-2 pr-1 text-left font-normal text-ink sm:pl-4"

  return (
    <table className="w-full table-fixed border-collapse text-center text-xs sm:text-sm">
      <colgroup>
        <col className="w-[28%] sm:w-[34%]" />
        {plans.map((p) => (
          <col key={p.key} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className={`${feature} align-bottom text-ink-muted`}>
            Features
          </th>
          {plans.map((plan) => (
            <th key={plan.key} scope="col" className={`${col(plan.key)} align-bottom`}>
              <span className="block font-[family-name:var(--font-admin-serif)] text-[11px] min-[420px]:text-sm font-normal text-ink sm:text-lg">{plan.name}</span>
              <span className="mt-1 block font-[family-name:var(--font-admin-serif)] text-sm font-normal tabular-nums text-ink sm:text-2xl">
                {plan.priceCents === 0 ? "Free" : formatCentsCompact(plan.priceCents, plan.currency)}
              </span>
              <span className="block font-normal text-ink-muted">{plan.priceCents === 0 ? "\u00a0" : <><span className="sm:hidden">/mo</span><span className="hidden sm:inline">a month</span></>}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {limits.map(([label, text]) => (
          <tr key={label} className="border-t border-line">
            <th scope="row" className={feature}>
              {label}
            </th>
            {plans.map((plan) => (
              <td key={plan.key} className={`${col(plan.key)} text-[10px] font-semibold text-ink sm:text-sm`}>
                {text(plan)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {groups.map((group) => (
        <tbody key={group.title}>
          <tr className="border-t border-line">
            <th scope="colgroup" colSpan={plans.length + 1} className="bg-canvas px-2 pb-1.5 pt-4 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted sm:px-4">
              {group.title}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.key} className="border-t border-line">
              <th scope="row" className={`${feature} break-words`}>
                {row.name}
              </th>
              {plans.map((plan, i) => (
                <td key={plan.key} className={col(plan.key)}>
                  {row.included[i] ? (
                    <Check size={16} strokeWidth={3} className="mx-auto text-accent" aria-hidden="true" />
                  ) : (
                    <Minus size={16} strokeWidth={3} className="mx-auto text-ink-muted" aria-hidden="true" />
                  )}
                  <span className="sr-only">{row.included[i] ? "Included" : "Not included"}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
      <tfoot>
        <tr className="border-t border-line">
          <td />
          {plans.map((plan) => (
            <td key={plan.key} className={`${col(plan.key)} py-3`}>
              {plan.key === currentPlanKey ? (
                <span className="inline-block rounded-full border border-accent/30 bg-accent/10 px-1 py-1 text-[10px] font-semibold text-accent sm:px-2.5 sm:text-xs">
                  Current<span className="hidden sm:inline"> plan</span>
                </span>
              ) : plan.priceCents > currentPriceCents ? (
                <button
                  onClick={() => onSelectUpgrade(plan)}
                  disabled={upgradeDisabled}
                  className={`w-full py-2 ${buttonClassName} max-sm:px-0 max-sm:text-[10px]`}
                  aria-label={`Upgrade to ${plan.name}`}
                  type="button"
                >
                  Upgrade
                </button>
              ) : null}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  )
}
