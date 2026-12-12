// lib/site/buttons.ts
//
// The wording on a landing page's buttons ("Order on WhatsApp", "Book now", "Buy tickets"...).
// Tenants can change it in Settings > Website > Button wording. This file is the one place that knows:
//   - which buttons each template has and what they say by default (BUTTON_FIELDS),
//   - how a saved override is cleaned (cleanButtons: plain text only, one line, 28 characters),
//   - how a template turns saved content into the final words (buttonLabels).
// A blank override means "use the default", so existing pages look exactly the same until the owner
// changes something. What a button DOES (opens WhatsApp, goes to booking...) is never configurable here.

import type { SiteTemplate } from "./types"

export const BUTTON_KEYS = [
  "main", "nav", "contact", "item", "tickets", "reserve", "book", "queue", "serviceBook", "serviceQueue",
  "mix", "send", "reserveSend", "staffBook", "bundleBook", "bundleQueue", "specialAsk", "groupSend", "waitlist", "ticketSend",
  "reorder", "mealOrder", "laterSend",
] as const
export type ButtonKey = (typeof BUTTON_KEYS)[number]
export type ButtonLabels = Partial<Record<ButtonKey, string>>

export const BUTTON_MAX = 28

export interface ButtonField {
  key: ButtonKey
  /** Name shown in the editor. */
  label: string
  /** Where visitors see it. */
  where: string
  /** What it says when the owner hasn't changed it. */
  fallback: string
}

export const BUTTON_FIELDS: Record<SiteTemplate, ButtonField[]> = {
  shisha: [
    { key: "main", label: "Main order button", where: "Top of the page, the Visit card and the bar at the bottom of phones", fallback: "Order on WhatsApp" },
    { key: "nav", label: "Menu bar button", where: "The small button in the top menu", fallback: "Order now" },
    { key: "reserve", label: "Reserve button", where: "Top of the page. Needs “Reserve a table” switched on", fallback: "Reserve a table" },
    { key: "reserveSend", label: "Reserve form button", where: "The button under the Reserve a table form. Opens WhatsApp", fallback: "Reserve on WhatsApp" },
    { key: "specialAsk", label: "Ask for a special", where: "On a special (tonight's special, flavour of the week). Opens WhatsApp", fallback: "Ask for this" },
    { key: "groupSend", label: "Send group booking", where: "Under the birthday / group booking form. Opens WhatsApp with the details", fallback: "Send on WhatsApp" },
    { key: "mix", label: "Signature mix button", where: "On each signature mix. The mix name is added after it for screen readers", fallback: "Order this mix" },
    { key: "send", label: "Build your hookah button", where: "The bar that appears when a customer taps flavours. Needs “Build your hookah” switched on", fallback: "Send on WhatsApp" },
  ],
  orders: [
    { key: "main", label: "Main order button", where: "Top of the page and the bar at the bottom of phones", fallback: "Order on WhatsApp" },
    { key: "nav", label: "Menu bar button", where: "The small button in the top menu", fallback: "Order now" },
    { key: "item", label: "Item button", where: "The button next to each item on your menu", fallback: "Order" },
    { key: "reorder", label: "Order again button", where: "The “Ordered before?” card. Needs “Order again button” switched on", fallback: "Order again" },
    { key: "mealOrder", label: "Meal deal button", where: "On each meal deal. The deal name is added after it for screen readers", fallback: "Order this deal" },
    { key: "laterSend", label: "Order for later button", where: "Under the “Order for later” form. Opens WhatsApp", fallback: "Send on WhatsApp" },
  ],
  events: [
    { key: "main", label: "Main button", where: "Top of the page and the bar at the bottom of phones", fallback: "Book on WhatsApp" },
    { key: "nav", label: "Menu bar button", where: "The small button in the top menu", fallback: "Book on WhatsApp" },
    { key: "tickets", label: "Event ticket button", where: "On each event. Opens the ticket picker", fallback: "Buy tickets" },
    { key: "ticketSend", label: "Send tickets button", where: "Under the ticket picker, once a customer has chosen tickets. Opens WhatsApp with their choice", fallback: "Send on WhatsApp" },
    { key: "waitlist", label: "Waitlist button", where: "On an event that has sold out, when “Waitlist” is switched on. Opens WhatsApp", fallback: "Join the waitlist" },
    { key: "reserve", label: "Table package button", where: "On each table package", fallback: "Reserve" },
    { key: "contact", label: "Find us card button", where: "The WhatsApp button in the Find us card", fallback: "Chat on WhatsApp" },
  ],
  booking: [
    { key: "book", label: "Book button", where: "Top of the page, the menu bar, the bottom banner and the phone bar", fallback: "Book now" },
    { key: "queue", label: "Queue button", where: "Shown instead of Book when you only offer the queue, and as the second button at the top", fallback: "Join the queue" },
    { key: "serviceBook", label: "Book button on each service", where: "Needs “Buttons on each service” switched on. The service name is added after it", fallback: "Book" },
    { key: "serviceQueue", label: "Queue button on each service", where: "Needs “Buttons on each service” switched on. The service name is added after it", fallback: "Join queue" },
    { key: "staffBook", label: "Book with a team member", where: "On a team member's card. Needs “Let customers book with a team member” switched on. Their name is added after it", fallback: "Book with" },
    { key: "bundleBook", label: "Book button on each combo", where: "On each service combo. Needs “Service combos” switched on", fallback: "Book this combo" },
    { key: "bundleQueue", label: "Queue button on each combo", where: "On each service combo, when you offer the queue", fallback: "Join the queue" },
    { key: "contact", label: "WhatsApp button", where: "At the top and in the Visit card", fallback: "Chat on WhatsApp" },
  ],
}

/** One line of plain text, no control characters, trimmed to BUTTON_MAX. Anything else becomes "". */
function cleanLabel(v: unknown): string {
  if (typeof v !== "string") return ""
  return v.replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, BUTTON_MAX).trim()
}

/** Keeps only known keys with a non-empty label. Unknown keys and junk are dropped. */
export function cleanButtons(raw: unknown): ButtonLabels {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const out: ButtonLabels = {}
  for (const key of BUTTON_KEYS) {
    const label = cleanLabel(r[key])
    if (label) out[key] = label
  }
  return out
}

/** The words a template shows: the owner's label where set, otherwise the template's default. */
export function buttonLabels(saved: ButtonLabels | undefined, template: SiteTemplate): Record<ButtonKey, string> {
  const out = Object.fromEntries(BUTTON_KEYS.map((k) => [k, ""])) as Record<ButtonKey, string>
  for (const f of BUTTON_FIELDS[template]) out[f.key] = saved?.[f.key] || f.fallback
  return out
}
