// The cart's WhatsApp message and the bot's reading of it are one format; and every shop look draws with a readable cart.
// Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"

import { ORDERS_LOOK_DATA, ordersLookFor } from "../../components/site/orders-looks"
import { ORDERS_LOOKS, sanitizeContent } from "../../lib/site/types"
import { parseWebOrder, webOrderLink, webOrderMessage, type WebOrder } from "../../lib/site/web-order"
import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"

let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }

const base: WebOrder = { lines: [{ name: "Beef Burger & Chips", qty: 2 }, { name: "Jack Daniel's Single", qty: 1 }, { name: "Chicken Wings (6)", qty: 3 }], method: "delivery", area: "Site B", address: "12 Main Rd, House 4", table: "", pay: "card" }

check("what the cart writes is what the bot reads (delivery, collect, eat in)", () => {
  for (const o of [base, { ...base, method: "collection" as const, area: "", address: "", pay: "cash" as const }, { ...base, method: "dine_in" as const, area: "", address: "", table: "7", pay: null }]) {
    assert.deepEqual(parseWebOrder(webOrderMessage(o)), o)
  }
})
check("a big order is not cut off in the link", () => {
  const lines = Array.from({ length: 25 }, (_, i) => ({ name: `A fairly long product name number ${i}`, qty: 2 }))
  const url = webOrderLink("27821234567", { ...base, lines })!
  assert.equal(parseWebOrder(decodeURIComponent(url.split("?text=")[1]))!.lines.length, 25)
})
check("ordinary chat is never taken for a website order", () => {
  for (const t of ["hi", "2 x burger", "web order", "my web order is late\n2 x burger", "order 2 castle lagers", ""]) assert.equal(parseWebOrder(t), null, t)
})

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

for (const { id } of ORDERS_LOOKS) {
  check(`${id}: text reads clearly (WCAG AA)`, () => {
    const l = ORDERS_LOOK_DATA[id]
    for (const [fg, bg] of [[l.pal.ink, l.pal.bg], [l.pal.ink, l.pal.card], [l.pal.muted, l.pal.bg], [l.pal.muted, l.pal.card], [l.onHeader, l.header], [l.headerMuted, l.header], [l.onAccent, l.accent], [l.onButton, l.button]]) {
      assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)}`)
    }
  })
  check(`${id}: draws the menu with add buttons and a cart`, () => {
    const out = html("orders", raw({ ordersLook: id }, ALL_ON))
    for (const must of [`data-orders-look="${id}"`, 'id="menu"', "Burger", "Cart · 0", "Start shopping", 'id="delivery"', 'id="faq"']) assert.ok(out.includes(must), must)
  })
}
check("clean white takes the shop's colour and stays readable on any of them", () => {
  for (const brand of ["#C8102E", "#FFE600", "#0B1F3A", "#777777", "#0af", "#FFFFFF", "#000000"]) {
    const l = ordersLookFor("white", brand)
    assert.ok(l.button.length === 7 && contrast(l.onButton, l.button) >= 4.5, `${brand}: ${l.onButton} on ${l.button}`)
    assert.ok(l.tints[0].includes(l.button))
  }
  assert.equal(ordersLookFor("fresh", "#C8102E"), ORDERS_LOOK_DATA.fresh)
})
check("an unknown or missing look is the default", () => {
  assert.equal(sanitizeContent({ ordersLook: "nope" }, "Shop", "orders").ordersLook, "fresh")
  assert.equal(sanitizeContent({}, "Shop", "orders").ordersLook, "fresh")
})
if (failed) process.exit(1)
