// tools/site-render-check/test-events.tsx
//
// Renders the real Events landing page and checks the Events extras: countdown, line-up, add to calendar, waitlist, venue
// directions and past events. Also checks the other templates never show them. (The countdown's ticking numbers start after the
// page loads in the browser, so the clock maths is covered in tools/check-site-sections.ts.) Run:  bash tools/site-render-check/run.sh
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict"

import { ALL_SWITCHES_ON as ALL_ON, rawContent as raw, renderTemplate as html } from "./harness"

const un = (t: string) => t.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const h2s = (h: string) => [...h.matchAll(/<h2(?![^>]*zw-popup-title)[^>]*>(.*?)<\/h2>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")))
const without = (...keys: string[]) => ALL_ON.filter((k: string) => !keys.includes(k))
const page = (extra: Record<string, unknown> = {}, on: string[] = ALL_ON, site: Record<string, unknown> = {}, preview = false) => html("events", raw(extra, on), preview, site)
const section = (out: string, id: string) => { const i = out.indexOf(`id="${id}"`); return i < 0 ? "" : out.slice(i, out.indexOf("</section>", i)) }
let failed = 0
const check = (name: string, fn: () => void) => { try { fn(); console.log("ok   " + name) } catch (e: any) { failed++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")) } }
const ev = (id: string, name: string, extra: object = {}) => ({ id, name, description: "d", location: "Hall", startTime: "2027-01-08T20:00:00Z", endTime: "2027-01-09T01:00:00Z", imageUrl: null, tickets: [{ id: "k", name: "GA", price: 100, soldOut: false, left: 5 }], ...extra })
const soldOut = [{ id: "k", name: "GA", price: 100, soldOut: true, left: 0 }]

check("countdown: the next event, with its date in the shop's time zone; the ticking starts in the browser", () => {
  const out = page()
  const c = un(section(out, "") || out.slice(out.indexOf('aria-label="Next event"')))
  assert.ok(out.includes('aria-label="Next event"') && c.includes("Next up") && c.includes("Friday Night"))
  assert.ok(c.includes("Friday") && c.includes("8 January") && c.includes("22:00"), "20:00 UTC is 22:00 in Johannesburg")
  assert.ok(c.includes("Hall"))
  assert.ok(!out.includes("min-w-[64px]"), "no clock-dependent numbers in the server HTML (nothing to mismatch)")
  assert.ok(!h2s(out).includes("Friday Night"), "the event name is not a page heading")
  const second = page({}, ALL_ON, { events: [ev("e1", "First Night"), ev("e2", "Second Night")] })
  assert.ok(second.slice(second.indexOf('aria-label="Next event"')).includes("First Night"))
  assert.ok(!page({}, ALL_ON, { events: [] }).includes('aria-label="Next event"'), "no upcoming event = no countdown")
  assert.ok(!page({}, without("countdown")).includes('aria-label="Next event"'))
})

check("line-up: acts for the next event plus acts for every event, and nothing for other events", () => {
  const s = un(section(page(), "lineup"))
  assert.ok(h2s(page()).includes("Line-up"))
  assert.ok(s.includes("DJ Thandi") && s.includes("Headliner · 23:00") && s.includes("MC Sipho"))
  assert.ok(!s.includes("Later Act"), "tied to a later event")
  assert.ok(s.includes("For Friday Night"), "says which event when acts are tied to it")
  assert.ok(s.includes(">D<"), "an initial stands in when there is no photo")
  const later = un(section(page({}, ALL_ON, { events: [ev("e2", "Second Night")] }), "lineup"))
  assert.ok(later.includes("Later Act") && later.includes("DJ Thandi") && !later.includes("MC Sipho"), "follows whichever event is next")
  const none = un(section(page({}, ALL_ON, { events: [] }), "lineup"))
  assert.ok(none.includes("DJ Thandi") && !none.includes("MC Sipho") && !none.includes("Later Act"), "no events = only the every-event acts")
  assert.ok(!page({ lineup: [] }).includes('id="lineup"'))
  assert.ok(!page({}, without("lineup")).includes('id="lineup"'))
  assert.ok(section(page({ lineup: [{ name: "Pic", role: "", photoUrl: "https://x.example/p.jpg", eventId: "" }] }), "lineup").includes('<img src="https://x.example/p.jpg"'))
  assert.ok(!section(page({ lineup: [{ name: "Bad", role: "", photoUrl: "javascript:alert(1)", eventId: "" }] }), "lineup").includes("javascript:"))
})

check("add to calendar: a file link and a Google Calendar link for every event, built from the event itself", () => {
  const out = un(page({}, ALL_ON, { events: [ev("e1", "Friday Night"), ev("e2", "Second Night")] }))
  assert.ok(out.includes('href="/api/site/ics?slug=shop&event=e1"') && out.includes('href="/api/site/ics?slug=shop&event=e2"'))
  assert.ok(out.includes("https://calendar.google.com/calendar/render?action=TEMPLATE&text=Friday+Night&dates=20270108T200000Z%2F20270109T010000Z&location=Hall"))
  assert.ok(out.includes("Add to calendar<span class=\"sr-only\"> (Friday Night)</span>"))
  assert.ok(!page({}, without("calendar")).includes("/api/site/ics"))
  const evil = un(page({}, ALL_ON, { events: [ev("e<1>", 'Tom "&" Jerry')] }))
  assert.ok(!evil.includes('event=e<1>'), "ids are URL-encoded")
})

check("waitlist: only on a sold-out event, opens WhatsApp, and is honest about being manual", () => {
  const sold = un(page({}, ALL_ON, { events: [ev("e1", "Friday Night", { tickets: soldOut })] }))
  assert.ok(sold.includes("Sold out") && sold.includes("Join the waitlist"))
  assert.ok(sold.includes(`href="https://wa.me/27821234567?text=${encodeURIComponent("Hi, please add me to the waitlist for Friday Night.")}"`))
  assert.ok(!page().includes("Join the waitlist"), "tickets still on sale")
  const noSwitch = page({}, without("waitlist"), { events: [ev("e1", "Friday Night", { tickets: soldOut })] })
  assert.ok(noSwitch.includes("Sold out") && !noSwitch.includes("Join the waitlist"))
  assert.ok(!page({ whatsappNumber: "" }, ALL_ON, { events: [ev("e1", "Friday Night", { tickets: soldOut })] }).includes("Join the waitlist"))
  assert.ok(page({ buttons: { waitlist: "Tell me if more come" } }, ALL_ON, { events: [ev("e1", "Friday Night", { tickets: soldOut })] }).includes("Tell me if more come"))
})

check("venue: the next event's real place, directions link, map, and the owner's notes (escaped)", () => {
  const out = page()
  const v = un(section(out, "venue"))
  assert.ok(h2s(out).includes("Getting there"))
  assert.ok(v.includes("Friday Night") && v.includes("Hall"))
  assert.ok(v.includes('href="https://www.google.com/maps/dir/?api=1&destination=Hall"') && v.includes("Get directions"))
  assert.ok(v.includes("Parking behind the building.") && v.includes("E-hailing drop-off at the main gate."))
  assert.ok(v.includes('title="Map: Hall"'), "the event's place differs from the business address, so it gets its own map")
  const same = un(section(page({}, ALL_ON, { events: [ev("e1", "Friday Night", { location: "1 Main Rd, Cape Town" })] }), "venue"))
  assert.ok(!same.includes("<iframe"), "no second map when the Find us map already shows this place")
  const noEvents = un(section(page({}, ALL_ON, { events: [] }), "venue"))
  assert.ok(noEvents.includes("1 Main Rd, Cape Town") && noEvents.includes("destination=1%20Main%20Rd%2C%20Cape%20Town"), "falls back to the business address")
  assert.ok(!page({ address: "", directions: "" }, ALL_ON, { events: [ev("e1", "x", { location: null })] }).includes('id="venue"'), "nothing to say = no section")
  assert.ok(page({ directions: "Use the blue door." }, ALL_ON, { events: [] }).includes("Use the blue door."))
  const evil = page({ directions: "<script>alert(1)</script>" })
  assert.ok(!evil.includes("<script>alert(1)") && evil.includes("&lt;script&gt;"))
  assert.ok(!page({}, without("venue")).includes('id="venue"'))
})

check("past events: finished nights with a flyer, plus the owner's photos; unsafe pictures never show", () => {
  const out = page()
  const s = un(section(out, "past"))
  assert.ok(h2s(out).includes("Past events"))
  assert.match(s, /<img src="https:\/\/x\.example\/nye\.jpg" alt="Flyer: NYE 2026"/)
  assert.ok(s.includes("December 2026"))
  assert.match(s, /<img src="https:\/\/x\.example\/n1\.jpg" alt="New Year's Eve"/)
  assert.ok(section(page({ eventPhotos: [] }), "past").includes("Flyer: NYE 2026"), "flyers alone are enough")
  assert.ok(section(page({}, ALL_ON, { pastEvents: [] }), "past").includes("n1.jpg"), "photos alone are enough")
  assert.ok(!page({ eventPhotos: [] }, ALL_ON, { pastEvents: [] }).includes('id="past"'), "nothing to show = no section")
  assert.ok(!page({ eventPhotos: [{ url: "http://insecure.example/p.jpg", caption: "x" }] }, ALL_ON, { pastEvents: [] }).includes('id="past"'))
  assert.ok(!page({}, without("pastEvents")).includes('id="past"'))
})

check("the new Events sections move and rename like any other", () => {
  const heads = h2s(page({ layout: { order: ["venue", "past", "lineup"], titles: { venue: "How to find us", past: "Our nights" } } }))
  assert.deepEqual(heads.slice(0, 3), ["How to find us", "Our nights", "Line-up"])
})

check("an Events page that has switched nothing new on is unchanged by all this", () => {
  const OLD = without("countdown", "lineup", "calendar", "waitlist", "venue", "pastEvents")
  const out = page({}, OLD)
  for (const s of ['aria-label="Next event"', 'id="lineup"', 'id="venue"', 'id="past"', "/api/site/ics", "calendar.google.com"]) assert.ok(!out.includes(s), s)
})

for (const t of ["booking", "shisha", "orders"] as const) {
  check(`${t}: none of the Events extras ever appear`, () => {
    const out = html(t, raw({}, ALL_ON), false)
    for (const s of ['aria-label="Next event"', 'id="lineup"', 'id="venue"', 'id="past"', "/api/site/ics", "Join the waitlist"]) assert.ok(!out.includes(s), s)
  })
}

check("event banners: shown whole, full width for the next event and beside the details for the rest; no banner = the plain card", () => {
  const out = page({}, ALL_ON, { events: [ev("e1", "First Night", { imageUrl: "https://x.example/b1.jpg" }), ev("e2", "Second Night", { imageUrl: "https://x.example/b2.jpg" }), ev("e3", "Third Night")] })
  const s = un(section(out, "events"))
  const cards = s.split("<article").slice(1)
  assert.equal(cards.length, 3)
  assert.ok(cards[0].includes('src="https://x.example/b1.jpg"') && cards[0].includes('alt="Banner for First Night"'))
  assert.ok(cards[0].includes("aspect-video w-full") && !cards[0].includes("sm:w-80"), "the next event's banner is full width")
  assert.ok(cards[0].includes('loading="eager"') && cards[1].includes('loading="lazy"'), "only the first banner loads eagerly")
  assert.ok(cards[1].includes("sm:flex-row") && cards[1].includes("sm:w-80"), "later events put the banner beside the details")
  assert.ok(!cards[2].includes("<img"), "an event with no banner has no picture")
  assert.ok(!s.includes("h-[76px] w-[76px]"), "the old 76px thumbnail is gone")
  for (const c of cards) assert.ok(c.includes("Add to calendar") || c.includes("Buy tickets") || c.includes("Hall"), "details still render")
})

check("table banners: the package's own picture, else its event's banner, else nothing", () => {
  const pk = (id: string, extra: object) => ({ id, name: "VIP " + id, description: "x", price: 500, tabCredit: 0, seats: 6, benefits: [], imageUrl: null, eventName: "Friday Night", eventImageUrl: null, ...extra })
  const out = un(section(page({}, ALL_ON, { packages: [pk("a", { imageUrl: "https://x.example/own.jpg", eventImageUrl: "https://x.example/ev.jpg" }), pk("b", { eventImageUrl: "https://x.example/ev.jpg" }), pk("c", {})] }), "tables"))
  const cards = out.split("<article").slice(1)
  assert.ok(cards[0].includes("https://x.example/own.jpg") && !cards[0].includes("ev.jpg"), "its own picture wins")
  assert.ok(cards[1].includes("https://x.example/ev.jpg") && cards[1].includes('alt="Banner for Friday Night"'), "falls back to the event banner")
  assert.ok(!cards[2].includes("<img"), "neither = no picture")
  assert.ok(cards[0].includes("aspect-video") && !out.includes("h-36"), "16:9, not a fixed-height strip")
})

check("past events: flyers are shown 16:9, not cropped to a square", () => {
  const out = section(page(), "past")
  assert.ok(out.includes("aspect-video") && !out.includes("aspect-square"))
})

check("small versions: pictures with one get a srcset so phones and small cards load the 640px file; older ones don't", () => {
  const lg = "https://x.example/storage/event-banners/T/E/a-lg.webp", sm = "https://x.example/storage/event-banners/T/E/a-sm.webp"
  const s = un(section(page({}, ALL_ON, { events: [ev("e1", "First", { imageUrl: lg }), ev("e2", "Second", { imageUrl: lg }), ev("e3", "Old", { imageUrl: "https://x.example/old.jpg" })] }), "events"))
  const cards = s.split("<article").slice(1)
  assert.ok(cards[0].includes(`srcSet="${sm} 640w, ${lg} 1600w"`) && cards[0].includes(`src="${lg}"`) && cards[0].includes("(min-width: 1024px) 36rem, 100vw"))
  assert.ok(cards[1].includes("(min-width: 640px) 20rem, 100vw"), "later events are shown at 20rem on desktop")
  assert.ok(cards[2].includes('src="https://x.example/old.jpg"') && !cards[2].includes("srcSet"), "no small file = plain src")
  const past = un(section(page({}, ALL_ON, { pastEvents: [{ id: "p", name: "NYE", startTime: "2026-12-31T20:00:00Z", location: null, imageUrl: lg }] }), "past"))
  assert.ok(past.includes(`srcSet="${sm} 640w`), "past-event flyers use it too")
})

console.log(failed ? `\n${failed} FAILED` : "\nall events extras render checks passed")
process.exit(failed ? 1 : 0)
