// tools/site-render-check/test-layout.tsx
//
// Renders the four real landing-page templates to HTML and checks section order, section titles, hidden sections,
// the top nav and bad input. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"
/* eslint-disable */
import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BLOCKS, resolveOrder } = require(`${process.cwd()}/lib/site/layout`)
const un = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const h2s = (h: string) => [...h.matchAll(/<h2(?![^>]*zw-popup-title)[^>]*>(.*?)<\/h2>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")))
const navHrefs = (h: string) => { const n = h.match(/<nav[\s\S]*?<\/nav>/)![0]; return [...n.matchAll(/href="#(\w+)"/g)].map((m) => m[1]) }
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }
const content = (layout?: any) => raw(layout ? { layout } : {}, ALL_ON)

for (const t of ["booking", "shisha", "events", "orders"] as const) {
  // Custom sections have no fixed heading and draw nothing until the owner adds one (see test-custom.tsx).
  // The headings a page shows when every section is filled in. Custom sections draw nothing until the owner adds one, and
  // trust badges / the price-list button have no heading at all; the voucher card's heading is its own title.
  const FIXTURE_HEADINGS: Record<string, string> = { perk: "Gift vouchers" }
  const defs = BLOCKS[t]
    .map((b: any) => ({ ...b, title: b.id.startsWith("custom") ? "" : b.title !== "" ? b.title : (FIXTURE_HEADINGS[b.id] ?? "") }))
    .filter((b: any) => b.title !== "")
  check(`${t}: default layout shows every section in the template's own order with its own headings`, () => {
    assert.deepEqual(h2s(html(t, content())), defs.map((b: any) => b.title))
  })
  check(`${t}: reversed order is reversed on the page`, () => {
    const order = defs.map((b: any) => b.id).reverse()
    assert.deepEqual(h2s(html(t, content({ order }))), order.map((id: string) => defs.find((b: any) => b.id === id).title))
  })
  check(`${t}: renamed sections show the owner's words (escaped), defaults gone`, () => {
    const titles = { team: "Our <b>barbers</b> & friends", visit: "Come say hi" }
    const out = html(t, content({ titles }))
    const heads = h2s(out)
    assert.ok(heads.includes("Our <b>barbers</b> & friends") && heads.includes("Come say hi"), heads.join(" | "))
    assert.ok(!out.includes("<b>barbers</b>"), "tags must be escaped, not rendered")
    for (const id of ["team", "visit"]) assert.ok(!heads.includes(defs.find((b: any) => b.id === id).title))
    assert.equal(heads.length, defs.length)
  })
  check(`${t}: a partial saved order is completed, never loses a section`, () => {
    const first = defs[defs.length - 2].id
    const heads = h2s(html(t, content({ order: [first] })))
    assert.equal(heads[0], defs.find((b: any) => b.id === first).title)
    assert.equal(heads.length, defs.length)
  })
  check(`${t}: nav links follow the page once the owner moves something`, () => {
    const order = defs.map((b: any) => b.id).reverse()
    const hrefs = navHrefs(html(t, content({ order })))
    const pos = (h: string) => { const id = h === "find" ? "visit" : h; return order.indexOf(id) }
    const idx = hrefs.map(pos).filter((n: number) => n >= 0)
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), hrefs.join(","))
  })
  check(`${t}: a section that is switched off stays off wherever it sits`, () => {
    const off = raw({ layout: { order: defs.map((b: any) => b.id).reverse() } }, ALL_ON.filter((k) => k !== "team" && k !== "faqs"))
    const heads = h2s(html(t, off))
    assert.ok(!heads.includes(defs.find((b: any) => b.id === "team").title))
    assert.ok(!heads.includes(defs.find((b: any) => b.id === "faq").title))
    assert.equal(heads.length, defs.length - 2)
  })
  check(`${t}: junk layout is ignored safely`, () => {
    const junk = { order: ["nope", 5, null, "team", "team", {}], titles: { team: "  ", bogus: "x", faq: 7, visit: "y".repeat(300) } }
    const heads = h2s(html(t, content(junk)))
    assert.equal(heads[0], defs.find((b: any) => b.id === "team")?.title ?? heads[0])
    assert.equal(heads.length, defs.length)
    assert.equal(heads.find((h: string) => h.startsWith("yyy"))?.length, 60)
  })
}
check("order resolver: other templates' ids are ignored, repeats dropped", () => {
  assert.deepEqual(resolveOrder("orders", ["mixes", "faq", "faq", "menu"]).slice(0, 2), ["faq", "menu"])
})
console.log(failed ? `\n${failed} FAILED` : "\nall layout render checks passed"); process.exit(failed ? 1 : 0)
