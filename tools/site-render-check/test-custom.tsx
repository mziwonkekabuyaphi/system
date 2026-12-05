// tools/site-render-check/test-custom.tsx
//
// Renders the four real landing-page templates with custom sections and checks placement, content, layout moves,
// hiding and unsafe input. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
import assert from "node:assert/strict"

import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"
const { BLOCKS } = require(`${process.cwd()}/lib/site/layout`)

const un = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const h2s = (h: string) => [...h.matchAll(/<h2(?![^>]*zw-popup-title)[^>]*>(.*?)<\/h2>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")))
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }

const sec = (slot: number, extra: object = {}) => ({ slot, title: `Custom ${slot}`, text: `Text ${slot}`, ...extra })
const content = (custom: object[], layout?: object) => raw({ customSections: custom, ...(layout ? { layout } : {}) }, ALL_ON)

for (const t of ["booking", "shisha", "events", "orders"] as const) {
  const FIXTURE_HEADINGS: Record<string, string> = { perk: "Gift vouchers" }
  const defs = BLOCKS[t]
    .map((b: any) => ({ ...b, title: b.id.startsWith("custom") ? "" : b.title !== "" ? b.title : (FIXTURE_HEADINGS[b.id] ?? "") }))
    .filter((b: any) => b.title !== "")
  const titles = defs.map((b: any) => b.title)

  check(`${t}: custom sections appear before "visit" by default, with their own titles`, () => {
    const heads = h2s(html(t, content([sec(1), sec(2), sec(3)])))
    const at = heads.indexOf("Custom 1")
    assert.deepEqual(heads.slice(at, at + 3), ["Custom 1", "Custom 2", "Custom 3"])
    // ...then whatever the template places after them by default (the voucher card, then "visit")
    const ids = BLOCKS[t].map((b: any) => b.id)
    const after = ids.slice(ids.indexOf("custom3") + 1).map((id: string) => defs.find((d: any) => d.id === id)?.title).filter(Boolean)
    assert.deepEqual(heads.slice(at + 3, at + 3 + after.length), after)
    assert.ok(after.includes(defs.find((b: any) => b.id === "visit").title))
    assert.equal(heads.length, titles.length + 3)
  })
  check(`${t}: only the sections that exist are drawn (slot 2 alone)`, () => {
    const heads = h2s(html(t, content([sec(2)])))
    assert.ok(heads.includes("Custom 2") && !heads.includes("Custom 1") && !heads.includes("Custom 3"))
  })
  check(`${t}: a custom section can be moved like any other (and renamed in the layout is ignored)`, () => {
    const order = ["custom3", ...BLOCKS[t].map((b: any) => b.id).filter((id: string) => id !== "custom3")]
    assert.equal(h2s(html(t, content([sec(1), sec(3)], { order, titles: { custom3: "ignored" } }))).at(0), "Custom 3")
  })
  check(`${t}: hidden and empty sections draw nothing`, () => {
    const out = html(t, content([sec(1, { visible: false }), { slot: 2, title: "", text: "" }, sec(3)]))
    const heads = h2s(out)
    assert.ok(!heads.includes("Custom 1") && heads.includes("Custom 3"))
    assert.ok(!out.includes('id="custom-1"') && !out.includes('id="custom-2"'))
  })
  check(`${t}: text paragraphs, button and picture`, () => {
    const out = html(t, content([sec(1, { text: "First para\n\nSecond <b>para</b>", buttonLabel: "Buy a voucher", buttonUrl: "https://shop.example/vouchers", imageUrl: "https://x.example/p.jpg", imageAlt: "Our parking", imagePosition: "left" })]))
    const block = out.slice(out.indexOf('id="custom-1"'))
    assert.equal((block.slice(0, block.indexOf("</section>")).match(/<p /g) ?? []).length, 2)
    assert.ok(block.includes("Second &lt;b&gt;para&lt;/b&gt;"), "text must be escaped")
    assert.match(block, /<a href="https:\/\/shop\.example\/vouchers"[^>]*rel="noopener noreferrer"[^>]*>Buy a voucher<\/a>/)
    assert.match(block, /<img src="https:\/\/x\.example\/p\.jpg" alt="Our parking"/)
    assert.ok(block.indexOf("<img") < block.indexOf("<h2"), "left = picture first")
    const right = html(t, content([sec(1, { imageUrl: "https://x.example/p.jpg", imagePosition: "right" })]))
    const rb = right.slice(right.indexOf('id="custom-1"'))
    assert.ok(rb.indexOf("<h2") < rb.indexOf("<img"), "right = words first")
  })
  check(`${t}: unsafe links and pictures never reach the page`, () => {
    const out = html(t, content([sec(1, { buttonLabel: "Go", buttonUrl: "javascript:alert(1)", imageUrl: "http://insecure.example/p.jpg" })]))
    const block = out.slice(out.indexOf('id="custom-1"'), out.indexOf("</section>", out.indexOf('id="custom-1"')))
    assert.ok(!block.includes("javascript:") && !block.includes("<a ") && !block.includes("<img"))
  })
  check(`${t}: a page with no custom sections has none in it`, () => {
    assert.ok(!html(t, content([])).includes('id="custom-'))
  })
}

console.log(failed ? `\n${failed} FAILED` : "\nall custom-section render checks passed")
process.exit(failed ? 1 : 0)
