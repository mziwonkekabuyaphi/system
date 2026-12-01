// lib/site/flavours.ts
//
// Sorts a lounge's flavour names into a few easy "moods" (Fruity, Minty & icy ...) by looking for
// keywords in the name, so customers can filter a long menu without the owner tagging anything.
// A flavour can sit in several moods ("Watermelon Mint" = Fruity + Minty & icy) and a name that
// matches nothing simply shows under "All". Pure functions: safe on the server and in the browser.

export interface Mood { id: string; label: string; words: string[] }

export const MOODS: Mood[] = [
  { id: "fruity", label: "Fruity", words: ["apple", "grape", "peach", "mango", "melon", "watermelon", "pear", "plum", "cherry", "apricot", "guava", "fig", "banana", "pineapple", "kiwi", "papaya", "passion", "lychee", "pomegranate", "fruit", "tropical", "coconut"] },
  { id: "berry", label: "Berry", words: ["berry", "berries", "strawberry", "blueberry", "raspberry", "blackberry", "cranberry", "blackcurrant", "currant"] },
  { id: "citrus", label: "Citrus", words: ["lemon", "lime", "orange", "grapefruit", "citrus", "tangerine", "naartjie", "mandarin", "bergamot", "lemonade"] },
  { id: "minty", label: "Minty & icy", words: ["mint", "menthol", "ice", "icy", "frost", "cool", "polar", "arctic", "freeze", "chill", "eucalyptus", "spearmint", "peppermint"] },
  { id: "sweet", label: "Sweet & creamy", words: ["vanilla", "cream", "caramel", "chocolate", "candy", "toffee", "honey", "marshmallow", "cake", "cookie", "gum", "bubble", "custard", "milk", "butterscotch", "sweet", "dessert", "cotton"] },
  { id: "spiced", label: "Spiced & floral", words: ["rose", "jasmine", "cinnamon", "cardamom", "chai", "spice", "ginger", "clove", "coffee", "tea", "lavender", "flower", "floral", "anise", "liquorice", "licorice", "tobacco", "double apple"] },
]

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")

/** Mood ids this flavour name belongs to (may be empty). */
export function moodsFor(name: string): string[] {
  const n = ` ${norm(name)} `
  return MOODS.filter((m) => m.words.some((w) => n.includes(w))).map((m) => m.id)
}
