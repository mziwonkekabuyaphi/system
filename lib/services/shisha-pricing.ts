// lib/services/shisha-pricing.ts
/**
 * Public Shisha pricing for the marketing pages (/shisha and /shisha/pricing).
 *
 * The numbers come from the same tables the admin Billing panel and the invoice job use
 * (shisha_billing_rates and staff_billing_rates, the platform-wide rows where tenant_id is null, and shisha_plans),
 * so the website can never disagree with what a lounge is actually billed. Change a rate in
 * Platform > Pricing and this page follows within the pages' revalidate window.
 *
 * Server-only (service-role client). Never throws: if the database can't be read, the pages
 * show the last known rates below and say nothing alarming.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { SHISHA_PLAN_COLUMNS, rowToShishaPlan, type ShishaPlan } from "@/lib/services/product-billing"

export interface ShishaPublicRates {
  sessionFee: number
  refillFee: number
  /** Per active staff member per month (the "staff" module rate; Shisha shops pay per head). */
  staffFee: number
  currency: string
}

/** Used only when the database can't be read. Matches the rates configured at the time of writing. */
export const SHISHA_RATES_FALLBACK: ShishaPublicRates = { sessionFee: 10, refillFee: 10, staffFee: 30, currency: "ZAR" }

export async function getShishaPublicRates(): Promise<ShishaPublicRates> {
  try {
    const db = getSupabaseServerClient()
    const [shisha, staff] = await Promise.all([
      db
        .from("shisha_billing_rates")
        .select("session_fee, refill_fee, currency")
        .is("tenant_id", null)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle(),
      db
        .from("staff_billing_rates")
        .select("fee_per_staff")
        .is("tenant_id", null)
        .eq("is_active", true)
        .eq("module_key", "staff")
        .limit(1)
        .maybeSingle(),
    ])
    const s = shisha.data as { session_fee: number | string; refill_fee: number | string; currency?: string } | null
    if (shisha.error || !s) return SHISHA_RATES_FALLBACK
    const num = (v: unknown, fb: number) => (Number.isFinite(Number(v)) ? Number(v) : fb)
    return {
      sessionFee: num(s.session_fee, SHISHA_RATES_FALLBACK.sessionFee),
      refillFee: num(s.refill_fee, SHISHA_RATES_FALLBACK.refillFee),
      staffFee: num((staff.data as { fee_per_staff?: number | string } | null)?.fee_per_staff, SHISHA_RATES_FALLBACK.staffFee),
      currency: s.currency || "ZAR",
    }
  } catch {
    return SHISHA_RATES_FALLBACK
  }
}

/**
 * The Shisha plans a lounge can choose from: every switched-on row of shisha_plans (the table invoices are
 * calculated from), cheapest first. Pay as you go is one of them (isPayAsYouGo); its rates are the per-session and
 * per-refill fees above. Returns [] if the database can't be read, and the pages then show pay as you go only.
 */
export async function getShishaPublicPlans(): Promise<ShishaPlan[]> {
  try {
    const db = getSupabaseServerClient()
    const { data, error } = await db.from("shisha_plans").select(SHISHA_PLAN_COLUMNS).eq("is_active", true).order("sort_order", { ascending: true })
    if (error || !data) return []
    return (data as unknown[]).map(rowToShishaPlan)
  } catch {
    return []
  }
}

/** "R10", "R12.50" — whole rands without ".00". */
export function formatRate(amount: number, currency = "ZAR"): string {
  const symbol = currency === "ZAR" ? "R" : `${currency} `
  return Number.isInteger(amount) ? `${symbol}${amount.toLocaleString("en-ZA")}`.replace(/\u00a0/g, " ") : `${symbol}${amount.toFixed(2)}`
}
