// lib/site/delivery.ts
//
// The "check your delivery fee" box on the Orders page. Pure maths over the shop's own delivery areas (name, fee, free-over amount)
// and minimum order, the same numbers the bot uses, so the page can't promise a different fee than the order will carry.

export interface AreaFee { name: string; fee: number; freeOver: number | null }
export interface FeeQuote {
  /** What delivery costs for this basket. */
  fee: number
  free: boolean
  /** How much more to spend to unlock free delivery, or the free-over amount when no basket total was entered. null = no free-delivery rule. */
  toFree: number | null
  /** How far below the shop's minimum order the basket is, or null. */
  belowMinimum: number | null
}

const money2 = (n: number) => Math.round(n * 100) / 100

/** `total` <= 0 (or not a number) means the customer hasn't entered a basket yet. */
export function deliveryQuote(area: AreaFee, total: number, minOrder: number | null): FeeQuote {
  const basket = Number.isFinite(total) && total > 0 ? total : 0
  const unlocked = area.freeOver !== null && basket >= area.freeOver
  const free = area.fee <= 0 || unlocked
  return {
    fee: free ? 0 : money2(area.fee),
    free,
    toFree: free || area.freeOver === null ? null : money2(Math.max(0, area.freeOver - basket)),
    belowMinimum: minOrder !== null && minOrder > 0 && basket > 0 && basket < minOrder ? money2(minOrder - basket) : null,
  }
}

/** Areas whose name contains what the customer typed (case and punctuation ignored). Empty text matches nothing. */
export function matchAreas<T extends { name: string }>(areas: readonly T[], typed: string): T[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  const q = norm(typed)
  if (!q) return []
  return areas.filter((a) => norm(a.name).includes(q))
}
