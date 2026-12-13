// tools/site-render-check/test-extras.tsx
//
// Renders the four real landing-page templates and checks the "Win more customers" sections: trust badges, video,
// Google reviews, voucher / loyalty card, price-list download, WhatsApp bubble, welcome pop-up, and scheduling
// (dates and weekdays) on the offer banner, the voucher card and custom sections. Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
import assert from "node:assert/strict"

import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"
const { weekdayIn } = require(`${process.cwd()}/lib/site/schedule`)

const NEW = ["trust", "video", "googleReviews", "whatsappBubble", "perk", "download", "popup", "staffPicker", "beforeAfter", "bookingPolicy", "serviceEstimates", "bundles", "specials", "soldOutBadge", "pairings", "stampCard", "busyStatus", "groupBooking", "countdown", "lineup", "calendar", "waitlist", "venue", "pastEvents"]
const OLD_ONLY = ALL_ON.filter((k: string) => !NEW.includes(k))
const without = (...keys: string[]) => ALL_ON.filter((k: string) => !keys.includes(k))
const h2s = (h: string) => [...h.matchAll(/<h2(?![^>]*zw-popup-title)[^>]*>(.*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""))
const TZ = "Africa/Johannesburg"
const today = weekdayIn(TZ, new Date())
const other = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== today)
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }

for (const t of ["booking", "shisha", "events", "orders"] as const) {
  const page = (extra: Record<string, unknown> = {}, on: string[] = ALL_ON, preview = false) => html(t, raw(extra, on), preview)

  check(`${t}: nothing new appears on a page that hasn't switched anything on`, () => {
    const out = page({}, OLD_ONLY)
    for (const s of ['aria-label="Good to know"', "youtube-nocookie", "Our Google reviews", 'id="perk"', 'id="download"', "<dialog", "fixed bottom-5 z-30"]) assert.ok(!out.includes(s), s)
  })

  check(`${t}: trust badges`, () => {
    const out = page()
    assert.ok(out.includes('aria-label="Good to know"') && out.includes("Halaal") && out.includes("Free Wi-Fi") && !out.includes("Pet friendly"))
    assert.ok(!page({}, without("trust")).includes('aria-label="Good to know"'))
    assert.ok(!page({ trust: [] }).includes('aria-label="Good to know"'))
    assert.ok(!page({ trust: ["nonsense", "<script>"] }).includes('aria-label="Good to know"'))
  })

  check(`${t}: new ready-made badges and the owner's own badges`, () => {
    const strip = (h: string) => h.slice(h.indexOf('aria-label="Good to know"'), h.indexOf("</section>", h.indexOf('aria-label="Good to know"')))
    const out = strip(page({ trust: ["halaal", "vegan", "evcharging"], trustCustom: [{ label: "Est. 2009", icon: "★" }, { label: "Free chai <b>Fri</b>", icon: "<script>" }] }))
    for (const s of ["Halaal", "Vegan options", "EV charging", "Est. 2009", "★"]) assert.ok(out.includes(s), s)
    assert.ok(out.indexOf("EV charging") < out.indexOf("Est. 2009"), "ready-made first, then the owner's own")
    assert.ok(!out.includes("<b>") && !out.includes("<script>") && out.includes("Free chai &lt;b&gt;Fri&lt;/b&gt;"), "owner text is escaped")
    // only custom badges ticked: still shows; switch off: hidden; custom but no text: hidden
    assert.ok(page({ trust: [], trustCustom: [{ label: "Only mine", icon: "♥" }] }).includes("Only mine"))
    assert.ok(!page({ trust: [], trustCustom: [{ label: "Only mine", icon: "♥" }] }, without("trust")).includes("Only mine"))
    assert.ok(!page({ trust: [], trustCustom: [{ label: "  ", icon: "♥" }] }).includes('aria-label="Good to know"'))
  })

  check(`${t}: video is embedded only from YouTube / Vimeo`, () => {
    const out = page()
    assert.match(out, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?rel=0&amp;modestbranding=1"/)
    assert.match(out, /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/)
    assert.match(out, /title="Tour"/)
    assert.ok(h2s(out).includes("See it for yourself"))
    assert.match(page({ video: { url: "https://vimeo.com/76979871" } }), /player\.vimeo\.com\/video\/76979871\?dnt=1/)
    for (const bad of ["https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", 'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>alert(1)</script>']) {
      assert.ok(!page({ video: { url: bad } }).includes('id="video"'), bad)
    }
    assert.ok(!page({}, without("video")).includes('id="video"'))
  })

  check(`${t}: Google reviews (rating typed by the owner, link must be a Google link)`, () => {
    const out = page()
    assert.ok(out.includes("4.8") && out.includes("212 Google reviews") && out.includes('aria-label="Rated 4.8 out of 5 on Google"'))
    assert.match(out, /<a href="https:\/\/g\.page\/r\/abc" target="_blank" rel="noopener noreferrer"[^>]*>Leave a Google review<\/a>/)
    const notGoogle = page({ googleReviews: { url: "https://evil.example/r", rating: 4.8, count: 212 } })
    assert.ok(!notGoogle.includes("Leave a Google review") && notGoogle.includes("4.8"))
    assert.ok(!page({ googleReviews: { url: "", rating: 9, count: -3 } }).includes("Our Google reviews"), "nothing valid = no section")
    assert.ok(!page({}, without("googleReviews")).includes("Our Google reviews"))
  })

  check(`${t}: voucher / loyalty card opens WhatsApp with the owner's message`, () => {
    const out = page()
    assert.ok(h2s(out).includes("Gift vouchers"))
    assert.match(out, /<a href="https:\/\/wa\.me\/27821234567\?text=Hi%2C%20a%20voucher%20please"[^>]*>Buy a voucher<\/a>/)
    const noNumber = page({ whatsappNumber: "" })
    assert.ok(noNumber.includes("Give a treat") && !noNumber.includes("Buy a voucher"), "no WhatsApp number = text but no button")
    assert.ok(!page({}, without("perk")).includes("Give a treat"))
    assert.ok(!page({ perk: { title: "", text: "" } }).includes('id="perk"'))
  })

  check(`${t}: price-list download`, () => {
    const out = page()
    assert.match(out, /<a href="https:\/\/files\.example\/menu\.pdf" target="_blank" rel="noopener noreferrer"/)
    assert.ok(out.includes("Download our menu") && out.includes("Opens in a new tab"))
    assert.ok(page({ download: { label: "", url: "https://files.example/menu.pdf" } }).includes("Download our price list"))
    assert.ok(!page({ download: { label: "x", url: "http://insecure.example/m.pdf" } }).includes('id="download"'))
    assert.ok(!page({ download: { label: "x", url: "javascript:alert(1)" } }).includes('id="download"'))
  })

  check(`${t}: WhatsApp bubble (tablet and up, one corner, needs a number)`, () => {
    const out = page()
    assert.equal(out.split('aria-label="Chat with us on WhatsApp"').length - 1, 1)
    const tag = out.match(/<a [^>]*aria-label="Chat with us on WhatsApp"[^>]*>/)![0]
    assert.ok(tag.includes("hidden") && tag.includes("sm:inline-flex") && tag.includes("right-5") && tag.includes("https://wa.me/27821234567"))
    assert.ok(page({ bubble: { side: "left", greeting: "Hi!", message: "" } }).match(/<a [^>]*aria-label="Hi! on WhatsApp"[^>]*>/)![0].includes("left-5"))
    assert.ok(!page({ whatsappNumber: "" }).includes("on WhatsApp"))
    assert.ok(!page({}, without("whatsappBubble")).includes("Chat with us on WhatsApp"))
  })

  check(`${t}: welcome pop-up`, () => {
    const out = page()
    const dialog = out.slice(out.indexOf("<dialog"), out.indexOf("</dialog>"))
    assert.ok(dialog.includes("10% off") && dialog.includes("Use code W10") && dialog.includes("First visit"))
    assert.match(dialog, /<a href="https:\/\/wa\.me\/27821234567\?text=/)
    assert.ok(dialog.includes(">Claim<"))
    const noNumber = page({ whatsappNumber: "" })
    assert.ok(noNumber.includes("Got it") && !noNumber.slice(noNumber.indexOf("<dialog")).includes("wa.me"))
    assert.ok(!page({}, without("popup")).includes("<dialog"))
    assert.ok(!page({ popup: { title: "", text: "" } }).includes("<dialog"))
  })

  check(`${t}: schedule on the offer banner, voucher card and custom section`, () => {
    const cases: [string, (s: object) => Record<string, unknown>, string][] = [
      ["offer banner", (schedule) => ({ offer: { title: "", text: "Weekend deal", code: "", schedule } }), "Weekend deal"],
      ["voucher card", (schedule) => ({ perk: { title: "Gift vouchers", text: "Give a treat", buttonLabel: "Buy", message: "", schedule } }), "Give a treat"],
      ["section", (schedule) => ({ customSections: [{ slot: 1, title: "Parking", text: "Free parking here", schedule }] }), "Free parking here"],
    ]
    for (const [what, make, marker] of cases) {
      const live = (schedule: object, preview = false) => page(make(schedule), ALL_ON, preview).includes(marker)
      assert.ok(live({}), `${what}: no schedule shows`)
      assert.ok(live({ startsOn: "", endsOn: "2999-01-01", days: [] }), `${what}: ends in the future shows`)
      assert.ok(live({ startsOn: "2000-01-01", endsOn: "", days: [] }), `${what}: started in the past shows`)
      assert.ok(live({ startsOn: "", endsOn: "", days: [today] }), `${what}: today's weekday shows`)
      assert.ok(live({ startsOn: "", endsOn: "", days: [0, 1, 2, 3, 4, 5, 6] }), `${what}: every weekday = always`)
      assert.ok(!live({ startsOn: "", endsOn: "2020-01-01", days: [] }), `${what}: ended is hidden`)
      assert.ok(!live({ startsOn: "2999-01-01", endsOn: "", days: [] }), `${what}: not started is hidden`)
      assert.ok(!live({ startsOn: "", endsOn: "", days: other }), `${what}: other weekdays are hidden`)
      // the owner's own preview still shows it, with a note
      const pv = page(make({ startsOn: "2999-01-01", endsOn: "", days: [] }), ALL_ON, true)
      assert.ok(pv.includes(marker) && pv.includes(`Preview only: this ${what}`), `${what}: preview shows it with a note`)
      assert.ok(!page(make({}), ALL_ON, true).includes("Preview only"), `${what}: no note when it is live`)
    }
  })

  check(`${t}: the new sections can be moved like any other`, () => {
    const out = page({ layout: { order: ["perk"] } })
    assert.equal(h2s(out)[0], "Gift vouchers")
    const rev = page({ layout: { order: ["rate", "video"] } })
    assert.deepEqual(h2s(rev).slice(0, 2), ["Our Google reviews", "See it for yourself"])
    assert.ok(h2s(page({ layout: { titles: { video: "Take a tour", rate: "What Google says" } } })).includes("Take a tour"))
  })
}

console.log(failed ? `\n${failed} FAILED` : "\nall extras render checks passed")
process.exit(failed ? 1 : 0)
