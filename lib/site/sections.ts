// lib/site/sections.ts
//
// The ONE list of every on/off section a landing page can have, and which templates (modules) offer it.
// "all" = reusable on every template; otherwise the section is specific to the listed templates.
// Adding a section: add its key to SHOW_KEYS (types.ts, default OFF), add a row here, build the component once
// (components/site/shared-sections.tsx for reusable ones), and add its editor block. tools/check-site-sections.ts fails
// if a key is missing here or a row names a key that no longer exists, so the two lists can't drift apart.

import { SHOW_KEYS, type ShowKey, type SiteTemplate } from "./types"

export type SectionGroup =
  /** The plain switches at the top of the editor (the "Sections" card). */
  | "basic"
  /** Everything else; each has its own editor block in the template's editor. */
  | "extra"

export interface SectionDef {
  key: ShowKey
  /** Name in the "Sections" card. `labels` overrides it for one template (a menu is "Delivery areas and fees" on Orders). */
  label: string
  labels?: Partial<Record<SiteTemplate, string>>
  group: SectionGroup
  templates: SiteTemplate[] | "all"
  /** Comes live from the business's own data (menu, services, events...), so it never goes stale. */
  live?: boolean
}

export const SECTION_REGISTRY: SectionDef[] = [
  // --- basic switches (the "Sections" card) ---
  { key: "menu", label: "Menu and prices", labels: { shisha: "Menu (flavours and prices)" }, group: "basic", templates: ["shisha", "orders"], live: true },
  { key: "areas", label: "Delivery areas and fees", labels: { shisha: "Where to sit (your areas)" }, group: "basic", templates: ["shisha", "orders"], live: true },
  { key: "services", label: "Services and prices", group: "basic", templates: ["booking"], live: true },
  { key: "events", label: "Upcoming events and tickets", group: "basic", templates: ["events"], live: true },
  { key: "packages", label: "Tables and packages", group: "basic", templates: ["events"], live: true },
  { key: "hours", label: "Opening hours", group: "basic", templates: "all" },
  { key: "gallery", label: "Photo gallery", group: "basic", templates: "all" },
  { key: "contact", label: "Address and map link", group: "basic", templates: "all" },

  // --- reusable on every template ---
  { key: "announcement", label: "Announcement bar", group: "extra", templates: "all" },
  { key: "offer", label: "Special offer banner", group: "extra", templates: "all" },
  { key: "highlights", label: "Why choose us", group: "extra", templates: "all" },
  { key: "team", label: "Meet the team", group: "extra", templates: "all" },
  { key: "testimonials", label: "Customer reviews", group: "extra", templates: "all" },
  { key: "faqs", label: "Questions and answers (FAQ)", group: "extra", templates: "all" },
  { key: "map", label: "Map", group: "extra", templates: "all" },
  { key: "social", label: "Social links", group: "extra", templates: "all" },
  { key: "openNow", label: "“Open now” badge", group: "extra", templates: "all" },

  { key: "trust", label: "Trust badges", group: "extra", templates: "all" },
  { key: "video", label: "Video", group: "extra", templates: "all" },
  { key: "googleReviews", label: "Google reviews link and rating", group: "extra", templates: "all" },
  { key: "newsletter", label: "Newsletter sign-up (WhatsApp)", group: "extra", templates: "all" },
  { key: "perk", label: "Gift voucher / loyalty card", group: "extra", templates: "all" },
  { key: "download", label: "Menu or price list download", group: "extra", templates: "all" },
  { key: "whatsappBubble", label: "WhatsApp chat bubble", group: "extra", templates: "all" },
  { key: "popup", label: "Welcome pop-up offer", group: "extra", templates: "all" },

  // --- specific to one template ---
  { key: "howItWorks", label: "How it works", group: "extra", templates: ["booking"] },
  { key: "queueStatus", label: "Live queue status", group: "extra", templates: ["booking"] },
  { key: "serviceEstimates", label: "Wait estimate on each service", group: "extra", templates: ["booking"] },
  { key: "staffPicker", label: "Book with a team member", group: "extra", templates: ["booking"] },
  { key: "bundles", label: "Service combos", group: "extra", templates: ["booking"] },
  { key: "beforeAfter", label: "Before and after pictures", group: "extra", templates: ["booking"] },
  { key: "bookingPolicy", label: "Booking policy (from your payment rules)", group: "extra", templates: ["booking"] },
  { key: "serviceButtons", label: "Book / Join queue on each service", group: "extra", templates: ["booking"] },
  { key: "ticketsLeft", label: "“Only N left” on tickets", group: "extra", templates: ["events"] },
  { key: "menuBadges", label: "Badges on menu items (Best seller...)", group: "extra", templates: ["orders"] },
  { key: "dietFilter", label: "Dietary tags, allergens and menu filter", group: "extra", templates: ["orders"] },
  { key: "feeChecker", label: "Delivery fee checker", group: "extra", templates: ["orders"] },
  { key: "reorder", label: "Order again button", group: "extra", templates: ["orders"] },
  { key: "mealDeals", label: "Meal deals", group: "extra", templates: ["orders"] },
  { key: "preorder", label: "Order for later today", group: "extra", templates: ["orders"] },
  { key: "countdown", label: "Countdown to the next event", group: "extra", templates: ["events"] },
  { key: "lineup", label: "Line-up and artists", group: "extra", templates: ["events"] },
  { key: "calendar", label: "Add to calendar buttons", group: "extra", templates: ["events"] },
  { key: "waitlist", label: "Waitlist button on sold-out events", group: "extra", templates: ["events"] },
  { key: "venue", label: "Venue directions and how to get there", group: "extra", templates: ["events"] },
  { key: "pastEvents", label: "Past events", group: "extra", templates: ["events"] },
  { key: "specials", label: "Tonight's special / flavour of the week", group: "extra", templates: ["shisha"] },
  { key: "soldOutBadge", label: "Show sold-out flavours with a tag", group: "extra", templates: ["shisha"] },
  { key: "pairings", label: "Pairing suggestions", group: "extra", templates: ["shisha"] },
  { key: "stampCard", label: "Loyalty stamp card", group: "extra", templates: ["shisha"] },
  { key: "busyStatus", label: "Live “is it busy?” badge", group: "extra", templates: ["shisha"] },
  { key: "groupBooking", label: "Birthday / group booking form", group: "extra", templates: ["shisha"] },
  { key: "mixes", label: "Signature mixes", group: "extra", templates: ["shisha"] },
  { key: "happyHour", label: "Happy hour", group: "extra", templates: ["shisha"] },
  { key: "reserve", label: "Reserve a table", group: "extra", templates: ["shisha"] },
  { key: "builder", label: "Build your hookah", group: "extra", templates: ["shisha"] },
  { key: "flavourFilter", label: "Flavour search and mood filters", group: "extra", templates: ["shisha"] },
  { key: "ageNotice", label: "18+ notice", group: "extra", templates: ["shisha"] },
  { key: "firstTimer", label: "First-timer guide", group: "extra", templates: ["shisha"] },
]

/** Does this template offer this section? */
export function supports(template: SiteTemplate, key: ShowKey): boolean {
  const def = SECTION_REGISTRY.find((d) => d.key === key)
  return Boolean(def && (def.templates === "all" || def.templates.includes(template)))
}

/** The sections of one group that a template offers, in display order, with the template's own wording. */
export function sectionsFor(template: SiteTemplate, group: SectionGroup): (SectionDef & { text: string })[] {
  return SECTION_REGISTRY.filter((d) => d.group === group && supports(template, d.key)).map((d) => ({ ...d, text: d.labels?.[template] ?? d.label }))
}

/** Problems with the registry itself (empty = fine). Used by tools/check-site-sections.ts. */
export function registryProblems(): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const d of SECTION_REGISTRY) {
    if (seen.has(d.key)) out.push(`duplicate row for "${d.key}"`)
    seen.add(d.key)
    if (!(SHOW_KEYS as readonly string[]).includes(d.key)) out.push(`row "${d.key}" is not in SHOW_KEYS`)
    if (d.templates !== "all" && d.templates.length === 0) out.push(`"${d.key}" is offered on no template`)
  }
  for (const k of SHOW_KEYS) if (!seen.has(k)) out.push(`SHOW_KEYS has "${k}" but the registry has no row for it`)
  return out
}
