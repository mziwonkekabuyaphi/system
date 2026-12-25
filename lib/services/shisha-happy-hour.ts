// lib/services/shisha-happy-hour.ts
/**
 * Happy hour pricing for Shisha: "% off on chosen days and times" (shisha_price_rules).
 *
 * ONE place decides the price, so the WhatsApp quote, the counter, the online payment link and the TV all
 * agree. The pure functions at the top have no server imports (the screens use them too); the functions
 * at the bottom read the database.
 *
 * Rules, in plain words:
 *   - A rule lists the days it starts on (0 = Sunday ... 6 = Saturday), a start and an end time in SHOP time, a
 *     percent off, and either every flavour or only chosen flavours.
 *   - A window that runs past midnight (22:00 to 02:00) belongs to the day it STARTED on: ticking Friday means
 *     it runs until 02:00 on Saturday.
 *   - If two rules apply at once, the bigger discount wins (they never stack).
 *   - Only the session price is discounted. Refills keep their normal price.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { safeTimezone } from "@/app/admin/tz"

export interface PriceRule {
  id: string
  name: string
  isActive: boolean
  /** 0 = Sunday ... 6 = Saturday (the day the window starts on) */
  days: number[]
  /** Minutes since midnight, shop time */
  startMinute: number
  /** 1-1440. <= startMinute means the window runs past midnight. */
  endMinute: number
  percentOff: number
  /** null = every flavour */
  productIds: string[] | null
}

export const PRICE_RULE_COLUMNS = "id, name, is_active, days, start_minute, end_minute, percent_off, product_ids"

export function rowToPriceRule(row: Record<string, unknown>): PriceRule {
  const days = Array.isArray(row.days) ? (row.days as unknown[]).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : []
  const ids = Array.isArray(row.product_ids) ? (row.product_ids as unknown[]).filter((v): v is string => typeof v === "string") : null
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    isActive: row.is_active !== false,
    days,
    startMinute: Number(row.start_minute),
    endMinute: Number(row.end_minute),
    percentOff: Number(row.percent_off),
    productIds: ids && ids.length > 0 ? ids : null,
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100

/** Price after a percent discount, to the cent. */
export function discountedPrice(price: number, percentOff: number): number {
  return round2((price * (100 - percentOff)) / 100)
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** The shop's wall clock at an instant: weekday (0 = Sunday), minutes since midnight and seconds into that minute. */
export function wallClock(at: Date, timezone: string): { dow: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  return {
    dow: WEEKDAYS[get("weekday")] ?? 0,
    minute: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
    second: Number(get("second")) || 0,
  }
}

/** Is this rule's window open right now? */
export function ruleActiveAt(rule: PriceRule, at: Date, timezone: string): boolean {
  if (!rule.isActive || rule.days.length === 0) return false
  const { dow, minute } = wallClock(at, timezone)
  if (rule.endMinute > rule.startMinute) {
    return rule.days.includes(dow) && minute >= rule.startMinute && minute < rule.endMinute
  }
  // Past midnight: the evening part counts for the day it started, the early-morning part for the day before.
  const yesterday = (dow + 6) % 7
  return (rule.days.includes(dow) && minute >= rule.startMinute) || (rule.days.includes(yesterday) && minute < rule.endMinute)
}

/** Whole seconds until an open window closes. */
export function secondsUntilEnd(rule: PriceRule, at: Date, timezone: string): number {
  const { minute, second } = wallClock(at, timezone)
  const nowSec = minute * 60 + second
  const endSec = rule.endMinute * 60
  const startSec = rule.startMinute * 60
  if (rule.endMinute > rule.startMinute) return Math.max(endSec - nowSec, 0)
  return nowSec >= startSec ? 86_400 - nowSec + endSec : Math.max(endSec - nowSec, 0)
}

/** The biggest discount that applies to this flavour now, or null. `productId` null = "any flavour" (used for the banner). */
export function bestRuleFor(rules: PriceRule[], productId: string | null, at: Date, timezone: string): PriceRule | null {
  let best: PriceRule | null = null
  for (const r of rules) {
    if (!ruleActiveAt(r, at, timezone)) continue
    if (productId !== null && r.productIds !== null && !r.productIds.includes(productId)) continue
    if (!best || r.percentOff > best.percentOff) best = r
  }
  return best
}

/** Price shown / charged for a flavour at a moment. */
export interface PriceQuote {
  /** What the customer pays. */
  price: number
  /** The normal price. */
  listPrice: number
  /** Money knocked off (0 when no rule applies). */
  discount: number
  rule: PriceRule | null
}

export function quoteFromRules(rules: PriceRule[], productId: string, listPrice: number, at: Date, timezone: string): PriceQuote {
  const rule = bestRuleFor(rules, productId, at, timezone)
  if (!rule) return { price: round2(listPrice), listPrice: round2(listPrice), discount: 0, rule: null }
  const price = discountedPrice(listPrice, rule.percentOff)
  return { price, listPrice: round2(listPrice), discount: round2(listPrice - price), rule }
}

// ---------------------------------------------------------------------------
// Database reads (service-role client: every query filters by tenant_id)
// ---------------------------------------------------------------------------

/** Active, non-archived rules of one shop. Never throws: if the rules can't be read the normal price applies. */
export async function loadPriceRules(db: SupabaseClient, tenantId: string): Promise<PriceRule[]> {
  try {
    const { data, error } = await db
      .from("shisha_price_rules")
      .select(PRICE_RULE_COLUMNS)
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .is("archived_at", null)
    if (error) throw new Error(error.message)
    return ((data ?? []) as Array<Record<string, unknown>>).map(rowToPriceRule)
  } catch (err) {
    console.error("[shisha] couldn't read price rules, using normal prices", {
      tenantId,
      error: err instanceof Error ? err.message : String(err),
    })
    return []
  }
}

export async function loadShopTimezone(db: SupabaseClient, tenantId: string): Promise<string> {
  const { data } = await db.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle()
  return safeTimezone((data as { timezone?: string | null } | null)?.timezone)
}

/** One flavour's price at a moment (default: now). Two small reads; use quoteFromRules when pricing many. */
export async function quoteFlavourPrice(
  db: SupabaseClient,
  tenantId: string,
  productId: string,
  listPrice: number,
  at: Date = new Date(),
): Promise<PriceQuote> {
  const [rules, timezone] = await Promise.all([loadPriceRules(db, tenantId), loadShopTimezone(db, tenantId)])
  return quoteFromRules(rules, productId, listPrice, at, timezone)
}

/** What a screen needs to show the "happy hour on" banner. */
export interface HappyHourBanner {
  name: string
  percentOff: number
  /** ISO time the window closes (the screen counts down to it). */
  endsAt: string
  /** false = only some flavours are discounted. */
  allFlavours: boolean
  /** Flavours it covers when allFlavours is false. */
  productIds: string[]
}

export function bannerFromRules(rules: PriceRule[], at: Date, timezone: string): HappyHourBanner | null {
  const rule = bestRuleFor(rules, null, at, timezone)
  if (!rule) return null
  return {
    name: rule.name,
    percentOff: rule.percentOff,
    endsAt: new Date(at.getTime() + secondsUntilEnd(rule, at, timezone) * 1000).toISOString(),
    allFlavours: rule.productIds === null,
    productIds: rule.productIds ?? [],
  }
}
