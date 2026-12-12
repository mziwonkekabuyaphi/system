// tools/site-render-check/test-ticket-cart.tsx
//
// The Events ticket cart: the message the page builds, the same message read back by the WhatsApp bot (one file, lib/site/ticket-cart.ts),
// and the server HTML of the "Buy tickets" button. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"

import { TICKET_CART_HINT, buildTicketMessage, normName, parseTicketMessage } from "../../lib/site/ticket-cart"
import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"

let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }
const fmt = (n: number) => `R${n}`
const un = (t: string) => t.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")

check("message: one line per ticket type, a total, and nothing for types left at zero", () => {
  const m = buildTicketMessage("Friday Night", [{ name: "VIP", qty: 2, price: 300 }, { name: "General", qty: 1, price: 100 }, { name: "Early", qty: 0, price: 50 }], fmt)
  assert.equal(m, "Hi, I'd like to buy tickets for Friday Night:\n2 x VIP (R300 each)\n1 x General (R100 each)\nTotal: R700")
  assert.equal(buildTicketMessage("Friday Night", [{ name: "VIP", qty: 0, price: 300 }], fmt), "", "empty cart = no message")
  assert.ok(!buildTicketMessage("Free Night", [{ name: "Entry", qty: 2, price: 0 }], fmt).includes("Total"), "all-free cart has no total")
})

check("the bot reads back exactly what the page built", () => {
  const lines = [{ name: "VIP", qty: 2, price: 300 }, { name: "General Admission", qty: 1, price: 100 }, { name: "Student (ID needed)", qty: 3, price: 0 }]
  const parsed = parseTicketMessage(buildTicketMessage("Tom & Jerry: The Party", lines, fmt))
  assert.ok(parsed)
  assert.equal(parsed.eventName, "Tom & Jerry: The Party")
  assert.deepEqual(parsed.lines, [{ name: "VIP", qty: 2 }, { name: "General Admission", qty: 1 }, { name: "Student (ID needed)", qty: 3 }])
})

check("a ticket named with brackets keeps its name; only the price tail is stripped", () => {
  const p = parseTicketMessage("Hi, I'd like to buy tickets for X:\n2 x VIP (front row) (R300 each)")
  assert.deepEqual(p?.lines, [{ name: "VIP (front row)", qty: 2 }])
})

check("older one-line messages and everyday chat are not carts", () => {
  assert.equal(parseTicketMessage("Hi, I'd like tickets for Testing Event."), null)
  assert.equal(parseTicketMessage("buy tickets"), null)
  assert.equal(parseTicketMessage("Hi, I'd like to buy tickets for X:"), null, "a header with no lines")
  assert.ok(!TICKET_CART_HINT.test("Hi, I'd like tickets for Testing Event."))
  assert.ok(!TICKET_CART_HINT.test("can I buy tickets for Friday? 2 x people"))
  assert.ok(TICKET_CART_HINT.test(buildTicketMessage("Friday Night", [{ name: "VIP", qty: 2, price: 300 }], fmt)))
})

check("names match whatever the case, spacing or punctuation", () => {
  assert.equal(normName("  VIP  Table!"), normName("vip table"))
})

check("page: the ticket button now opens the picker (a button), with a plain WhatsApp link only for no-script visitors", () => {
  const out = un(html("events", raw({}, ALL_ON), false, {}))
  const i = out.indexOf("Buy tickets")
  assert.ok(i > 0)
  const around = out.slice(Math.max(0, i - 400), i + 60)
  assert.ok(around.includes("<button") && around.includes('aria-expanded="false"'))
  assert.ok(out.includes("<noscript>") && out.includes("wa.me/27821234567?text=" + encodeURIComponent("Hi, I'd like tickets for Friday Night.")), "no-script fallback keeps the old one-line link")
  assert.ok(!out.includes("Choose tickets for"), "the picker is closed until tapped")
})

check("page: a sold-out event still shows the waitlist, and has no picker", () => {
  const soldOut = [{ id: "k", name: "GA", price: 100, soldOut: true, left: 0 }]
  const out = un(html("events", raw({}, ALL_ON), false, { events: [{ id: "e1", name: "Friday Night", description: "d", location: "Hall", startTime: "2027-01-08T20:00:00Z", endTime: "2027-01-09T01:00:00Z", imageUrl: null, tickets: soldOut }] }))
  assert.ok(out.includes("Join the waitlist") && !out.includes('aria-expanded'))
})

if (failed) { console.log(`\n${failed} failed`); process.exit(1) }
console.log("\nall ticket-cart checks passed")
