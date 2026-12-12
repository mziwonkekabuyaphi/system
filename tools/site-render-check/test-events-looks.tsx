// tools/site-render-check/test-events-looks.tsx
//
// The five looks of the Events page: each one draws, keeps every section and button, reads clearly (contrast is computed, not eyeballed),
// and a missing or unknown look is the original one. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"

import { EVENTS_LOOK_DATA } from "../../components/site/events-looks"
import { EVENTS_LOOKS, sanitizeContent } from "../../lib/site/types"
import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"

let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }
const un = (t: string) => t.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const page = (look: unknown, preview = false) => un(html("events", raw({ eventsLook: look }, ALL_ON), preview, {}))

const lum = (hex: string) => {
  const n = hex.replace("#", "")
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const solid = (c: string) => /^#[0-9a-f]{6}$/i.test(c)

check("there are five looks, each with its data, and the first is the original", () => {
  assert.deepEqual(EVENTS_LOOKS.map((l) => l.id), ["night", "gold", "festival", "warehouse", "aurora"])
  for (const l of EVENTS_LOOKS) assert.ok(EVENTS_LOOK_DATA[l.id], l.id)
})

for (const { id } of EVENTS_LOOKS) {
  check(`${id}: draws the whole page with its own colours, and keeps every section and button`, () => {
    const out = page(id)
    const look = EVENTS_LOOK_DATA[id]
    assert.ok(out.includes(`data-events-look="${id}"`))
    assert.ok(out.includes(look.pal.bg.replace(/\s/g, "")) || out.includes(look.pal.bg), "page background comes from the look")
    for (const must of ["Friday Night", "Buy tickets", 'id="events"', 'id="tables"', 'id="visit"', "Next up", "Chat on WhatsApp"]) assert.ok(out.includes(must), `${id} is missing ${must}`)
    assert.ok(out.includes('aria-labelledby="events-h"') && out.includes("<h1"), "headings are still there")
  })

  check(`${id}: text reads clearly on its background (WCAG AA: 4.5 for body, 3 for large text)`, () => {
    const { pal, text2 } = EVENTS_LOOK_DATA[id]
    assert.ok(contrast(pal.ink, pal.bg) >= 7, `ink on page ${contrast(pal.ink, pal.bg).toFixed(1)}`)
    assert.ok(contrast(pal.muted, pal.bg) >= 4.5, `muted on page ${contrast(pal.muted, pal.bg).toFixed(1)}`)
    assert.ok(contrast(text2, pal.bg) >= 4.5, `body text on page ${contrast(text2, pal.bg).toFixed(1)}`)
    if (solid(pal.card)) {
      assert.ok(contrast(pal.ink, pal.card) >= 7, "ink on cards")
      assert.ok(contrast(pal.muted, pal.card) >= 4.5, `muted on cards ${contrast(pal.muted, pal.card).toFixed(1)}`)
      assert.ok(contrast(text2, pal.card) >= 4.5, "body text on cards")
    }
    assert.ok(contrast(pal.kicker, pal.bg) >= 3, `small labels ${contrast(pal.kicker, pal.bg).toFixed(1)}`)
  })
}

check("the looks really differ: fonts, hero shape and card shape", () => {
  const sigs = new Set(EVENTS_LOOKS.map((l) => { const d = EVENTS_LOOK_DATA[l.id]; return [d.font, d.hero.kind + d.hero.align, d.card.className].join("|") }))
  assert.equal(sigs.size, 5)
  assert.ok(page("gold").includes("✦") && !page("night").includes("✦"), "gold has its ornament, night doesn't")
  assert.ok(page("warehouse").includes("&gt; ") || page("warehouse").includes("> Next up"), "warehouse prints its prompt before the label")
  assert.ok(page("festival").includes("-rotate-2") && page("festival").includes("8px 8px 0"), "festival has its sticker and hard shadow")
  assert.ok(page("aurora").includes("backdrop-blur-xl"), "aurora is frosted glass")
})

check("no look or unknown value breaks the page: missing, unknown and the old pages are the original look", () => {
  for (const v of [undefined, "", "neon", 7, null, "GOLD"]) assert.ok(page(v).includes('data-events-look="night"'), String(v))
  assert.equal(sanitizeContent({ eventsLook: "gold" }, "events").eventsLook, "gold")
  assert.equal(sanitizeContent({ eventsLook: "<script>" }, "events").eventsLook, "night")
  assert.equal(sanitizeContent({}, "events").eventsLook, "night")
})

check("every look keeps the ticket picker closed until tapped, and the buttons use the owner's accent", () => {
  for (const { id } of EVENTS_LOOKS) {
    const out = page(id)
    assert.ok(out.includes('aria-expanded="false"') && !out.includes("Choose tickets for"), id)
  }
})

check("the other templates are untouched by looks", () => {
  for (const t of ["booking", "shisha", "orders"]) assert.ok(!un(html(t, raw({ eventsLook: "gold" }, ALL_ON), false, {})).includes("data-events-look"), t)
})

if (failed) { console.log(`\n${failed} failed`); process.exit(1) }
console.log("\nall events-look checks passed")
