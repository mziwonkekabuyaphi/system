// tools/site-render-check/harness.tsx
//
// A sample shop with every section filled in, and a way to render a template to HTML. Used by test-layout.tsx.
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
const ROOT = process.cwd()
// The repo's own React for the components AND the renderer (a second copy breaks hooks).
const { renderToStaticMarkup } = require(`${ROOT}/node_modules/react-dom/server`)
const React = require(`${ROOT}/node_modules/react`)
const { sanitizeContent } = require(`${ROOT}/lib/site/types`)

const TEMPLATES: Record<string, any> = {
  booking: require(`${ROOT}/components/site/BookingTemplate`).BookingTemplate,
  shisha: require(`${ROOT}/components/site/ShishaTemplate`).ShishaTemplate,
  events: require(`${ROOT}/components/site/EventsTemplate`).EventsTemplate,
  orders: require(`${ROOT}/components/site/OrdersTemplate`).OrdersTemplate,
}

export const ALL_SWITCHES_ON = [
  "menu", "areas", "hours", "gallery", "contact", "events", "packages", "services", "offer", "highlights", "howItWorks", "team",
  "testimonials", "faqs", "social", "map", "mixes", "happyHour", "reserve", "builder", "flavourFilter", "ageNotice", "firstTimer",
  "announcement", "openNow", "ticketsLeft",
  "trust", "video", "googleReviews", "whatsappBubble", "perk", "download", "popup",
  "staffPicker", "beforeAfter", "bookingPolicy", "serviceEstimates", "bundles",
  "specials", "soldOutBadge", "pairings", "stampCard", "busyStatus", "groupBooking",
  "countdown", "lineup", "calendar", "waitlist", "venue", "pastEvents",
]

/** Raw (unsanitised) content for a fully filled-in shop. */
export function rawContent(extra: Record<string, unknown> = {}, switchesOn: string[] = ALL_SWITCHES_ON) {
  const show: Record<string, boolean> = {}
  for (const k of switchesOn) show[k] = true
  return {
    headline: "Hello Shop", subheadline: "Sub line", about: "About us", address: "1 Main Rd, Cape Town", whatsappNumber: "27821234567",
    gallery: ["https://x.example/a.jpg"], team: [{ name: "Ann", role: "Boss", photoUrl: "", staffId: "st1" }, { name: "Bo", role: "Junior", photoUrl: "" }],
    testimonials: [{ name: "Tee", quote: "Great", rating: 5 }], faqs: [{ q: "Why?", a: "Because." }],
    highlights: [{ title: "Fast", text: "Quick" }], mixes: [{ name: "Mint", blend: "mint", price: "R90", badge: "" }],
    offer: { title: "Deal", text: "10% off", code: "X" }, social: { instagram: "shop" }, announcement: { text: "Closed Monday" },
    trust: ["halaal", "wifi"], video: { url: "https://youtu.be/dQw4w9WgXcQ", title: "Tour" },
    googleReviews: { url: "https://g.page/r/abc", rating: 4.8, count: 212 },
    perk: { title: "Gift vouchers", text: "Give a treat", buttonLabel: "Buy a voucher", message: "Hi, a voucher please" },
    download: { label: "Download our menu", url: "https://files.example/menu.pdf" },
    beforeAfter: [{ before: "https://x.example/b1.jpg", after: "https://x.example/a1.jpg", caption: "Balayage" }],
    bundles: [{ slot: 1, name: "Cut + Beard", description: "Our favourite pair", serviceIds: ["s1", "s2"] }],
    policyNote: "No-shows lose their deposit.",
    specials: [{ slot: 1, kind: "tonight", title: "Double Apple + Mint", text: "Only tonight", productId: "m1" }],
    pairings: [{ mix: "Double Apple", drink: "Iced Mint Tea", note: "Fresh and cool" }],
    stampCard: { goal: 8, reward: "a free hookah", text: "One stamp per hookah.", buttonLabel: "" },
    groupBooking: { title: "", intro: "", minGuests: 6 },
    lineup: [{ name: "DJ Thandi", role: "Headliner · 23:00", photoUrl: "", eventId: "" }, { name: "MC Sipho", role: "Host", photoUrl: "", eventId: "e1" }, { name: "Later Act", role: "Support", photoUrl: "", eventId: "e2" }],
    eventPhotos: [{ url: "https://x.example/n1.jpg", caption: "New Year's Eve" }],
    directions: "Parking behind the building.\nE-hailing drop-off at the main gate.",
    bubble: { side: "right", greeting: "Chat with us", message: "" }, popup: { title: "10% off", text: "First visit", code: "W10", buttonLabel: "Claim", message: "" },
    show, ...extra,
  }
}

function sampleSite(template: string, raw: unknown, overrides: Record<string, unknown> = {}): any {
  return {
    template, tenantId: "t", slug: "shop", name: "Shop", logoUrl: null, accent: "#C8553D", currency: "ZAR", timezone: "Africa/Johannesburg",
    content: sanitizeContent(raw, "Shop", template),
    menu: [{ id: "m1", name: "Double apple", price: 120 }],
    menuSoldOut: template === "shisha" ? [{ id: "m9", name: "Blueberry", price: 110 }] : [], areas: [{ id: "a1", name: "Patio" }],
    events: [{ id: "e1", name: "Friday Night", description: "d", location: "Hall", startTime: "2027-01-08T20:00:00Z", endTime: "2027-01-09T01:00:00Z", imageUrl: null, tickets: [{ id: "k", name: "GA", price: 100, soldOut: false, left: 5 }] }],
    packages: [{ id: "p1", name: "VIP", description: "x", price: 500, tabCredit: 100, seats: 6, benefits: ["Bottle"], imageUrl: null, eventName: null }],
    services: [{ id: "s1", name: "Cut", price: 100, durationMinutes: 30 }, { id: "s2", name: "Beard", price: 60, durationMinutes: 15 }],
    pastEvents: template === "events" ? [{ id: "pe1", name: "NYE 2026", startTime: "2026-12-31T20:00:00Z", location: "The Hall", imageUrl: "https://x.example/nye.jpg" }] : [],
    staff: template === "booking" ? [{ id: "st1", name: "Ann Smith" }] : [],
    bookingPolicy: template === "booking" ? { timing: "deposit", depositType: "percentage", depositValue: 30, deadlineMinutes: 60, refundMode: "full", refundPercent: null, refundNote: "Late cancellations lose the deposit.", cancellationWindowMinutes: 120 } : null,
    maxServices: { booking: template === "booking" ? 3 : 1, queue: template === "booking" ? 3 : 1 },
    businessHours: [{ label: "Mon-Fri", value: "09:00-17:00" }], canBook: true, canQueue: true, canonicalHost: null, removePoweredBy: false,
    catalogue: [{ key: "c", label: "Mains", ageRestricted: false, items: [{ id: "i1", name: "Burger", description: null, price: 80 }] }],
    deliveryAreas: [{ id: "d1", name: "CBD", fee: 20, freeOver: null }],
    orderInfo: { collection: true, delivery: true, dineIn: false, collectionInstructions: "Ask at the door", deliveryMinutes: 40, prepMinutes: 15, minOrder: null },
    ...overrides,
  }
}

export const renderTemplate = (template: string, raw: unknown, preview = false, siteOverrides: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(React.createElement(TEMPLATES[template], { site: sampleSite(template, raw, siteOverrides), preview }))
