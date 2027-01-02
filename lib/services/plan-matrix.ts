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

/**
 * The headings in the table, in display order, and the features under each (also in display order).
 * A feature that isn't listed here shows under "More features", so a new module is never lost.
 */
const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Booking and queue", keys: ["booking", "queue", "business_hours", "live_dashboard", "whatsapp", "extra_wa_notifications", "extra_sms", "extra_email", "booking_ticket", "extra_scanner"] },
  { title: "Screens and online", keys: ["kiosk", "kiosk_ads", "extra_tv_display", "web", "extra_domain"] },
  { title: "Your team", keys: ["staff_clock_in", "shifts", "payroll"] },
  { title: "Payments and sales", keys: ["extra_payments", "extra_till"] },
  { title: "Your brand", keys: ["branding", "remove_powered_by", "platform_ads_opt_out"] },
  { title: "Growth and support", keys: ["extra_reports", "locations", "extra_ai", "priority_support"] },
]

/** Wording used in the table where the module's own name doesn't say enough. */
const TABLE_NAMES: Record<string, string> = {
  web: "Your own website",
}

/** Every feature key in display order. */
export const FEATURE_ORDER = GROUPS.flatMap((g) => g.keys)

/**
 * Features that belong to a plan but are not (yet) modules in the database, so they can't come from
 * plan_modules. If you later add one as a module, delete its line here.
 */
const PLAN_EXTRAS: Record<string, MatrixFeature[]> = {
  growth: [
    { key: "extra_reports", name: "Reports and analytics" },
  ],
  business: [
    { key: "extra_reports", name: "Reports and analytics" },
    { key: "extra_scanner", name: "Booking scanner app (QR check-in)" },
    { key: "extra_email", name: "Email notifications" },
    { key: "extra_wa_notifications", name: "WhatsApp notifications" },
    { key: "extra_sms", name: "SMS notifications (your own SMS account)" },
    { key: "extra_tv_display", name: "TV display for your queue" },
    { key: "extra_till", name: "Point of sale (Till) for services and products" },
    { key: "extra_payments", name: "Card payments and deposits" },
    { key: "extra_domain", name: "Your own domain" },
    { key: "extra_ai", name: "Your own AI (Claude or OpenAI key)" },
  ],
}

export interface FeatureGroup {
  title: string
  rows: FeatureRow[]
}

/** Every feature any plan has, under its heading. Headings with nothing in them are left out. */
export function buildFeatureGroups(plans: { key: string; features: MatrixFeature[] }[]): FeatureGroup[] {
  const perPlan = plans.map((p) => [...p.features, ...(PLAN_EXTRAS[p.key] ?? [])])
  const names = new Map<string, string>()
  for (const features of perPlan) for (const f of features) names.set(f.key, f.name)

  const sets = perPlan.map((features) => new Set(features.map((f) => f.key)))
  const row = (key: string): FeatureRow => ({ key, name: TABLE_NAMES[key] ?? names.get(key)!, included: sets.map((s) => s.has(key)) })

  const other = [...names.keys()]
    .filter((key) => !FEATURE_ORDER.includes(key))
    .sort((a, b) => names.get(a)!.localeCompare(names.get(b)!))

  return [...GROUPS, { title: "More features", keys: other }]
    .map((g) => ({ title: g.title, rows: g.keys.filter((key) => names.has(key)).map(row) }))
    .filter((g) => g.rows.length > 0)
}
