// lib/services/event-plans.ts
//
// Event Management billing terms for a shop: Standard, Plus or Pro.
//   Standard = event_billing_rates (the shop's own row, else the platform default): a fee per ticket, no base fee.
//   Plus/Pro = product_plans rows (module_key 'events') assigned through tenant_product_plans.
// The invoice job and the shop's Billing panel both read terms from here, so the estimate and the invoice
// cannot disagree. Same shape and rules as lib/services/order-plans.ts.

import type { SupabaseClient } from "@supabase/supabase-js"

import { STANDARD_PLAN_KEY } from "./order-plans"

export const EVENT_MODULE_KEY = "events"

export interface EventPlanTerms {
  planKey: string
  planName: string
  /** Flat monthly fee. 0 on Standard. */
  monthlyFeeCents: number
  /** Tickets covered by the monthly fee. 0 on Standard. */
  includedTickets: number
  /** Price of each ticket beyond the included ones. */
  perTicketCents: number
  /** Active staff covered by the plan. Standard covers none. */
  includedStaff: number
  /** Add-on keys given away on this plan (box_office, vvip): usage is shown, billed at R0. */
  includedAddons: string[]
  currency: string
}

const toCents = (rands: unknown): number => Math.round(Number(rands) * 100) || 0

/** Terms for each shop in `tenantIds`. No assignment = Standard; a shop with no Standard rate either is left out
 *  (nothing to bill). An assigned plan is honoured even after it was switched off for new assignments. */
export async function resolveEventPlans(supabase: SupabaseClient, tenantIds: string[]): Promise<Map<string, EventPlanTerms>> {
  const out = new Map<string, EventPlanTerms>()
  if (tenantIds.length === 0) return out

  const [ratesRes, assignRes, plansRes] = await Promise.all([
    supabase.from("event_billing_rates").select("tenant_id, ticket_fee, currency").eq("is_active", true),
    supabase.from("tenant_product_plans").select("tenant_id, plan_key").eq("module_key", EVENT_MODULE_KEY).in("tenant_id", tenantIds),
    supabase.from("product_plans").select("key, name, monthly_fee, included_units, per_unit_fee, included_staff, included_addons, currency").eq("module_key", EVENT_MODULE_KEY),
  ])
  if (ratesRes.error) throw new Error(`Failed to load event rates: ${ratesRes.error.message}`)
  if (assignRes.error) throw new Error(`Failed to load event plan assignments: ${assignRes.error.message}`)
  if (plansRes.error) throw new Error(`Failed to load event plans: ${plansRes.error.message}`)

  const rates = (ratesRes.data ?? []) as Array<{ tenant_id: string | null; ticket_fee: number | string; currency: string }>
  const plans = new Map((plansRes.data ?? []).map((p: any) => [p.key as string, p]))
  const assigned = new Map((assignRes.data ?? []).map((a: any) => [a.tenant_id as string, a.plan_key as string]))

  for (const tenantId of tenantIds) {
    const plan = plans.get(assigned.get(tenantId) ?? "")
    if (plan) {
      out.set(tenantId, {
        planKey: plan.key,
        planName: plan.name,
        monthlyFeeCents: toCents(plan.monthly_fee),
        includedTickets: Number(plan.included_units) || 0,
        perTicketCents: toCents(plan.per_unit_fee),
        includedStaff: Number(plan.included_staff) || 0,
        includedAddons: (plan.included_addons ?? []) as string[],
        currency: plan.currency ?? "ZAR",
      })
      continue
    }
    const rate = rates.find((r) => r.tenant_id === tenantId) ?? rates.find((r) => r.tenant_id === null)
    if (!rate) continue
    out.set(tenantId, {
      planKey: STANDARD_PLAN_KEY,
      planName: "Standard",
      monthlyFeeCents: 0,
      includedTickets: 0,
      perTicketCents: toCents(rate.ticket_fee),
      includedStaff: 0,
      includedAddons: [],
      currency: rate.currency ?? "ZAR",
    })
  }
  return out
}
