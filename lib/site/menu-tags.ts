// lib/site/menu-tags.ts
//
// Badges ("Best seller"), dietary tags (Vegan, Halaal...) and allergen information for the WhatsApp Orders menu.
// The products table has no column for any of these, so the OWNER writes them in Settings > Website. Because allergen information
// is a safety matter, the filter is built to fail safe:
//   - a dish only counts as "free of" an allergen if the owner has listed its allergens at all. A dish with NO allergen details
//     (unlisted) is hidden whenever a customer asks to avoid something, and the page says how many were hidden for that reason;
//   - only major allergens the owner ticked are ever shown ("Contains: Milk, Eggs"); we never invent "free from" claims;
//   - the page always carries a reminder to tell the restaurant about allergies when ordering.
// Pure functions: the server draws the labels, the browser's filter bar uses the same `itemVisible`.

export const BADGES = [
  { id: "bestseller", label: "Best seller" },
  { id: "popular", label: "Customer favourite" },
  { id: "new", label: "New" },
  { id: "chef", label: "Chef’s pick" },
] as const
export type BadgeId = (typeof BADGES)[number]["id"]
export const isBadgeId = (v: unknown): v is BadgeId => BADGES.some((b) => b.id === v)

export const DIET_TAGS = [
  { id: "vegan", label: "Vegan" },
  { id: "vegetarian", label: "Vegetarian" },
  { id: "halaal", label: "Halaal" },
  { id: "spicy", label: "Spicy" },
] as const
export type DietId = (typeof DIET_TAGS)[number]["id"]
export const isDietId = (v: unknown): v is DietId => DIET_TAGS.some((d) => d.id === v)

/** The major allergens South African food labelling asks for, in plain words. */
export const ALLERGENS = [
  { id: "gluten", label: "Gluten" },
  { id: "crustaceans", label: "Shellfish" },
  { id: "eggs", label: "Eggs" },
  { id: "fish", label: "Fish" },
  { id: "peanuts", label: "Peanuts" },
  { id: "soy", label: "Soy" },
  { id: "milk", label: "Milk" },
  { id: "treenuts", label: "Tree nuts" },
  { id: "sesame", label: "Sesame" },
] as const
export type AllergenId = (typeof ALLERGENS)[number]["id"]
export const isAllergenId = (v: unknown): v is AllergenId => ALLERGENS.some((a) => a.id === v)

export const MAX_MENU_TAGS = 300

export interface SiteMenuTag {
  productId: string
  badge: BadgeId | ""
  diet: DietId[]
  /** null = the owner hasn't listed this dish's allergens (unknown). [] = listed, and none of the major allergens are in it. */
  allergens: AllergenId[] | null
}

export const ALLERGEN_REMINDER = "Allergen details are written by the restaurant and can change. Please tell us about any allergy when you order."

export interface ItemFacts { diet: DietId[]; allergens: AllergenId[] | null }
export interface FilterState { diet: DietId[]; avoid: AllergenId[] }

/** Does an item pass the customer's filters? Vegan counts as vegetarian. Unlisted allergens never pass an "avoid" filter. */
export function itemVisible(item: ItemFacts, f: FilterState): boolean {
  for (const d of f.diet) {
    const has = item.diet.includes(d) || (d === "vegetarian" && item.diet.includes("vegan"))
    if (!has) return false
  }
  if (f.avoid.length > 0) {
    if (item.allergens === null) return false
    if (item.allergens.some((a) => f.avoid.includes(a))) return false
  }
  return true
}

/** How many items are hidden ONLY because their allergens were never listed (they'd otherwise pass the filter). */
export function hiddenAsUnlisted(items: readonly ItemFacts[], f: FilterState): number {
  if (f.avoid.length === 0) return 0
  return items.filter((i) => i.allergens === null && itemVisible({ ...i, allergens: [] }, f)).length
}

/** "Contains: Milk, Eggs", "Allergens listed: none of the major ones", or "" when the owner hasn't listed them. */
export function allergenLine(allergens: AllergenId[] | null): string {
  if (allergens === null) return ""
  if (allergens.length === 0) return "No major allergens listed"
  return `Contains: ${ALLERGENS.filter((a) => allergens.includes(a.id)).map((a) => a.label).join(", ")}`
}

/** The data-* strings the server writes on each menu row and the filter bar reads back. "?" = unlisted, "-" = listed, none. */
export function encodeFacts(f: ItemFacts): { diet: string; allergens: string } {
  return { diet: f.diet.join(","), allergens: f.allergens === null ? "?" : f.allergens.length === 0 ? "-" : f.allergens.join(",") }
}
export function decodeFacts(diet: string | null, allergens: string | null): ItemFacts {
  return {
    diet: (diet ?? "").split(",").filter(isDietId),
    allergens: allergens === "?" || allergens === null ? null : allergens === "-" ? [] : allergens.split(",").filter(isAllergenId),
  }
}
