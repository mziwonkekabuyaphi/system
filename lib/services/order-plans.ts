// lib/services/order-plans.ts
//
// Order Management billing terms for a shop: Standard, Plus or Pro.
//   Standard = order_billing_rates (the shop's own row, else the platform default). It is the plan every
//              shop is on until it is assigned another, so today's prices and per-shop overrides still work.
//   Plus/Pro = product_plans rows (module_key 'orders') assigned through tenant_product_plans.
// The invoice job and the shop's Billing panel both read terms from here, so the estimate and the invoice
// cannot disagree.

import type { SupabaseClient } from "@supabase/supabase-js"

export const ORDER_MODULE_KEY = "orders"
export const STANDARD_PLAN_KEY = "standard"

export interface OrderPlanTerms {
  planKey: string
  planName: string
  monthlyFeeCents: number
  includedOrders: number
  perOrderCents: number
  /** Active staff covered by the plan. Standard covers none. */
  includedStaff: number
  /** Add-on keys given away on this plan (billed at R0). */
  includedAddons: string[]
  currency: string
}

const toCents = (rands: unknown): number => Math.round(Number(rands) * 100) || 0

/** South Africa has no daylight saving: local midnight is always 22:00 UTC the day before. */
const SAST_OFFSET_MS = 2 * 60 * 60 * 1000

/** The current calendar month in South African time, as [from, to) ISO instants. Orders are billed on SA time, like Shisha. */
export function thisMonthRangeSast(now = new Date()): { from: string; to: string } {
  const local = new Date(now.getTime() + SAST_OFFSET_MS)
  const y = local.getUTCFullYear()
  const m = local.getUTCMonth()
  return {
    from: new Date(Date.UTC(y, m, 1) - SAST_OFFSET_MS).toISOString(),
    to: new Date(Date.UTC(y, m + 1, 1) - SAST_OFFSET_MS).toISOString(),
  }
}

/** Terms for each shop in `tenantIds`. A shop with no assignment, or an assignment that can't be read, is on Standard;
 *  a shop with no Standard rate either is left out (nothing to bill). An assigned plan is honoured even after it has been
 *  switched off for new assignments (is_active only controls what can be picked). */
export async function resolveOrderPlans(supabase: SupabaseClient, tenantIds: string[]): Promise<Map<string, OrderPlanTerms>> {
  const out = new Map<string, OrderPlanTerms>()
  if (tenantIds.length === 0) return out

  const [ratesRes, assignRes, plansRes] = await Promise.all([
    supabase.from("order_billing_rates").select("tenant_id, monthly_fee, included_orders, per_order_fee, currency").eq("is_active", true),
    supabase.from("tenant_product_plans").select("tenant_id, plan_key").eq("module_key", ORDER_MODULE_KEY).in("tenant_id", tenantIds),
    supabase.from("product_plans").select("key, name, monthly_fee, included_units, per_unit_fee, included_staff, included_addons, currency").eq("module_key", ORDER_MODULE_KEY),
  ])
  if (ratesRes.error) throw new Error(`Failed to load order rates: ${ratesRes.error.message}`)
  if (assignRes.error) throw new Error(`Failed to load order plan assignments: ${assignRes.error.message}`)
  if (plansRes.error) throw new Error(`Failed to load order plans: ${plansRes.error.message}`)

  const rates = (ratesRes.data ?? []) as Array<{ tenant_id: string | null; monthly_fee: number | string; included_orders: number; per_order_fee: number | string; currency: string }>
  const plans = new Map((plansRes.data ?? []).map((p: any) => [p.key as string, p]))
  const assigned = new Map((assignRes.data ?? []).map((a: any) => [a.tenant_id as string, a.plan_key as string]))

  for (const tenantId of tenantIds) {
    const plan = plans.get(assigned.get(tenantId) ?? "")
    if (plan) {
      out.set(tenantId, {
        planKey: plan.key,
        planName: plan.name,
        monthlyFeeCents: toCents(plan.monthly_fee),
        includedOrders: Number(plan.included_units) || 0,
        perOrderCents: toCents(plan.per_unit_fee),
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
      monthlyFeeCents: toCents(rate.monthly_fee),
      includedOrders: rate.included_orders,
      perOrderCents: toCents(rate.per_order_fee),
      includedStaff: 0,
      includedAddons: [],
      currency: rate.currency ?? "ZAR",
    })
  }
  return out
}
