// Timed tiers (early bird etc.). Pure, so the bot, website and admin agree. The database enforces the same rule.
export interface SalesWindow {
  sales_starts_at?: string | null
  sales_ends_at?: string | null
}

export function isOnSaleNow(t: SalesWindow, now: number = Date.now()): boolean {
  if (t.sales_starts_at && now < Date.parse(t.sales_starts_at)) return false
  if (t.sales_ends_at && now >= Date.parse(t.sales_ends_at)) return false
  return true
}
