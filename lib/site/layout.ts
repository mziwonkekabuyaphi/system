// lib/site/layout.ts
//
// Page layout for a landing page: which order the body sections appear in, and what each section is called.
// The hero at the top and the social links / footer at the bottom always stay where they are; owners move the
// sections in between and can retitle them ("Meet the team" -> "Our barbers").
//
//   - Nothing saved (order: [], titles: {}) = exactly the layout each template had before this existed.
//   - Every template lists its own sections below, in its default order, with the heading it has always used.
//   - A section the owner switched off (or that has no content) is simply skipped on the page, wherever it sits in the order.
//   - Types only come in from ./types, so this file has no runtime dependency on it.

import type { ShowKey, SiteTemplate } from "./types"

export const BLOCK_IDS = [
  "why", "how", "services", "events", "tables", "menu", "delivery", "mixes", "first", "areas",
  "team", "gallery", "reserve", "reviews", "faq", "custom1", "custom2", "custom3", "visit", "cta",
  "trust", "video", "rate", "perk", "download",
  "results", "policy", "bundles",
  "specials", "pairings", "stamps", "group",
  "countdown", "lineup", "venue", "past",
  "again", "deals", "fees", "later",
  "signup",
] as const
export type BlockId = (typeof BLOCK_IDS)[number]
export const isBlockId = (v: unknown): v is BlockId => typeof v === "string" && (BLOCK_IDS as readonly string[]).includes(v)

/** The owner's own sections ("Custom sections" in the editor) sit in the layout like any other: custom1 to custom3. */
export const CUSTOM_SLOTS = [1, 2, 3] as const
export type CustomSlot = (typeof CUSTOM_SLOTS)[number]
export const customBlockId = (slot: CustomSlot): BlockId => `custom${slot}`
export const isCustomBlock = (id: string): boolean => /^custom[123]$/.test(id)

export interface SiteLayout {
  /** Section order, top to bottom. Empty = the template's own default order. */
  order: BlockId[]
  /** Owner's own section headings. A missing id uses the template's default heading. */
  titles: Partial<Record<BlockId, string>>
}
export const TITLE_MAX = 60

export interface BlockDef {
  id: BlockId
  /** Name in the editor list. */
  label: string
  /** The heading the template has always shown for this section. */
  title: string
  /** The section shows only while at least one of these switches is on. null = always (nothing to switch off). */
  showKeys: ShowKey[] | null
  /** For a section with no heading of its own to rename: what the editor says instead of a title box. */
  note?: string
}

const WHY: Omit<BlockDef, "title"> = { id: "why", label: "Why choose us", showKeys: ["highlights"] }
const TEAM: Omit<BlockDef, "title"> = { id: "team", label: "Team", showKeys: ["team"] }
const GALLERY: Omit<BlockDef, "title"> = { id: "gallery", label: "Photo gallery", showKeys: ["gallery"] }
const REVIEWS: Omit<BlockDef, "title"> = { id: "reviews", label: "Customer reviews", showKeys: ["testimonials"] }
const FAQ: Omit<BlockDef, "title"> = { id: "faq", label: "Questions and answers", showKeys: ["faqs"] }
const VISIT: Omit<BlockDef, "title"> = { id: "visit", label: "Hours, address and map", showKeys: ["hours", "contact", "map"] }
/** Sections added in Phase 5. A title of "" means the section has no heading of its own to rename (see `note`). */
const TRUST: BlockDef = { id: "trust", label: "Trust badges", title: "", showKeys: ["trust"], note: "No heading, just the badges." }
const VIDEO: BlockDef = { id: "video", label: "Video", title: "See it for yourself", showKeys: ["video"] }
const RATE: BlockDef = { id: "rate", label: "Google reviews", title: "Our Google reviews", showKeys: ["googleReviews"] }
const PERK: BlockDef = { id: "perk", label: "Gift voucher / loyalty card", title: "", showKeys: ["perk"], note: "Write its title in “Gift voucher or loyalty card” above." }
/** Every template: the "Join our list" form. */
const SIGNUP: BlockDef = { id: "signup", label: "Join our list (WhatsApp)", title: "Stay in the loop", showKeys: ["newsletter"] }
/** Orders only. */
const AGAIN: BlockDef = { id: "again", label: "Order again", title: "Ordered before?", showKeys: ["reorder"] }
const DEALS: BlockDef = { id: "deals", label: "Meal deals", title: "Meal deals", showKeys: ["mealDeals"] }
const FEES: BlockDef = { id: "fees", label: "Delivery fee checker", title: "Check your delivery fee", showKeys: ["feeChecker"] }
const LATER: BlockDef = { id: "later", label: "Order for later", title: "Order for later", showKeys: ["preorder"] }
/** Events only. */
const COUNTDOWN: BlockDef = { id: "countdown", label: "Countdown to the next event", title: "", showKeys: ["countdown"], note: "No heading, just the countdown." }
const LINEUP: BlockDef = { id: "lineup", label: "Line-up", title: "Line-up", showKeys: ["lineup"] }
const VENUE: BlockDef = { id: "venue", label: "Getting there", title: "Getting there", showKeys: ["venue"] }
const PAST: BlockDef = { id: "past", label: "Past events", title: "Past events", showKeys: ["pastEvents"] }
/** Shisha only. */
const SPECIALS: BlockDef = { id: "specials", label: "Specials", title: "Specials", showKeys: ["specials"] }
const PAIRINGS: BlockDef = { id: "pairings", label: "Pairings", title: "Perfect pairings", showKeys: ["pairings"] }
const GROUP: BlockDef = { id: "group", label: "Birthday / group booking", title: "Birthdays & groups", showKeys: ["groupBooking"] }
const STAMPS: BlockDef = { id: "stamps", label: "Loyalty stamp card", title: "Loyalty card", showKeys: ["stampCard"] }
/** Booking & Queue only. */
const RESULTS: BlockDef = { id: "results", label: "Before and after", title: "Before & after", showKeys: ["beforeAfter"] }
const POLICY: BlockDef = { id: "policy", label: "Booking policy", title: "Booking policy", showKeys: ["bookingPolicy"] }
const BUNDLES: BlockDef = { id: "bundles", label: "Service combos", title: "Combos & packages", showKeys: ["bundles"] }
const DOWNLOAD: BlockDef = { id: "download", label: "Price list download", title: "", showKeys: ["download"], note: "No heading, just the download button." }

/** Custom sections have no fixed heading and no switch: the owner writes the title and shows or hides each one itself. */
const CUSTOM: BlockDef[] = CUSTOM_SLOTS.map((n) => ({ id: customBlockId(n), label: `Custom section ${n}`, title: "", showKeys: null }))

/** Each template's body sections, in the order they have always appeared. */
export const BLOCKS: Record<SiteTemplate, BlockDef[]> = {
  booking: [
    TRUST,
    VIDEO,
    { ...WHY, title: "Done properly, every time" },
    { id: "how", label: "How it works", title: "How it works", showKeys: ["howItWorks"] },
    { id: "services", label: "Services and prices", title: "Services & prices", showKeys: ["services"] },
    BUNDLES,
    { ...TEAM, title: "Meet the team" },
    { ...GALLERY, title: "Gallery" },
    RESULTS,
    { ...REVIEWS, title: "What customers say" },
    RATE,
    { ...FAQ, title: "Questions, answered" },
    POLICY,
    ...CUSTOM,
    PERK,
    DOWNLOAD,
    SIGNUP,
    { ...VISIT, title: "Visit us" },
    { id: "cta", label: "Book / join queue strip", title: "Ready when you are", showKeys: null },
  ],
  shisha: [
    TRUST,
    VIDEO,
    SPECIALS,
    { ...WHY, title: "The lounge, done right" },
    { id: "mixes", label: "Signature mixes", title: "Signature mixes", showKeys: ["mixes"] },
    PAIRINGS,
    { id: "first", label: "First-timer guide", title: "Your first visit", showKeys: ["firstTimer"] },
    { id: "menu", label: "Menu", title: "The menu", showKeys: ["menu"] },
    { id: "areas", label: "Where to sit", title: "Where to sit", showKeys: ["areas"] },
    { ...TEAM, title: "Meet the hookah crew" },
    { ...GALLERY, title: "The vibe" },
    { id: "reserve", label: "Reserve a table", title: "Reserve a table", showKeys: ["reserve"] },
    GROUP,
    STAMPS,
    { ...REVIEWS, title: "What our regulars say" },
    RATE,
    { ...FAQ, title: "Questions, answered" },
    ...CUSTOM,
    PERK,
    DOWNLOAD,
    SIGNUP,
    { ...VISIT, title: "Visit us" },
  ],
  events: [
    TRUST,
    VIDEO,
    COUNTDOWN,
    { id: "events", label: "Upcoming events", title: "Upcoming events", showKeys: ["events"] },
    { id: "tables", label: "Tables and packages", title: "Tables & packages", showKeys: ["packages"] },
    LINEUP,
    { ...WHY, title: "Why people come back" },
    { ...TEAM, title: "Meet the crew" },
    { ...GALLERY, title: "Gallery" },
    PAST,
    { ...REVIEWS, title: "What customers say" },
    RATE,
    { ...FAQ, title: "Questions, answered" },
    ...CUSTOM,
    PERK,
    DOWNLOAD,
    SIGNUP,
    VENUE,
    { ...VISIT, title: "Find us" },
  ],
  orders: [
    TRUST,
    VIDEO,
    AGAIN,
    DEALS,
    { id: "menu", label: "Menu", title: "Menu", showKeys: ["menu"] },
    { id: "delivery", label: "Delivery areas", title: "Delivery areas", showKeys: ["areas"] },
    FEES,
    LATER,
    { ...WHY, title: "Why order from us" },
    { ...TEAM, title: "Meet the team" },
    { ...GALLERY, title: "Gallery" },
    { ...REVIEWS, title: "What customers say" },
    RATE,
    { ...FAQ, title: "Questions, answered" },
    ...CUSTOM,
    PERK,
    DOWNLOAD,
    SIGNUP,
    { ...VISIT, title: "Find us" },
  ],
}

/**
 * The top-nav link order each template has always had. Shisha's differs a little from its page order (Menu before
 * Mixes), so a page nobody has re-ordered keeps its nav exactly as it was. Once the owner moves a section, the nav
 * follows the page.
 */
const LEGACY_NAV: Record<SiteTemplate, BlockId[]> = {
  booking: ["services", "team", "reviews", "faq", "visit"],
  shisha: ["menu", "mixes", "areas", "reserve", "reviews", "visit"],
  events: ["events", "tables", "team", "reviews", "faq", "visit"],
  orders: ["menu", "delivery", "reviews", "faq", "visit"],
}

export const defaultLayout = (): SiteLayout => ({ order: [], titles: {} })

/**
 * The order to draw a template's sections in: the owner's saved order first (ignoring anything this template doesn't
 * have and any repeats), then whatever they haven't placed yet in the template's default order. So an empty or
 * partial saved order is always safe, and a section added to a template later simply appears at the end.
 */
export function resolveOrder(template: SiteTemplate, saved: readonly string[]): BlockId[] {
  const own = BLOCKS[template].map((b) => b.id)
  const out: BlockId[] = []
  for (const id of saved) if (isBlockId(id) && own.includes(id) && !out.includes(id)) out.push(id)
  for (const id of own) if (!out.includes(id)) out.push(id)
  return out
}

/** The heading to show: the owner's own words, else the template's default. */
export function titleOf(template: SiteTemplate, layout: SiteLayout, id: BlockId): string {
  const custom = layout.titles[id]?.trim()
  if (custom) return custom
  return BLOCKS[template].find((b) => b.id === id)?.title ?? ""
}

/** True when the layout matches what the template does without any customising. */
export function isDefaultLayout(template: SiteTemplate, layout: SiteLayout): boolean {
  const own = BLOCKS[template].map((b) => b.id)
  const order = resolveOrder(template, layout.order)
  const sameOrder = order.every((id, i) => id === own[i])
  const customTitles = own.some((id) => (layout.titles[id] ?? "").trim() !== "")
  return sameOrder && !customTitles
}

/** The order of the links in the top nav. */
export function navOrderOf(template: SiteTemplate, layout: SiteLayout): BlockId[] {
  const own = BLOCKS[template].map((b) => b.id)
  const order = resolveOrder(template, layout.order)
  return order.every((id, i) => id === own[i]) ? LEGACY_NAV[template] : order
}
