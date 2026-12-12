// lib/site/meals.ts
//
// Meal deals ("Burger + Fries + Cola") for the Orders page: a named set of the shop's own products with quantities. A deal has NO
// price of its own: the order system charges each product's price, so the page shows exactly their sum (a saving can go in the
// description). A deal is shown only while every product in it is on the menu, so the page never offers half a meal.

/**
 * What "Order again" sends. The ordering assistant reads it as a repeat-order request ("repeat" is one of its keywords) and finds the
 * customer's last order from their phone number. tools/site-render-check/test-orders-slots.ts checks THIS constant against the
 * assistant's own parser, so changing it here can't silently stop it working.
 */
export const REORDER_MESSAGE = "Repeat my last order"

export const MAX_MEALS = 4
export const MEAL_MIN_LINES = 2
export const MEAL_MAX_LINES = 6
export const MEAL_MAX_QTY = 5

export interface SiteMealLine { productId: string; qty: number }
export interface SiteMealDeal {
  /** Which place it holds (1 to MAX_MEALS). Stays the same when another deal is removed. */
  slot: number
  name: string
  description: string
  items: SiteMealLine[]
}

export interface MealProduct { id: string; name: string; price: number }
export interface ResolvedMeal { deal: SiteMealDeal; lines: { id: string; name: string; price: number; qty: number }[]; total: number }

export function resolveMeal(deal: SiteMealDeal, menu: readonly MealProduct[]): ResolvedMeal | null {
  if (!deal.name || deal.items.length < MEAL_MIN_LINES) return null
  const lines: ResolvedMeal["lines"] = []
  for (const it of deal.items) {
    const p = menu.find((m) => m.id === it.productId)
    if (!p) return null // an item sold out or removed: don't offer half a meal
    lines.push({ id: p.id, name: p.name, price: p.price, qty: Math.min(MEAL_MAX_QTY, Math.max(1, Math.round(it.qty))) })
  }
  return { deal, lines, total: Math.round(lines.reduce((n, l) => n + l.price * l.qty, 0) * 100) / 100 }
}

/** The WhatsApp message for ordering a deal: the bot and the shop both see exactly which items and how many. */
export function mealMessage(shopName: string, r: ResolvedMeal): string {
  return `Hi ${shopName}, I'd like the ${r.deal.name}: ${r.lines.map((l) => `${l.qty}x ${l.name}`).join(", ")}.`
}
