// lib/services/event-pricing.ts
/**
 * The editions shown on the public Events pages, read from the same table licences are issued from
 * (event_licence_editions, edited at Platform > Licences). Never throws: if the table can't be read, the pages show
 * the fallback below, which matches the editions the migration creates. Server only.
 */

import { loadEditions, type LicenceEdition } from "@/lib/services/event-licence"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

const fallback = (key: string, name: string, annualPriceCents: number, maxGateDevices: number, maxStaff: number, features: string[], sortOrder: number): LicenceEdition => ({
  key, name, annualPriceCents, currency: "ZAR", maxGateDevices, maxStaff, features, sortOrder, isActive: true,
})

const ALL = ["box_office", "vvip", "reserved_seating", "multi_day"]

export const EDITIONS_FALLBACK: LicenceEdition[] = [
  fallback("essentials", "Essentials", 590000, 2, 5, [], 1),
  fallback("professional", "Professional", 1190000, 6, 15, ALL, 2),
  fallback("enterprise", "Enterprise", 2400000, 20, 100, ALL, 3),
]

export async function getPublicEditions(): Promise<LicenceEdition[]> {
  try {
    const db = getSupabaseServerClient()
    if (!db) return EDITIONS_FALLBACK
    const editions = await loadEditions(db, { activeOnly: true })
    return editions.length ? editions : EDITIONS_FALLBACK
  } catch {
    return EDITIONS_FALLBACK
  }
}

/** "R5,900": cents to a rand amount, whole rands without ".00". */
export function randsFromCents(c: number, currency = "ZAR"): string {
  const amount = c / 100
  const symbol = currency === "ZAR" ? "R" : `${currency} `
  return Number.isInteger(amount) ? `${symbol}${amount.toLocaleString("en-ZA")}`.replace(/\u00a0/g, " ") : `${symbol}${amount.toFixed(2)}`
}
