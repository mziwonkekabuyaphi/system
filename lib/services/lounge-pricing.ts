// lib/services/lounge-pricing.ts
/**
 * Public Lounge pricing for the marketing pages (/lounge and /lounge/pricing).
 *
 * The numbers come from the same table the invoice job and the shop's Billing panel use (lounge_billing_plans,
 * edited at Platform > Lounge), so the website can never disagree with what a venue is actually billed. Server-only.
 * Never throws: if the database can't be read the pages show the plans below, which match the starting prices
 * in the lounge billing plans migration.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { LOUNGE_PLAN_COLUMNS, rowToLoungePlan, type LoungePlan } from "./product-billing"

/** Used only when the database can't be read. */
export const LOUNGE_PLANS_FALLBACK: LoungePlan[] = [
  { key: "starter", name: "Starter", description: "", priceCents: 0, includedStaff: 3, extraStaffPriceCents: 3000, includedMembers: 50, memberOverageCents: 500, includedAddons: [], currency: "ZAR", sortOrder: 10, isActive: true },
  { key: "standard", name: "Standard", description: "", priceCents: 59900, includedStaff: 8, extraStaffPriceCents: 3000, includedMembers: 300, memberOverageCents: 300, includedAddons: ["lounge_tv_floor"], currency: "ZAR", sortOrder: 20, isActive: true },
  { key: "club", name: "Club", description: "", priceCents: 129900, includedStaff: 20, extraStaffPriceCents: 2500, includedMembers: 1000, memberOverageCents: 200, includedAddons: ["lounge_tv_floor", "lounge_tv_door"], currency: "ZAR", sortOrder: 30, isActive: true },
]

export async function getLoungePublicPlans(): Promise<LoungePlan[]> {
  try {
    const db = getSupabaseServerClient()
    if (!db) return LOUNGE_PLANS_FALLBACK
    const { data, error } = await db.from("lounge_billing_plans").select(LOUNGE_PLAN_COLUMNS).eq("is_active", true).order("sort_order", { ascending: true })
    if (error || !data || data.length === 0) return LOUNGE_PLANS_FALLBACK
    return data.map(rowToLoungePlan)
  } catch {
    return LOUNGE_PLANS_FALLBACK
  }
}

/** "R599", "R30", "R12.50": cents to a rand amount, whole rands without ".00". */
export function randsFromCents(cents: number, currency = "ZAR"): string {
  const amount = cents / 100
  const symbol = currency === "ZAR" ? "R" : `${currency} `
  return Number.isInteger(amount) ? `${symbol}${amount.toLocaleString("en-ZA")}`.replace(/\u00a0/g, " ") : `${symbol}${amount.toFixed(2)}`
}
