// tools/check-site-sections.ts
//
// Run:  npx tsx --tsconfig tsconfig.json tools/check-site-sections.ts
// Fails (exit 1) if the landing-page section registry drifted from SHOW_KEYS, or if the announcement bar, the
// SEO fields or the sanitiser misbehave. No database, no network.

import assert from "node:assert/strict"
import fs from "node:fs"

import { announcementKey, announcementState, todayIn } from "../lib/site/announcement"
import { resolvePreset } from "../lib/kiosk/preset"
import { matchStaffRequest } from "../lib/services/shared/staff-request"
import { bundleQuery, resolveBundle } from "../lib/site/bundles"
import { busyLevel, countFreeDevices } from "../lib/site/busy"
import { countdownParts } from "../lib/site/countdown"
import { buildIcs, foldLine, googleCalendarUrl, icsDate, icsEscape, icsFileName } from "../lib/site/ics"
import { directionsUrl, sameVenue } from "../lib/site/maps"
import { estimateText } from "../lib/site/estimates"
import { formatSpan, policyLines, type SiteBookingPolicy } from "../lib/site/policy"
import { describeSchedule, isAlways, scheduleState, weekdayIn } from "../lib/site/schedule"
import { cleanVideoUrl, videoEmbedSrc } from "../lib/site/video"
import { BLOCKS, BLOCK_IDS, isDefaultLayout, navOrderOf, resolveOrder, titleOf } from "../lib/site/layout"
import { SECTION_REGISTRY, registryProblems, sectionsFor, supports } from "../lib/site/sections"
import { resolveSeo } from "../lib/site/seo"
import { SHOW_KEYS, TEMPLATES, TRUST_BADGES, TRUST_GROUPS, contentImages, defaultContent, sanitizeContent } from "../lib/site/types"

let failed = 0
function check(name: string, fn: () => void) {
  try {
    fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    failed++
    console.log(`FAIL ${name}\n     ${(e as Error).message}`)
  }
}

const ids = TEMPLATES.map((t) => t.id)

check("registry matches SHOW_KEYS", () => assert.deepEqual(registryProblems(), []))
check("every template offers the shared sections", () => {
  for (const t of ids) for (const k of ["announcement", "offer", "highlights", "team", "testimonials", "faqs", "map", "social", "openNow"] as const) assert.ok(supports(t, k), `${t} / ${k}`)
})
check("template-specific sections stay specific", () => {
  assert.ok(supports("events", "ticketsLeft") && !supports("orders", "ticketsLeft"))
  assert.ok(supports("shisha", "builder") && !supports("booking", "builder"))
  assert.ok(supports("booking", "queueStatus") && !supports("events", "queueStatus"))
})
check("basic switches per template match what the panel showed before", () => {
  const keys = (t: (typeof ids)[number]) => sectionsFor(t, "basic").map((d) => d.key).join(",")
  assert.equal(keys("shisha"), "menu,areas,hours,gallery,contact")
  assert.equal(keys("orders"), "menu,areas,hours,gallery,contact")
  assert.equal(keys("booking"), "services,hours,gallery,contact")
  assert.equal(keys("events"), "events,packages,hours,gallery,contact")
  assert.equal(sectionsFor("orders", "basic")[1].text, "Delivery areas and fees")
  assert.equal(sectionsFor("shisha", "basic")[1].text, "Where to sit (your areas)")
})
check("registry has one row per key", () => assert.equal(SECTION_REGISTRY.length, SHOW_KEYS.length))

check("old pages stay as they were (new switches OFF)", () => {
  for (const t of ids) {
    const c = sanitizeContent({ headline: "Hi", show: { menu: true } }, "Shop", t)
    assert.equal(c.show.announcement, false)
    assert.equal(c.announcement.text, "")
    assert.equal(c.seo.hideFromSearch, false)
  }
})
check("announcement is cleaned", () => {
  const c = sanitizeContent({ announcement: { text: "  Closed Monday  ", tone: "evil", startsOn: "2026-02-30", endsOn: "2026-12-31", linkLabel: "<b>More</b>", linkUrl: "javascript:alert(1)", dismissible: "yes" } }, "S", "booking")
  assert.equal(c.announcement.text, "Closed Monday")
  assert.equal(c.announcement.tone, "info")
  assert.equal(c.announcement.startsOn, "")      // 30 Feb is not a date
  assert.equal(c.announcement.endsOn, "2026-12-31")
  assert.equal(c.announcement.linkUrl, "")
  assert.ok(!c.announcement.linkLabel.includes("<"))
  assert.equal(c.announcement.dismissible, true)  // junk falls back to the default
})
check("announcement dates: inclusive, shop's own time zone", () => {
  const a = { ...defaultContent("S").announcement, text: "x", startsOn: "2026-12-05", endsOn: "2026-12-07" }
  const tz = "Africa/Johannesburg"
  assert.equal(announcementState(a, tz, new Date("2026-12-04T21:59:00Z")), "scheduled") // 23:59 on the 4th SAST
  assert.equal(announcementState(a, tz, new Date("2026-12-04T22:00:00Z")), "live")      // 00:00 on the 5th SAST
  assert.equal(announcementState(a, tz, new Date("2026-12-07T21:59:00Z")), "live")      // last day, 23:59
  assert.equal(announcementState(a, tz, new Date("2026-12-07T22:00:00Z")), "ended")
  assert.equal(announcementState({ ...a, text: "" }, tz), "empty")
  assert.equal(announcementState({ ...a, startsOn: "", endsOn: "" }, tz), "live")
  assert.equal(todayIn("Not/AZone", new Date("2026-12-02T10:00:00Z")), "2026-12-02") // bad zone name does not throw
})
check("a new message shows again for people who closed the old one", () => {
  const a = { ...defaultContent("S").announcement, text: "one" }
  assert.notEqual(announcementKey(a), announcementKey({ ...a, text: "two" }))
  assert.equal(announcementKey(a), announcementKey({ ...a }))
})
check("SEO is cleaned and falls back to the page's own words", () => {
  const c = sanitizeContent({ headline: "Welcome to Glow", subheadline: "Hair and nails", seo: { title: "x".repeat(200), description: "d".repeat(500), imageUrl: "http://nope", hideFromSearch: "true" } }, "Glow", "booking")
  assert.equal(c.seo.title.length, 60)
  assert.equal(c.seo.description.length, 160)
  assert.equal(c.seo.imageUrl, "")
  assert.equal(c.seo.hideFromSearch, false)       // only a real boolean true counts
  const blank = sanitizeContent({ headline: "Welcome to Glow", subheadline: "Hair and nails" }, "Glow", "booking")
  assert.deepEqual(resolveSeo(blank, "Glow"), { title: "Welcome to Glow", description: "Hair and nails" })
  assert.equal(resolveSeo(sanitizeContent({ headline: "Fresh bread", subheadline: "Daily" }, "Mama's", "orders"), "Mama's").title, "Mama's: Fresh bread")
  assert.equal(resolveSeo(sanitizeContent({ seo: { title: "Best hair in Cape Town" } }, "Glow", "booking"), "Glow").title, "Best hair in Cape Town")
})
check("share picture counts as an in-use image (so cleanup keeps it)", () => {
  const c = sanitizeContent({ seo: { imageUrl: "https://x.supabase.co/storage/v1/object/public/site/a.jpg" } }, "S", "orders")
  assert.ok(contentImages(c).includes("https://x.supabase.co/storage/v1/object/public/site/a.jpg"))
})

check("layout: every section of every template is wired into that template's file", () => {
  const files = { booking: "BookingTemplate", shisha: "ShishaTemplate", events: "EventsTemplate", orders: "OrdersTemplate" } as const
  for (const t of ids) {
    const src = fs.readFileSync(`${process.cwd()}/components/site/${files[t]}.tsx`, "utf8")
    for (const b of BLOCKS[t]) {
      if (b.id.startsWith("custom")) assert.ok(src.includes(`slot={${b.id.slice(-1)}}`), `${t}: no <CustomSection slot={${b.id.slice(-1)}}> for "${b.id}"`)
      else if (b.title !== "") assert.ok(src.includes(`title("${b.id}")`), `${t}: no heading wired for "${b.id}" (use title("${b.id}"))`)
      // a section with no heading of its own (title "") must say why in the layout card
      else assert.ok(b.note, `${t}: "${b.id}" has no heading, so it needs a \`note\` for the layout card`)
      assert.ok(new RegExp(`\\n    ${b.id}: \\(`).test(src), `${t}: block "${b.id}" is missing from the blocks list`)
    }
  }
})
check("layout: section switches named in the layout exist and belong to that template", () => {
  for (const t of ids) for (const b of BLOCKS[t]) for (const k of b.showKeys ?? []) {
    assert.ok((SHOW_KEYS as readonly string[]).includes(k), `${t}/${b.id}: unknown switch "${k}"`)
    assert.ok(supports(t, k), `${t}/${b.id}: switch "${k}" is not offered on ${t}`)
  }
})
check("layout: default order has no repeats and only known ids", () => {
  for (const t of ids) {
    const own = BLOCKS[t].map((b) => b.id)
    assert.equal(new Set(own).size, own.length)
    for (const id of own) assert.ok((BLOCK_IDS as readonly string[]).includes(id))
  }
})
check("layout: blank layout = template default; junk is cleaned; titles capped", () => {
  for (const t of ids) {
    const c = sanitizeContent({}, "S", t)
    assert.deepEqual(c.layout, { order: [], titles: {} })
    assert.ok(isDefaultLayout(t, c.layout))
    assert.deepEqual(resolveOrder(t, c.layout.order), BLOCKS[t].map((b) => b.id))
  }
  const j = sanitizeContent({ layout: { order: ["team", "team", "nope", 3, "faq"], titles: { team: "  Our crew  ", faq: "", visit: "v".repeat(300), bogus: "x" } } }, "S", "events")
  assert.deepEqual(j.layout.order, ["team", "faq"])
  assert.deepEqual(Object.keys(j.layout.titles).sort(), ["team", "visit"])
  assert.equal(j.layout.titles.team, "Our crew")
  assert.equal(j.layout.titles.visit?.length, 60)
  assert.equal(titleOf("events", j.layout, "team"), "Our crew")
  assert.equal(titleOf("events", j.layout, "faq"), "Questions, answered")
  assert.ok(!isDefaultLayout("events", j.layout))
})
check("layout: nav keeps its original order until the owner moves a section", () => {
  assert.deepEqual(navOrderOf("shisha", { order: [], titles: {} }).slice(0, 3), ["menu", "mixes", "areas"])
  const moved = sanitizeContent({ layout: { order: ["faq"] } }, "S", "shisha").layout
  assert.equal(navOrderOf("shisha", moved)[0], "faq")
})

check("custom sections: cleaned, capped at 3, slots kept", () => {
  const raw = (extra: object) => ({ title: "T", text: "x", ...extra })
  const c = sanitizeContent({ customSections: [
    raw({ slot: 2, title: "Two", imageUrl: "http://nope", buttonLabel: "<b>Go</b>", buttonUrl: "javascript:alert(1)", imagePosition: "sideways" }),
    raw({ slot: 2, title: "Also two" }),            // taken: moves to the first free slot
    raw({ slot: 9, title: "Out of range" }),        // invalid: first free slot
    raw({ title: "Fourth" }),                       // more than 3: dropped
    "junk", null,
  ] }, "S", "orders")
  assert.deepEqual(c.customSections.map((x) => x.slot), [1, 2, 3])
  assert.equal(c.customSections.find((x) => x.title === "Two")?.slot, 2)
  const two = c.customSections.find((x) => x.slot === 2)!
  assert.equal(two.imageUrl, "")
  assert.equal(two.buttonUrl, "")
  assert.ok(!two.buttonLabel.includes("<"))
  assert.equal(two.imagePosition, "right")
  assert.equal(two.visible, true)
  assert.equal(c.customSections.length, 3)
  // blank sections are kept (the owner may be mid-edit), and old pages have none
  assert.equal(sanitizeContent({ customSections: [{ slot: 1 }] }, "S", "booking").customSections.length, 1)
  assert.deepEqual(sanitizeContent({}, "S", "booking").customSections, [])
  assert.equal(sanitizeContent({ customSections: "nope" }, "S", "booking").customSections.length, 0)
  // the picture counts as in use, so photo cleanup keeps it
  const img = "https://x.supabase.co/storage/v1/object/public/site/c.jpg"
  assert.ok(contentImages(sanitizeContent({ customSections: [{ slot: 1, imageUrl: img }] }, "S", "events")).includes(img))
  // a stray custom title in the layout is ignored (a custom section's title is its own field)
  assert.deepEqual(sanitizeContent({ layout: { titles: { custom1: "x", team: "y" } } }, "S", "events").layout.titles, { team: "y" })
})

check("schedule: junk is cleaned; all seven days = always; dates and weekdays follow the shop's time zone", () => {
  const c = sanitizeContent({ offer: { text: "x", schedule: { startsOn: "2026-02-30", endsOn: "2026-12-31", days: [5, 5, 6, 9, -1, "x", 1.5, 0] } } }, "S", "orders")
  assert.deepEqual(c.offer.schedule, { startsOn: "", endsOn: "2026-12-31", days: [0, 5, 6] })
  assert.deepEqual(sanitizeContent({ perk: { title: "t", schedule: { days: [0, 1, 2, 3, 4, 5, 6] } } }, "S", "booking").perk.schedule.days, [])
  assert.ok(isAlways(sanitizeContent({}, "S", "booking").offer.schedule))
  const tz = "Africa/Johannesburg"
  assert.equal(weekdayIn(tz, new Date("2026-12-04T21:59:00Z")), 5) // Friday 23:59 in Johannesburg
  assert.equal(weekdayIn(tz, new Date("2026-12-04T22:00:00Z")), 6) // Saturday 00:00
  assert.equal(scheduleState({ startsOn: "", endsOn: "", days: [5, 6, 0] }, tz, new Date("2026-12-07T10:00:00Z")), "not-today") // Monday
  assert.equal(describeSchedule({ startsOn: "2026-12-05", endsOn: "", days: [5] }), "Fri, from 2026-12-05")
})
check("video: only YouTube / Vimeo, reduced to a bare id", () => {
  assert.equal(cleanVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ")
  assert.equal(videoEmbedSrc("https://vimeo.com/76979871"), "https://player.vimeo.com/video/76979871?dnt=1")
  for (const bad of ["https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", 'https://youtu.be/dQw4w9WgXcQ"><script>']) assert.equal(cleanVideoUrl(bad), "", bad)
  assert.equal(sanitizeContent({ video: { url: "https://evil.example/x", title: "t" } }, "S", "events").video.url, "")
})
check("extras: Google link allow-list, rating bounds, trust ids, bubble, popup delay, download link", () => {
  const c = sanitizeContent({
    googleReviews: { url: "https://evil.example/r", rating: 4.84, count: 212.9 },
    trust: ["halaal", "halaal", "nope", "wifi", 7],
    bubble: { side: "up", greeting: "", message: "m".repeat(500) },
    popup: { title: "t", delaySeconds: 1 },
    download: { label: "<b>Menu</b>", url: "http://insecure.example/m.pdf" },
    perk: { title: "p", buttonLabel: "x".repeat(99) },
  }, "S", "booking")
  assert.equal(c.googleReviews.url, "")
  assert.equal(c.googleReviews.rating, 4.8)
  assert.equal(c.googleReviews.count, 212)
  assert.deepEqual(c.trust, ["halaal", "wifi"])
  assert.equal(c.bubble.side, "right"); assert.equal(c.bubble.greeting, "Chat with us"); assert.equal(c.bubble.message.length, 200)
  assert.equal(c.popup.delaySeconds, 8)
  assert.equal(c.download.url, ""); assert.ok(!c.download.label.includes("<"))
  assert.ok(c.perk.buttonLabel.length <= 28)
  assert.equal(sanitizeContent({ googleReviews: { url: "https://g.page/r/abc" } }, "S", "booking").googleReviews.url, "https://g.page/r/abc")
  assert.equal(sanitizeContent({ googleReviews: { rating: 9 } }, "S", "booking").googleReviews.rating, 0)
  for (const t of ids) { // old pages: everything new is empty and OFF
    const d = sanitizeContent({ headline: "Hi" }, "S", t)
    for (const k of ["trust", "video", "googleReviews", "whatsappBubble", "perk", "download", "popup"] as const) assert.equal(d.show[k], false, k)
  }
})

check("trust badges: bigger catalogue, ids unique, old ids and order kept, nothing past the cap is lost", () => {
  const ids = TRUST_BADGES.map((b) => b.id)
  assert.equal(new Set(ids).size, ids.length, "badge ids must be unique")
  assert.equal(new Set(TRUST_BADGES.map((b) => b.label.toLowerCase())).size, ids.length, "badge labels must be unique")
  assert.deepEqual(ids.slice(0, 9), ["halaal", "wheelchair", "wifi", "card", "loadshedding", "parking", "outdoor", "kids", "pets"])
  assert.ok(TRUST_BADGES.every((b) => TRUST_GROUPS.some((g) => g.id === b.group)), "every badge sits in a known group")
  assert.ok(ids.length > 20, "catalogue is bigger than the old 20-id cap")
  assert.deepEqual(sanitizeContent({ trust: ids }, "S", "booking").trust, ids) // every badge ticked at once survives
})
check("trust badges: custom ones are plain text, capped, de-duplicated, icon from a fixed set", () => {
  const c = sanitizeContent({
    trustCustom: [
      { label: "  Est.   2009  ", icon: "★" },
      { label: "<b>Free chai</b>", icon: "<script>" },
      { label: "est. 2009", icon: "♥" },            // repeat of the first (any case)
      { label: "Halaal", icon: "✓" },                // repeats a ready-made badge
      { label: "   ", icon: "✓" },                   // blank
      { label: "x".repeat(99), icon: "🔒" },
      null, 7, "nope",
      { label: "Four" }, { label: "Five" }, { label: "Six" }, { label: "Seven" },
    ],
  }, "S", "events")
  assert.deepEqual(c.trustCustom.map((b) => b.label).slice(0, 2), ["Est. 2009", "<b>Free chai</b>"]) // kept as text; React escapes it on the page
  assert.deepEqual(c.trustCustom.map((b) => b.icon).slice(0, 2), ["★", "✓"])                          // unknown icon falls back
  assert.equal(c.trustCustom[2].label.length, 32)
  assert.ok(c.trustCustom.length <= 6)
  assert.ok(!c.trustCustom.some((b) => b.label === "Halaal"))
  assert.deepEqual(sanitizeContent({}, "S", "orders").trustCustom, [])
  assert.deepEqual(sanitizeContent({ trustCustom: "nope" }, "S", "orders").trustCustom, [])
  for (const t of ids) assert.deepEqual(sanitizeContent({ headline: "Hi" }, "S", t).trustCustom, []) // old pages: nothing new
})

check("booking policy: sentences follow the payment screen's wording", () => {
  const R = (n: number) => `R${n}`
  const base: SiteBookingPolicy = { timing: "deposit", depositType: "percentage", depositValue: 30, deadlineMinutes: 60, refundMode: "full", refundPercent: null, refundNote: null, cancellationWindowMinutes: 120 }
  assert.deepEqual(policyLines(base, R), ["A 30% deposit is needed to confirm your booking.", "Pay within 1 hour or the booking is released.", "Cancel at least 2 hours before your appointment for a full refund."])
  assert.deepEqual(policyLines({ ...base, depositType: "fixed", depositValue: 50, deadlineMinutes: null, refundMode: "partial", refundPercent: 50, cancellationWindowMinutes: 1440 }, R), ["A deposit of R50 is needed to confirm your booking.", "Cancel at least 1 day before your appointment and 50% of what you paid is refunded."])
  assert.deepEqual(policyLines({ ...base, timing: "full", deadlineMinutes: 30, refundMode: "none" }, R), ["Payment in full is needed to confirm your booking.", "Pay within 30 minutes or the booking is released.", "Payments are not refundable."])
  assert.deepEqual(policyLines({ ...base, timing: "after_service", refundMode: "full" }, R), ["You pay after your appointment."])
  assert.deepEqual(policyLines({ ...base, refundMode: "full", cancellationWindowMinutes: 0, deadlineMinutes: null }, R).slice(1), ["Cancel before your appointment starts for a full refund."])
  assert.equal(formatSpan(150), "2.5 hours"); assert.equal(formatSpan(1), "1 minute"); assert.equal(formatSpan(10080), "7 days")
})
check("combos: summed price and time, hidden when a service is gone, URL the booking page understands", () => {
  const svc = [{ id: "a", name: "Cut", price: 120, durationMinutes: 30 }, { id: "b", name: "Beard", price: 60.5, durationMinutes: 15 }]
  const r = resolveBundle({ slot: 1, name: "Cut + Beard", description: "", serviceIds: ["a", "b"] }, svc)!
  assert.equal(r.totalPrice, 180.5); assert.equal(r.totalMinutes, 45)
  assert.equal(resolveBundle({ slot: 1, name: "x", description: "", serviceIds: ["a", "gone"] }, svc), null)
  assert.equal(resolveBundle({ slot: 1, name: "x", description: "", serviceIds: ["a"] }, svc), null)
  assert.equal(bundleQuery(["a", "b"], "booking"), "services=a,b&mode=booking")
})
check("service estimate wording: the queue's wait plus the service's own length", () => {
  assert.equal(estimateText(0, 30), "Walk in now · about 30 min")
  assert.equal(estimateText(20, 30), "Join now: about 20 min wait, done in about 50 min")
  assert.equal(estimateText(20, 0), "Join now: about 20 min wait")
})
check("landing-page buttons: the URL preset is checked against the shop's services and limits", () => {
  const offered = [{ id: "a" }, { id: "b" }, { id: "c" }]
  assert.deepEqual(resolvePreset({ service: "a", mode: "queue" }, offered, 1, 1), { id: "a", ids: ["a"], mode: "queue" })
  assert.deepEqual(resolvePreset({ services: "a,b", mode: "booking" }, offered, 3, 1), { id: "a", ids: ["a", "b"], mode: "booking" })
  assert.equal(resolvePreset({ services: "a,b", mode: "booking" }, offered, 1, 1), undefined, "more than the shop allows per booking")
  assert.equal(resolvePreset({ services: "a,b", mode: "queue" }, offered, 3, 1), undefined, "queue has its own limit")
  assert.equal(resolvePreset({ service: "a,zzz", mode: "booking" }, offered, 3, 3), undefined, "one unknown id voids it")
  assert.equal(resolvePreset({ service: "a", mode: "hack" }, offered, 3, 3), undefined)
  assert.equal(resolvePreset({ service: "a" }, offered, 3, 3), undefined)
})
check("landing-page buttons: the kiosk page really passes the preset to KioskApp (this was missing)", () => {
  const page = fs.readFileSync(`${process.cwd()}/app/kiosk/[slug]/page.tsx`, "utf8")
  assert.ok(page.includes("resolvePreset(") && page.includes("presetService={"), "app/kiosk/[slug]/page.tsx must read ?service / ?services / ?mode and pass presetService")
  const app = fs.readFileSync(`${process.cwd()}/components/kiosk/KioskApp.tsx`, "utf8")
  assert.ok(app.includes("presetService.ids"), "KioskApp must accept every service of a combo")
})
check("book with a team member: the WhatsApp sentence is understood by the bot's own staff matcher", () => {
  const staff = [{ id: "s1", name: "Thandi", active: true }, { id: "s2", name: "Sipho Dlamini", active: true }, { id: "s3", name: "Retired Rick", active: false }]
  for (const [name, id] of [["Thandi", "s1"], ["Sipho Dlamini", "s2"]] as const) {
    const m = matchStaffRequest(`Hi, I'd like to book with ${name}.`, staff)
    assert.equal(m.kind, "match", name)
    assert.equal(m.kind === "match" ? m.staff.id : "", id)
  }
})
check("booking extras: content is cleaned, capped, and off by default on old pages", () => {
  const c = sanitizeContent({
    team: [{ name: "Ann", role: "x", staffId: "st-1" }, { name: "Bo", staffId: "<script>" }, { name: "Cy", staffId: 7 }],
    beforeAfter: [{ before: "https://x.example/b.jpg", after: "http://insecure.example/a.jpg", caption: "c".repeat(200) }, { before: "", after: "" }, ...Array.from({ length: 9 }, () => ({ before: "https://x.example/1.jpg", after: "https://x.example/2.jpg" }))],
    bundles: [
      { slot: 2, name: "B2", serviceIds: ["a", "a", "b", "c", "d", "e", "<x>"] },
      { slot: 2, name: "Dup slot", serviceIds: ["a", "b"] },
      { name: "Third" }, { name: "Fourth" }, { name: "Fifth: dropped" },
    ],
    policyNote: "p".repeat(500),
  }, "S", "booking")
  assert.deepEqual(c.team.map((m) => m.staffId), ["st-1", "", ""])
  // like every list on the page: the first 6 entries are read, then empty ones are dropped (so 5 here)
  assert.equal(c.beforeAfter.length, 5); assert.equal(c.beforeAfter[0].caption.length, 80); assert.equal(c.beforeAfter[0].after, "")
  assert.deepEqual(c.bundles.map((b) => b.slot), [1, 2, 3, 4])
  assert.deepEqual(c.bundles.find((b) => b.name === "B2")?.serviceIds, ["a", "b", "c", "d"], "unique, URL-safe ids, at most 4")
  assert.equal(c.bundles.length, 4); assert.equal(c.policyNote.length, 300)
  for (const t of ids) {
    const d = sanitizeContent({ headline: "Hi" }, "S", t)
    for (const k of ["staffPicker", "beforeAfter", "bookingPolicy", "serviceEstimates", "bundles"] as const) assert.equal(d.show[k], false, `${t}/${k}`)
    assert.deepEqual([d.beforeAfter, d.bundles, d.policyNote], [[], [], ""])
  }
  assert.ok(contentImages(c).includes("https://x.example/b.jpg"), "before / after pictures count as in use (photo cleanup keeps them)")
})

check("busy badge: the counter's free-hookah rule, and only ever a level", () => {
  const dev = (id: string, status: string, archived = false) => ({ id, status, archived })
  // d1 free, d2 has a live session, d3 in maintenance (doesn't count), d4 archived (doesn't count)
  const mix = [dev("d1", "available"), dev("d2", "in_use"), dev("d3", "maintenance"), dev("d4", "available", true)]
  assert.deepEqual(countFreeDevices(mix, new Set(["d2"])), { free: 1, total: 2 })
  assert.deepEqual(countFreeDevices([dev("d1", "in_use")], new Set()), { free: 1, total: 1 }, "only a live session makes a hookah occupied, as on the counter")
  assert.equal(busyLevel(1, 2), "quiet"); assert.equal(busyLevel(2, 4), "quiet")
  assert.equal(busyLevel(1, 4), "busy"); assert.equal(busyLevel(1, 8), "busy")
  assert.equal(busyLevel(0, 3), "full")
  assert.equal(busyLevel(0, 0), null, "no hookahs set up = nothing true to say"); assert.equal(busyLevel(NaN, 3), null)
  const route = fs.readFileSync(`${process.cwd()}/app/api/site/status/route.ts`, "utf8")
  assert.ok(route.includes("countFreeDevices(") && route.includes("busyLevel(") && route.includes("SHISHA_LIVE_STATUSES"), "the route must use the shared rule")
  assert.ok(!/busy:\s*\{[^}]*(free|total|count)/.test(route), "the response carries a level, never a count")
})
check("shisha extras: cleaned, capped, linked by safe ids, and off by default on old pages", () => {
  const c = sanitizeContent({
    specials: [
      { slot: 2, kind: "week", title: "t".repeat(200), text: "x", productId: "p-1", schedule: { days: [5, 6, 9] } },
      { slot: 2, kind: "nonsense", productId: "<script>" },
      { title: "third" }, { title: "fourth: dropped" },
    ],
    pairings: [{ mix: "Apple", drink: "Tea", note: "n".repeat(300) }, { mix: "", drink: "" }, ...Array.from({ length: 9 }, () => ({ mix: "M", drink: "D" }))],
    stampCard: { goal: 99, reward: "r".repeat(100), text: "t".repeat(300), buttonLabel: "<b>Ask</b>" },
    groupBooking: { title: "g".repeat(100), intro: "i".repeat(400), minGuests: 1 },
  }, "S", "shisha")
  assert.deepEqual(c.specials.map((x) => x.slot), [1, 2, 3])
  const two = c.specials.find((x) => x.slot === 2)!
  assert.equal(two.kind, "week"); assert.equal(two.title.length, 60); assert.equal(two.productId, "p-1"); assert.deepEqual(two.schedule.days, [5, 6])
  const first = c.specials.find((x) => x.title === "")!
  assert.equal(first.kind, "tonight"); assert.equal(first.productId, "", "an unsafe id is dropped")
  assert.equal(c.pairings.length, 5, "first 6 entries read, empty ones dropped"); assert.equal(c.pairings[0].note.length, 100)
  assert.equal(c.stampCard.goal, 8); assert.equal(c.stampCard.reward.length, 40); assert.equal(c.stampCard.text.length, 160); assert.ok(!c.stampCard.buttonLabel.includes("<"))
  assert.equal(c.groupBooking.title.length, 60); assert.equal(c.groupBooking.intro.length, 200); assert.equal(c.groupBooking.minGuests, 6)
  assert.equal(sanitizeContent({ stampCard: { goal: 12 } }, "S", "shisha").stampCard.goal, 12)
  for (const t of ids) {
    const d = sanitizeContent({ headline: "Hi" }, "S", t)
    for (const k of ["specials", "soldOutBadge", "pairings", "stampCard", "busyStatus", "groupBooking"] as const) assert.equal(d.show[k], false, `${t}/${k}`)
    assert.deepEqual([d.specials, d.pairings, d.stampCard.goal, d.groupBooking.minGuests], [[], [], 8, 6])
  }
})

check("calendar file: standard escaping, CRLF lines, 75-byte folding, and text can't inject calendar lines", () => {
  const start = new Date("2027-01-08T18:00:00Z")
  assert.equal(icsDate(start), "20270108T180000Z")
  assert.equal(icsEscape("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne")
  assert.equal(icsEscape("x\u0000y\u0007z"), "xyz")
  const ics = buildIcs({ id: "ev-1", name: "Friday Night, Live", description: "Doors 8pm;\nBring ID", location: "The Hall, 1 Long St", start, end: new Date("2027-01-08T23:00:00Z") }, new Date("2026-12-01T10:00:00Z"))
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"))
  for (const l of ["VERSION:2.0", "DTSTAMP:20261201T100000Z", "DTSTART:20270108T180000Z", "DTEND:20270108T230000Z", "SUMMARY:Friday Night\\, Live", "LOCATION:The Hall\\, 1 Long St", "DESCRIPTION:Doors 8pm\\;\\nBring ID", "UID:ev-1@zozoweb"]) assert.ok(ics.includes(l), l)
  assert.ok(!/[^\r]\n/.test(ics), "every line ends CRLF")
  assert.ok(buildIcs({ id: "x", name: "n", start }).includes("DTEND:20270108T220000Z"), "no end time: +4 hours")
  assert.ok(buildIcs({ id: "x", name: "n", start, end: new Date("2020-01-01T00:00:00Z") }).includes("DTEND:20270108T220000Z"), "an end before the start is ignored")
  const evil = buildIcs({ id: "x", name: "Party\r\nATTENDEE:mailto:evil@example.com\r\nEND:VEVENT", start })
  const lines = evil.replace(/\r\n /g, "").split("\r\n")
  assert.equal(lines.filter((l) => l === "END:VEVENT").length, 1); assert.ok(!lines.some((l) => l.startsWith("ATTENDEE")))
  const long = foldLine("SUMMARY:" + "é".repeat(100))
  for (const part of long.split("\r\n")) assert.ok(new TextEncoder().encode(part).length <= 75)
  assert.equal(long.replace(/\r\n /g, ""), "SUMMARY:" + "é".repeat(100))
  const g = googleCalendarUrl({ id: "x", name: "A&B night", location: "Hall", start })
  assert.ok(g.startsWith("https://calendar.google.com/calendar/render?") && g.includes("dates=20270108T180000Z%2F20270108T220000Z") && g.includes("text=A%26B+night"))
  assert.equal(icsFileName("Friday Night: Live! ★"), "Friday-Night-Live.ics"); assert.equal(icsFileName("★★★"), "event.ics")
})
check("countdown and venue maps: clock maths, and Google-only links", () => {
  const s0 = Date.parse("2027-01-08T18:00:00Z")
  assert.deepEqual(countdownParts(s0 - (3 * 86400 + 4 * 3600 + 12 * 60 + 5) * 1000, s0, null), { state: "before", days: 3, hours: 4, minutes: 12, seconds: 5 })
  assert.equal(countdownParts(s0, s0, null).state, "now"); assert.equal(countdownParts(s0 + 3_600_000, s0, s0 + 7_200_000).state, "now")
  assert.equal(countdownParts(s0 + 7_200_000, s0, s0 + 7_200_000).state, "over"); assert.equal(countdownParts(s0 + 6 * 3_600_000, s0, null).state, "over")
  assert.equal(directionsUrl("The Hall, 1 Long St"), "https://www.google.com/maps/dir/?api=1&destination=The%20Hall%2C%201%20Long%20St")
  assert.ok(sameVenue("12 Long St, Cape Town", "12 long st cape town")); assert.ok(sameVenue("The Hall, 12 Long St, Cape Town", "12 Long St"))
  assert.ok(!sameVenue("Club A", "Club B")); assert.ok(!sameVenue("", "x"))
})
check("calendar endpoint: published, switched on, own active event, uniform 404s (source guard)", () => {
  const r = fs.readFileSync(`${process.cwd()}/app/api/site/ics/route.ts`, "utf8")
  for (const needle of ["SLUG.test(slug)", "EVENT_ID.test(eventId)", "site?.is_published", ".show.calendar", '.eq("tenant_id", tenantId)', '.eq("status", "active")', "isModuleEnabled(tenantId, \"events\")", "allowed(ip)", "nosniff"]) assert.ok(r.includes(needle), `route must contain ${needle}`)
})
check("events extras: content is cleaned, capped, ids URL-safe, and everything is off by default on old pages", () => {
  const c = sanitizeContent({
    lineup: [{ name: "DJ", role: "r".repeat(100), photoUrl: "http://insecure.example/p.jpg", eventId: "e-1" }, { name: "", role: "no name: dropped" }, { name: "Bad id", eventId: "<script>" }, ...Array.from({ length: 15 }, (_, i) => ({ name: `Act ${i}` }))],
    eventPhotos: [{ url: "https://x.example/1.jpg", caption: "c".repeat(200) }, { url: "http://insecure.example/2.jpg" }, { url: "javascript:alert(1)" }, ...Array.from({ length: 15 }, () => ({ url: "https://x.example/n.jpg" }))],
    directions: "d".repeat(900),
  }, "S", "events")
  assert.equal(c.lineup.length, 11, "first 12 read, nameless dropped")
  assert.equal(c.lineup[0].role.length, 40); assert.equal(c.lineup[0].photoUrl, ""); assert.equal(c.lineup[0].eventId, "e-1"); assert.equal(c.lineup[1].eventId, "")
  assert.equal(c.eventPhotos.length, 10, "first 12 read, unsafe ones dropped"); assert.equal(c.eventPhotos[0].caption.length, 80)
  assert.equal(c.directions.length, 500)
  for (const t of ids) {
    const d = sanitizeContent({ headline: "Hi" }, "S", t)
    for (const k of ["countdown", "lineup", "calendar", "waitlist", "venue", "pastEvents"] as const) assert.equal(d.show[k], false, `${t}/${k}`)
    assert.deepEqual([d.lineup, d.eventPhotos, d.directions], [[], [], ""])
  }
  const img = "https://x.supabase.co/storage/v1/object/public/site/n.jpg"
  assert.ok(contentImages(sanitizeContent({ eventPhotos: [{ url: img }], lineup: [{ name: "A", photoUrl: img + "2" }] }, "S", "events")).includes(img), "photos count as in use")
})

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed")
process.exit(failed ? 1 : 0)
