// lib/services/store-pricing.ts
/**
 * Public pricing for the WhatsApp Online Store marketing pages (/store and /store/pricing).
 *
 * Every number comes from the same tables the invoice job and the shop's Billing panel use, so the website can
 * never disagree with a real bill:
 *   - Standard  = order_billing_rates (platform default row): monthly fee, orders included, fee per extra order
 *   - Plus, Pro = product_plans (module_key 'orders'): monthly fee, orders included, price per extra order,
 *                 staff included, and which add-ons the plan gives away
 *   - Add-on    = addon_billing_rates (platform default row): Stock take, a flat monthly fee
 * Barcode and label printing exists as an add-on in billing but is not live in the product yet, so it is not priced here.
 * Server-only. Never throws: if the database can't be read the pages show the fallback below, which matches the rates
 * in place when this was written.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"

export interface StorePublicPlan {
  key: "standard" | string
  name: string
  monthlyFeeCents: number
  includedOrders: number
  perOrderCents: number
  includedStaff: number
  /** Add-on keys this plan gives away (stock_take, barcode_labels). */
  includedAddons: string[]
}

export interface StorePublicPricing {
  plans: StorePublicPlan[]
  /** Stock take add-on, cents a month. */
  stockTakeCents: number
  currency: string
}

export const STORE_PRICING_FALLBACK: StorePublicPricing = {
  plans: [
    { key: "standard", name: "Standard", monthlyFeeCents: 19900, includedOrders: 200, perOrderCents: 100, includedStaff: 0, includedAddons: [] },
    { key: "plus", name: "Plus", monthlyFeeCents: 49900, includedOrders: 800, perOrderCents: 75, includedStaff: 5, includedAddons: [] },
    { key: "pro", name: "Pro", monthlyFeeCents: 99900, includedOrders: 2500, perOrderCents: 50, includedStaff: 10, includedAddons: ["stock_take", "barcode_labels"] },
  ],
  stockTakeCents: 4900,
  currency: "ZAR",
}

const cents = (rands: unknown): number => Math.round(Number(rands) * 100) || 0

export async function getStorePublicPricing(): Promise<StorePublicPricing> {
  try {
    const db = getSupabaseServerClient()
    if (!db) return STORE_PRICING_FALLBACK
    const [rateRes, plansRes, addonRes] = await Promise.all([
      db.from("order_billing_rates").select("monthly_fee, included_orders, per_order_fee, currency").is("tenant_id", null).eq("is_active", true).limit(1).maybeSingle(),
      db.from("product_plans").select("key, name, monthly_fee, included_units, per_unit_fee, included_staff, included_addons, sort_order").eq("module_key", "orders").eq("is_active", true).order("sort_order", { ascending: true }),
      db.from("addon_billing_rates").select("module_key, monthly_fee").is("tenant_id", null).eq("is_active", true).eq("module_key", "stock_take"),
    ])
    if (rateRes.error || !rateRes.data || plansRes.error || addonRes.error) return STORE_PRICING_FALLBACK

    const r = rateRes.data as { monthly_fee: number | string; included_orders: number; per_order_fee: number | string; currency: string }
    const standard: StorePublicPlan = {
      key: "standard", name: "Standard", monthlyFeeCents: cents(r.monthly_fee), includedOrders: Number(r.included_orders) || 0, perOrderCents: cents(r.per_order_fee), includedStaff: 0, includedAddons: [],
    }
    const paid: StorePublicPlan[] = (plansRes.data ?? []).map((p: any) => ({
      key: p.key as string,
      name: p.name as string,
      monthlyFeeCents: cents(p.monthly_fee),
      includedOrders: Number(p.included_units) || 0,
      perOrderCents: cents(p.per_unit_fee),
      includedStaff: Number(p.included_staff) || 0,
      includedAddons: (p.included_addons ?? []) as string[],
    }))
    const stock = (addonRes.data ?? [])[0] as { monthly_fee: number | string } | undefined
    return { plans: [standard, ...paid], stockTakeCents: stock ? cents(stock.monthly_fee) : STORE_PRICING_FALLBACK.stockTakeCents, currency: r.currency ?? "ZAR" }
  } catch {
    return STORE_PRICING_FALLBACK
  }
}

export interface StoreMonthEstimate {
  baseFeeCents: number
  overageOrders: number
  overageCents: number
  stockTakeCents: number
  totalCents: number
}

/** The same arithmetic as the Orders invoice (generateOrderInvoices): the plan's monthly fee, plus orders over the
 *  included amount at the plan's rate, plus the Stock take add-on unless the plan gives it away. Staff are billed
 *  separately and aren't included here. */
export function estimateStoreMonth(plan: StorePublicPlan, pricing: Pick<StorePublicPricing, "stockTakeCents">, orders: number, stockTake: boolean): StoreMonthEstimate {
  const overageOrders = Math.max(orders - plan.includedOrders, 0)
  const overageCents = overageOrders * plan.perOrderCents
  const stock = stockTake && !plan.includedAddons.includes("stock_take") ? pricing.stockTakeCents : 0
  return { baseFeeCents: plan.monthlyFeeCents, overageOrders, overageCents, stockTakeCents: stock, totalCents: plan.monthlyFeeCents + overageCents + stock }
}

/** "R199", "R0.75": cents to a rand amount, whole rands without ".00". */
export function randsFromCents(c: number, currency = "ZAR"): string {
  const amount = c / 100
  const symbol = currency === "ZAR" ? "R" : `${currency} `
  return Number.isInteger(amount) ? `${symbol}${amount.toLocaleString("en-ZA")}`.replace(/\u00a0/g, " ") : `${symbol}${amount.toFixed(2)}`
}
