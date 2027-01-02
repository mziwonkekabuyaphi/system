// lib/services/plan-matrix.ts
//
// The plan comparison table: one row per feature, ticked for the plans that have it.
// Shared by the website (app/queue/PlanTable.tsx) and the admin Billing page
// (components/admin/PlanComparisonTable.tsx) so the two list the same things.
// Pure functions only, safe to import from client components.

export interface MatrixFeature {
  key: string
  name: string
}

export interface FeatureRow extends MatrixFeature {
  /** Same order as the plans passed in. */
  included: boolean[]
}

/** Display order within a tier. Unknown keys sort after these, alphabetically. */
export const FEATURE_ORDER = [
  "booking",
  "queue",
  "live_dashboard",
  "business_hours",
  "whatsapp",
  "kiosk",
  "kiosk_ads",
  "staff_clock_in",
  "shifts",
  "payroll",
  "platform_ads_opt_out",
  "booking_ticket",
  "web",
  "locations",
  "branding",
  "remove_powered_by",
  "priority_support",
]

/**
 * Features that belong to a plan but are not (yet) modules in the database, so they can't come from
 * plan_modules. If you later add one as a module, delete its line here.
 */
const PLAN_EXTRAS: Record<string, MatrixFeature[]> = {
  business: [
    { key: "extra_till", name: "Point of sale (Till) for services and products" },
    { key: "extra_payments", name: "Card payments and deposits" },
    { key: "extra_domain", name: "Your own domain" },
    { key: "extra_ai", name: "Your own AI (Claude or OpenAI key)" },
  ],
}

/**
 * Every feature any plan has. `plans` must be cheapest first: rows are grouped by the first plan
 * that includes them, so the ticks read as a staircase.
 */
export function buildFeatureRows(plans: { key: string; features: MatrixFeature[] }[]): FeatureRow[] {
  const perPlan = plans.map((p) => [...p.features, ...(PLAN_EXTRAS[p.key] ?? [])])
  const names = new Map<string, string>()
  for (const features of perPlan) for (const f of features) names.set(f.key, f.name)

  const sets = perPlan.map((features) => new Set(features.map((f) => f.key)))
  const rank = (key: string) => {
    const i = FEATURE_ORDER.indexOf(key)
    return i === -1 ? FEATURE_ORDER.length : i
  }

  return [...names]
    .map(([key, name]) => ({ key, name, included: sets.map((s) => s.has(key)) }))
    .sort(
      (a, b) =>
        a.included.indexOf(true) - b.included.indexOf(true) || rank(a.key) - rank(b.key) || a.name.localeCompare(b.name),
    )
}
