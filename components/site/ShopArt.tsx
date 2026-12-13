// components/site/ShopArt.tsx
//
// Simple drawings for products that have no photo yet, so the shop never shows an empty box. Picked from the product's
// name and category; a real photo (Orders > Products) always replaces it. Brand-free on purpose.

export type ArtKind = "bottle" | "can" | "glass" | "wings" | "chips" | "roll" | "toast" | "burger" | "bag"

const RULES: [RegExp, ArtKind][] = [
  [/burger/i, "burger"],
  [/wing|chicken|drumstick/i, "wings"],
  [/sandwich|toast/i, "toast"],
  [/roll|hot ?dog|wors|wrap/i, "roll"],
  [/chips|fries/i, "chips"],
  [/single|tot\b|shot|whisk|vodka|gin\b|brandy|cognac|juice|cocktail|shake|smoothie/i, "glass"],
  [/lager|beer|cider|wine|water|\b(330|340|355|440|500|750) ?ml\b/i, "bottle"],
  [/cola|coke|sprite|fanta|soda|energy|red bull|can\b|\b(250|300) ?ml\b/i, "can"],
]

export function artFor(name: string, category: string): ArtKind {
  for (const [re, kind] of RULES) if (re.test(name)) return kind
  for (const [re, kind] of RULES) if (re.test(category)) return kind
  return "bag"
}

const INKS = ["#8A4B12", "#7A1F1F", "#1F6B3A", "#27477A", "#C2741A", "#5B2C6F"]
const inkFor = (name: string) => INKS[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % INKS.length]

export function ShopArt({ kind, name }: { kind: ArtKind; name: string }) {
  const ink = inkFor(name)
  return (
    <svg width="120" height="128" viewBox="0 0 120 128" aria-hidden="true">
      {kind === "bottle" && (<><path d="M50 8h20v28c10 8 14 16 14 28v52a6 6 0 0 1-6 6H42a6 6 0 0 1-6-6V64c0-12 4-20 14-28z" fill={ink} /><rect x="50" y="4" width="20" height="8" rx="2" fill="#12201B" /><rect x="36" y="72" width="48" height="28" fill="#F3F5EE" /></>)}
      {kind === "can" && (<><rect x="34" y="14" width="52" height="104" rx="10" fill={ink} /><rect x="40" y="10" width="40" height="8" rx="3" fill="#8A9A92" /><path d="M34 62c18-14 34 14 52 0v22c-18 14-34-14-52 0z" fill="#F3F5EE" /></>)}
      {kind === "glass" && (<><path d="M28 42h64l-8 70a6 6 0 0 1-6 5H42a6 6 0 0 1-6-5z" fill="#FFFFFF" stroke="#12201B" strokeWidth="3" /><path d="M34 76h52l-5 34H39z" fill={ink} /><rect x="50" y="64" width="24" height="24" rx="4" fill="#F3F5EE" opacity="0.8" transform="rotate(14 62 76)" /></>)}
      {kind === "wings" && (<><ellipse cx="60" cy="80" rx="54" ry="32" fill="#FFFFFF" /><ellipse cx="42" cy="72" rx="20" ry="13" fill="#B4531F" transform="rotate(-25 42 72)" /><ellipse cx="76" cy="70" rx="20" ry="13" fill="#C8662A" transform="rotate(20 76 70)" /><ellipse cx="60" cy="90" rx="22" ry="13" fill="#9C4318" /></>)}
      {kind === "chips" && (<><path d="M36 62l4-40 10 2-2 40zM52 60V14h11v46zM68 62l6-44 10 2-6 44z" fill="#F2B632" /><path d="M28 56h64l-10 60H38z" fill="#C2410C" /></>)}
      {kind === "roll" && (<><rect x="8" y="62" width="104" height="36" rx="18" fill="#E0A458" /><rect x="4" y="50" width="112" height="22" rx="11" fill="#8C3B1B" /><path d="M18 58l12 6 12-6 12 6 12-6 12 6 12-6 12 6" stroke="#F2D06B" strokeWidth="4" fill="none" /></>)}
      {kind === "toast" && (<><path d="M14 100L60 30l46 70z" fill="#D58B3A" /><path d="M26 92l34-50 34 50z" fill="#F6D47A" /><rect x="14" y="98" width="92" height="10" rx="5" fill="#A8641F" /></>)}
      {kind === "burger" && (<><path d="M18 58c0-22 18-34 42-34s42 12 42 34z" fill="#E0A458" /><rect x="14" y="62" width="92" height="10" rx="5" fill="#4E8A3A" /><rect x="18" y="74" width="84" height="18" rx="9" fill="#6E3418" /><path d="M18 96h84c0 12-8 16-18 16H36c-10 0-18-4-18-16z" fill="#E0A458" /></>)}
      {kind === "bag" && (<><path d="M28 42h64l6 76H22z" fill={ink} /><path d="M44 52V34a16 16 0 0 1 32 0v18" stroke="#12201B" strokeWidth="5" fill="none" /></>)}
    </svg>
  )
}
