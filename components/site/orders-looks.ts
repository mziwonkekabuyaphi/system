// components/site/orders-looks.ts
//
// The looks of the WhatsApp Orders shop, as data. OrdersTemplate and the cart read these colours and shapes, so a new look
// is one entry here (plus its id in lib/site/types.ts and its fonts in OrdersTemplate). Looks never change what the page
// says or does. Every look has its own colours except "white", which takes the shop's Branding colour (ordersLookFor).

import type { OrdersLookId } from "@/lib/site/types"
import type { Palette } from "./shared-sections"

export interface OrdersLook {
  /** Colours handed to the shared sections (reviews, FAQ, team...). */
  pal: Palette
  dark: boolean
  header: string
  onHeader: string
  headerMuted: string
  /** Big calls to action: "Start shopping", the cart bar. */
  accent: string
  onAccent: string
  /** "Add", steppers, the send button. */
  button: string
  onButton: string
  /** Picture backgrounds, one per category in turn. */
  tints: [string, string, string, string]
  /** Card corners and pill corners, in px. */
  radius: number
  pill: number
}

const pal = (bg: string, ink: string, muted: string, line: string, card: string, soft: string): Palette => ({
  bg, ink, muted, line, card, soft, kicker: muted, band: ink, onBand: bg, shadow: "none",
})

/** Black or white, whichever has the higher contrast on this colour, so any brand colour stays readable (WCAG AA). */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (lum + 0.05) / 0.05 >= 1.05 / (lum + 0.05) ? "#000000" : "#FFFFFF"
}

function cleanWhite(brand: string): OrdersLook {
  const hex = brand.length === 4 ? `#${[...brand.slice(1)].map((c) => c + c).join("")}` : brand
  const tint = (pct: number) => `color-mix(in srgb, ${hex} ${pct}%, #FFFFFF)`
  return {
    pal: pal("#FFFFFF", "#111827", "#4B5563", "#E5E7EB", "#F9FAFB", "#F3F4F6"), dark: false,
    header: "#FFFFFF", onHeader: "#111827", headerMuted: "#4B5563",
    accent: hex, onAccent: inkOn(hex), button: hex, onButton: inkOn(hex),
    tints: [tint(14), tint(9), tint(18), tint(6)], radius: 16, pill: 12,
  }
}

/** The look to draw with. `brand` is the shop's Branding colour, a #RGB or #RRGGBB hex. */
export function ordersLookFor(id: OrdersLookId, brand: string): OrdersLook {
  return id === "white" ? cleanWhite(brand) : ORDERS_LOOK_DATA[id]
}

export const ORDERS_LOOK_DATA: Record<OrdersLookId, OrdersLook> = {
  fresh: {
    pal: pal("#F3F5EE", "#12201B", "#4B5A53", "#D5DCCD", "#FFFFFF", "#E7ECE0"), dark: false,
    header: "#0F3D33", onHeader: "#F3F5EE", headerMuted: "#CFE0D6",
    accent: "#FF7A3D", onAccent: "#12201B", button: "#0F3D33", onButton: "#FFFFFF",
    tints: ["#FBE3C8", "#DCEBD3", "#EADDF0", "#D5E8F2"], radius: 20, pill: 999,
  },
  midnight: {
    pal: pal("#0E1116", "#F2F4F8", "#A9B1BF", "#2A313D", "#181D25", "#232A35"), dark: true,
    header: "#141A26", onHeader: "#F2F4F8", headerMuted: "#B7C0D0",
    accent: "#B6F24A", onAccent: "#10140A", button: "#B6F24A", onButton: "#10140A",
    tints: ["#3A2C1E", "#1F3327", "#2E2440", "#1C2F40"], radius: 18, pill: 999,
  },
  market: {
    pal: pal("#F4E9D8", "#2B1A12", "#64493A", "#D9C4A5", "#FFF9EF", "#EBDBC1"), dark: false,
    header: "#7A2418", onHeader: "#FFF6E6", headerMuted: "#F4D9C4",
    accent: "#F2B632", onAccent: "#2B1A12", button: "#2B1A12", onButton: "#FFF6E6",
    tints: ["#F2D3A0", "#D9DFB4", "#EFC3B2", "#C9DCD6"], radius: 6, pill: 6,
  },
  sorbet: {
    pal: pal("#FFF1F4", "#33122E", "#6E4A68", "#F3CFDB", "#FFFFFF", "#FCE1EA"), dark: false,
    header: "#4A1942", onHeader: "#FFF1F4", headerMuted: "#F0CBE4",
    accent: "#FF8FB1", onAccent: "#33122E", button: "#4A1942", onButton: "#FFFFFF",
    tints: ["#FFDFC2", "#D8F0DC", "#F4D6F5", "#D3E9FA"], radius: 28, pill: 999,
  },
  minimal: {
    pal: pal("#FFFFFF", "#141414", "#555555", "#E2E2E2", "#FFFFFF", "#F4F4F2"), dark: false,
    header: "#141414", onHeader: "#FFFFFF", headerMuted: "#C9C9C9",
    accent: "#FFFFFF", onAccent: "#141414", button: "#141414", onButton: "#FFFFFF",
    tints: ["#F4F1EA", "#EEF1EC", "#F2EEF1", "#ECF0F2"], radius: 2, pill: 2,
  },
  // The same whites as the booking page's "Clean white". The brand colour here is only the stand-in until ordersLookFor swaps it.
  white: cleanWhite("#F59E0B"),
}
