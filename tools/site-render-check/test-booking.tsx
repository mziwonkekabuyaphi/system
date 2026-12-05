// tools/site-render-check/test-booking.tsx
//
// Renders the real Booking & Queue landing page and checks the Booking extras: "Book with a team member", the wait estimate
// on each service, service combos, before / after pictures and the booking policy. Also checks the other templates never show
// them. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"

import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"

const un = (t: string) => t.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const h2h3 = (h: string) => [...h.matchAll(/<h[23](?![^>]*zw-popup-title)[^>]*>(.*?)<\/h[23]>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")))
const without = (...keys: string[]) => ALL_ON.filter((k: string) => !keys.includes(k))
const page = (extra: Record<string, unknown> = {}, on: string[] = ALL_ON, site: Record<string, unknown> = {}, preview = false) => html("booking", raw(extra, on), preview, site)
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }

check("staff picker: a linked, active team member gets a WhatsApp button that names the real staff member", () => {
  const out = page()
  const href = `https://wa.me/27821234567?text=${encodeURIComponent("Hi, I'd like to book with Ann Smith.")}`
  assert.ok(un(out).includes(`<a href="${href}"`), "link to the real staff name")
  assert.match(out, /Book with Ann<\/a>/, "button reads Book with <display name>")
  assert.equal(out.split("Book with Ann").length - 1, 1)
  assert.ok(!out.includes("Book with Bo"), "an unlinked team member has no button")
})
check("staff picker: hidden whenever it can't work", () => {
  const no = (out: string) => assert.ok(!out.includes("Book with Ann"))
  no(page({}, without("staffPicker")))                               // switch off
  no(page({}, ALL_ON, { staff: [] }))                                // shop doesn't let customers choose staff (loader returns none)
  no(page({ whatsappNumber: "" }))                                   // the bot lives on WhatsApp
  no(page({}, ALL_ON, { canBook: false }))                           // queue-only shop
  no(page({ team: [{ name: "Ann", role: "", staffId: "gone" }] }))   // linked staff member no longer active
  no(page({ team: [{ name: "Ann", role: "", staffId: "<script>" }] }))// junk id is dropped
  no(page({}, without("team")))                                      // Team section off
})
check("staff picker: the button wording can be changed", () => {
  assert.match(page({ buttons: { staffBook: "Book me with" } }), /Book me with Ann<\/a>/)
})

check("wait estimate: a live placeholder under every service, only when it can work", () => {
  const ph = (o: string) => (o.match(/aria-live="polite">/g) ?? []).length
  const base = ph(page({}, without("serviceEstimates")))
  assert.equal(ph(page()) - base, 2, "one under each of the 2 services")
  assert.equal(ph(page({}, ALL_ON, { canQueue: false })) - ph(page({}, without("serviceEstimates"), { canQueue: false })), 0, "no queue = nothing")
  assert.equal(ph(page({}, ALL_ON, {}, true)) - ph(page({}, without("serviceEstimates"), {}, true)), 0, "not in the owner's preview")
})

check("combos: name, services, summed price and time, and Book / Queue links with every service chosen", () => {
  const out = page()
  assert.ok(h2h3(out).includes("Combos & packages") && h2h3(out).includes("Cut + Beard"))
  assert.ok(out.includes("Our favourite pair"))
  assert.match(out, /R[\s\u00a0]?160\b/, "100 + 60")
  assert.ok(out.includes("about 45 min"), "30 + 15")
  assert.ok(out.includes('href="/web?services=s1,s2&amp;mode=booking"'))
  assert.ok(out.includes('href="/web?services=s1,s2&amp;mode=queue"'))
  assert.ok(out.includes("Book this combo") && out.includes("Join the queue"))
  assert.match(page({ buttons: { bundleBook: "Grab this combo" } }), /Grab this combo/)
})
check("combos: never shown half-built, and buttons respect the shop's limit per visit", () => {
  const combo = (ids: string[]) => ({ bundles: [{ slot: 1, name: "Cut + Beard", description: "", serviceIds: ids }] })
  assert.ok(!page(combo(["s1", "gone"])).includes("Cut + Beard"), "a removed service hides the combo")
  assert.ok(!page(combo(["s1"])).includes("Cut + Beard"), "one service is not a combo")
  assert.ok(!page({}, without("bundles")).includes("Combos &amp; packages"))
  const one = page({}, ALL_ON, { maxServices: { booking: 1, queue: 1 } })
  assert.ok(one.includes("Cut + Beard") && !one.includes("services=s1,s2"), "shown, but no buttons while only 1 service per visit is allowed")
  const queueOnly = page({}, ALL_ON, { maxServices: { booking: 3, queue: 1 } })
  assert.ok(queueOnly.includes("mode=booking") && !queueOnly.includes("services=s1,s2&amp;mode=queue"))
  assert.ok(!page({}, ALL_ON, { canBook: false, canQueue: false }).includes("services=s1,s2"))
})

check("before / after: both pictures with clear descriptions; half pairs and unsafe pictures are skipped", () => {
  const out = page()
  assert.ok(h2h3(out).includes("Before & after"))
  assert.match(out, /<img src="https:\/\/x\.example\/b1\.jpg" alt="Balayage: before"/)
  assert.match(out, /<img src="https:\/\/x\.example\/a1\.jpg" alt="Balayage: after"/)
  assert.ok(out.includes("<figcaption") && out.includes("Balayage"))
  const half = page({ beforeAfter: [{ before: "https://x.example/b.jpg", after: "", caption: "Half" }] })
  assert.ok(!half.includes('id="results"'))
  const unsafe = page({ beforeAfter: [{ before: "http://insecure.example/b.jpg", after: "javascript:alert(1)", caption: "x" }] })
  assert.ok(!unsafe.includes('id="results"') && !unsafe.includes("javascript:"))
  assert.ok(!page({}, without("beforeAfter")).includes('id="results"'))
})

check("policy: sentences written from the real payment rules, then the shop's own notes (escaped)", () => {
  const out = page()
  const block = out.slice(out.indexOf('id="policy"'), out.indexOf("</section>", out.indexOf('id="policy"')))
  assert.ok(block.includes("A 30% deposit is needed to confirm your booking."))
  assert.ok(block.includes("Pay within 1 hour or the booking is released."))
  assert.ok(block.includes("Cancel at least 2 hours before your appointment for a full refund."))
  assert.ok(block.includes("Late cancellations lose the deposit.") && block.includes("No-shows lose their deposit."))
  assert.ok(h2h3(out).includes("Booking policy"))
  const evil = page({ policyNote: "<script>alert(1)</script>" })
  assert.ok(!evil.includes("<script>alert(1)") && evil.includes("&lt;script&gt;"))
  const afterService = page({}, ALL_ON, { bookingPolicy: { timing: "after_service", depositType: null, depositValue: null, deadlineMinutes: null, refundMode: null, refundPercent: null, refundNote: null, cancellationWindowMinutes: 120 } })
  assert.ok(afterService.includes("You pay after your appointment.") && !afterService.includes("deposit is needed"))
  assert.ok(!page({ policyNote: "" }, ALL_ON, { bookingPolicy: null }).includes('id="policy"'), "nothing to say = no section")
  assert.ok(page({ policyNote: "Just this." }, ALL_ON, { bookingPolicy: null }).includes("Just this."), "the shop's own line alone is enough")
  assert.ok(!page({}, without("bookingPolicy")).includes('id="policy"'))
})

check("the new sections move and rename like any other", () => {
  const heads = h2h3(page({ layout: { order: ["policy", "results", "bundles"], titles: { policy: "Our rules", bundles: "Packages" } } }))
  assert.deepEqual(heads.slice(0, 1), ["Our rules"])
  assert.ok(heads.indexOf("Our rules") < heads.indexOf("Before & after") && heads.indexOf("Before & after") < heads.indexOf("Packages"))
})

for (const t of ["shisha", "events", "orders"] as const) {
  check(`${t}: none of the Booking extras ever appear`, () => {
    const out = html(t, raw({}, ALL_ON), false)
    for (const s of ['id="bundles"', 'id="results"', 'id="policy"', "Book with Ann", "services=s1,s2", "Cut + Beard"]) assert.ok(!out.includes(s), s)
  })
}

console.log(failed ? `\n${failed} FAILED` : "\nall booking extras render checks passed")
process.exit(failed ? 1 : 0)
