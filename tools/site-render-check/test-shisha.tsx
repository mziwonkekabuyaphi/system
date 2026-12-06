// tools/site-render-check/test-shisha.tsx
//
// Renders the real Shisha Lounge landing page and checks the Shisha extras: specials, sold-out tag, pairings, loyalty stamp card
// and the birthday / group booking form. Also checks the other templates never show them. (The live "busy" badge asks the server
// after the page loads, so its logic is covered in tools/check-site-sections.ts.) Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
import assert from "node:assert/strict"

import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"
const { weekdayIn } = require(`${process.cwd()}/lib/site/schedule`)

const un = (t: string) => t.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const h2s = (h: string) => [...h.matchAll(/<h2(?![^>]*zw-popup-title)[^>]*>(.*?)<\/h2>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")))
const without = (...keys: string[]) => ALL_ON.filter((k: string) => !keys.includes(k))
const page = (extra: Record<string, unknown> = {}, on: string[] = ALL_ON, site: Record<string, unknown> = {}, preview = false) => html("shisha", raw(extra, on), preview, site)
const section = (out: string, id: string) => { const i = out.indexOf(`id="${id}"`); return i < 0 ? "" : out.slice(i, out.indexOf("</section>", i)) }
const TZ = "Africa/Johannesburg"
const today = weekdayIn(TZ, new Date())
const other = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== today)
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }
const special = (extra: object = {}) => ({ specials: [{ slot: 1, kind: "tonight", title: "Double Apple + Mint", text: "Only tonight", productId: "m1", ...extra }] })

check("specials: kind label, title, text, the linked flavour's live price, and a WhatsApp button", () => {
  const out = page()
  const s = un(section(out, "specials"))
  assert.ok(h2s(out).includes("Specials"))
  assert.ok(s.includes("Tonight’s special") && s.includes("Double Apple + Mint") && s.includes("Only tonight"))
  assert.match(s, /R[\s\u00a0]?120\b/, "price comes from the flavour, not typed by the owner")
  assert.ok(s.includes(`href="https://wa.me/27821234567?text=${encodeURIComponent("Hi Shop, I'd like the Double Apple + Mint.")}"`))
  assert.ok(s.includes("Ask for this"))
  assert.match(page({ buttons: { specialAsk: "Order this" } }), /Order this<span class="sr-only"> Double Apple/)
})
check("specials: a sold-out flavour is tagged and can't be asked for; a vanished flavour hides the special", () => {
  const sold = section(page(special({ productId: "m9" })), "specials")
  assert.ok(sold.includes("Sold out") && !sold.includes("wa.me"), "tagged, no order button")
  assert.ok(!page(special({ productId: "gone" })).includes('id="specials"'), "never shows a stale special")
  const free = section(page(special({ productId: "", title: "House mix", text: "Ask us" })), "specials")
  assert.ok(free.includes("House mix") && !/R[\s\u00a0]?\d/.test(free), "unlinked = no price shown")
  assert.ok(section(page(special({ title: "", text: "" })), "specials").includes("Double apple"), "a linked flavour supplies the title")
  assert.ok(!page(special({ productId: "", title: "", text: "" })).includes('id="specials"'))
  assert.ok(!page({}, without("specials")).includes('id="specials"'))
  assert.ok(!page(special(), ALL_ON, { menu: [], menuSoldOut: [] }).includes('id="specials"'), "flavours archived / module empty")
})
check("specials: run only on the chosen days or dates, and show in the owner's preview with a note", () => {
  const live = (schedule: object, preview = false) => page(special({ schedule }), ALL_ON, {}, preview).includes("Only tonight")
  assert.ok(live({ days: [today] })); assert.ok(!live({ days: other })); assert.ok(!live({ endsOn: "2020-01-01" })); assert.ok(!live({ startsOn: "2999-01-01" }))
  const pv = page(special({ schedule: { days: other } }), ALL_ON, {}, true)
  assert.ok(pv.includes("Only tonight") && pv.includes("Preview only: this special"))
})

check("sold-out tag: off = the menu is exactly what it always was; on = unavailable flavours stay, marked and not pickable", () => {
  const off = page({}, without("soldOutBadge"))
  assert.ok(!section(off, "menu").includes("Blueberry"), "default: a sold-out flavour is hidden, like before")
  const on = section(page(), "menu")
  assert.ok(on.includes("Blueberry") && on.includes("Sold out"))
  assert.ok(on.includes('aria-label="Blueberry, sold out"'), "announced as sold out")
  assert.ok(on.indexOf("Blueberry") < on.indexOf("Double apple"), "list stays alphabetical")
  assert.ok(!/<button[^>]*>[^<]*(?:<[^>]+>)*[^<]*Blueberry/.test(on), "a sold-out flavour is not a pickable button")
  assert.ok(/<button[^>]*aria-pressed/.test(on), "available flavours still are")
})

check("pairings: flavour + drink + note; empty rows and the switch are respected", () => {
  const s = un(section(page(), "pairings"))
  assert.ok(h2s(page()).includes("Perfect pairings"))
  assert.ok(s.includes("Double Apple") && s.includes("Iced Mint Tea") && s.includes("Fresh and cool") && s.includes("paired with"))
  assert.ok(section(page({ pairings: [{ mix: "Mint only", drink: "", note: "" }] }), "pairings").includes("Mint only"))
  assert.ok(!page({ pairings: [{ mix: "", drink: "" }] }).includes('id="pairings"'))
  assert.ok(!page({}, without("pairings")).includes('id="pairings"'))
})

check("stamp card: the right number of circles, the reward, and a WhatsApp button; junk goals fall back", () => {
  const s = un(section(page(), "stamps"))
  assert.ok(h2s(page()).includes("Loyalty card"))
  assert.equal((s.match(/<li /g) ?? []).length, 8)
  assert.ok(s.includes("Collect 8 stamps and get a free hookah") && s.includes("One stamp per hookah."))
  assert.ok(s.includes("A stamp card with 8 stamps. The last stamp earns a free hookah."))
  assert.match(s, /href="https:\/\/wa\.me\/27821234567\?text=[^"]*loyalty%20card/)
  assert.ok(s.includes("Ask for your card"))
  assert.equal((section(page({ stampCard: { goal: 5, reward: "a free hookah" } }), "stamps").match(/<li /g) ?? []).length, 5)
  assert.equal((section(page({ stampCard: { goal: 99, reward: "x" } }), "stamps").match(/<li /g) ?? []).length, 8, "out of range = 8")
  assert.ok(!section(page({ whatsappNumber: "" }), "stamps").includes("wa.me"))
  assert.ok(!page({ stampCard: { goal: 6, reward: "", text: "" } }).includes('id="stamps"'), "nothing to say = no section")
  assert.ok(!page({}, without("stampCard")).includes('id="stamps"'))
})

check("group booking: occasion, guests from the minimum up, WhatsApp only, own title and intro", () => {
  const out = page()
  const g = section(out, "group")
  assert.ok(h2s(out).includes("Birthdays & groups"))
  for (const o of ["Birthday", "Group of friends", "Work function", "Bachelor / bachelorette party", "Other celebration"]) assert.ok(un(g).includes(o), o)
  assert.ok(g.includes("What are you celebrating?") && g.includes("How many of you?"))
  assert.ok(/<option value="6"[^>]*>6<\/option>/.test(g) && !g.includes('<option value="5"') && g.includes("More than 40"))
  const custom = page({ groupBooking: { title: "Parties", intro: "Bringing the crew?", minGuests: 10 } })
  assert.ok(h2s(custom).includes("Parties") && custom.includes("Bringing the crew?"))
  assert.ok(/<option value="10"[^>]*>10<\/option>/.test(section(custom, "group")) && !section(custom, "group").includes('<option value="9"'))
  assert.ok(un(g).includes("nothing is booked until they reply"), "honest about what the form does")
  assert.ok(!page({ whatsappNumber: "" }).includes('id="group"'), "needs WhatsApp")
  assert.ok(!page({}, without("groupBooking")).includes('id="group"'))
  assert.equal((g.match(/<form/g) ?? []).length, 1)
})

check("the new Shisha sections move and rename like any other", () => {
  const heads = h2s(page({ layout: { order: ["group", "stamps", "pairings", "specials"], titles: { group: "Parties", specials: "On tonight" } } }))
  assert.deepEqual(heads.slice(0, 4), ["Parties", "Loyalty card", "Perfect pairings", "On tonight"])
})

check("a Shisha page that has switched nothing new on is unchanged by all this", () => {
  const OLD = without("specials", "soldOutBadge", "pairings", "stampCard", "busyStatus", "groupBooking")
  const out = page({}, OLD)
  for (const s of ['id="specials"', 'id="pairings"', 'id="stamps"', 'id="group"', "Blueberry", "Sold out"]) assert.ok(!out.includes(s), s)
})

for (const t of ["booking", "events", "orders"] as const) {
  check(`${t}: none of the Shisha extras ever appear`, () => {
    const out = html(t, raw({}, ALL_ON), false)
    for (const s of ['id="specials"', 'id="pairings"', 'id="stamps"', 'id="group"', "Perfect pairings", "Blueberry"]) assert.ok(!out.includes(s), s)
  })
}

console.log(failed ? `\n${failed} FAILED` : "\nall shisha extras render checks passed")
process.exit(failed ? 1 : 0)
