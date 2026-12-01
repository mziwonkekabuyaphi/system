// lib/site/types.ts
//
// What a tenant's website says, and the ONE place that decides what is allowed in it.
// Everything that goes into tenant_sites (draft or published) passes through sanitizeContent,
// so the public page never renders anything this file wouldn't let in. Text is rendered by React
// (escaped); URLs must be https; the WhatsApp number is reduced to digits.

import { cleanButtons, type ButtonLabels } from "./buttons"

export type SiteTemplate = "shisha" | "events" | "booking" | "orders"
/** A template is offered when ANY of its modules is switched on. */
export const TEMPLATES: { id: SiteTemplate; label: string; modules: string[] }[] = [
  { id: "shisha", label: "Shisha Lounge", modules: ["shisha"] },
  { id: "events", label: "Events & Tables", modules: ["events"] },
  { id: "booking", label: "Booking & Queue", modules: ["booking", "queue"] },
  { id: "orders", label: "WhatsApp Orders", modules: ["orders"] },
]
export const isTemplate = (v: unknown): v is SiteTemplate => v === "shisha" || v === "events" || v === "booking" || v === "orders"

export interface SiteHour { label: string; value: string }

/** Look of the Booking & Queue page. Colours for the accent still come from Branding. */
export type SiteTheme = "warm" | "light" | "dark" | "smoke"
export const THEMES: { id: SiteTheme; label: string; hint: string }[] = [
  { id: "warm", label: "Warm cream", hint: "Soft, friendly, salon-style" },
  { id: "light", label: "Clean white", hint: "Crisp and modern" },
  { id: "dark", label: "Midnight", hint: "Dark and premium" },
]
export const isTheme = (v: unknown): v is SiteTheme => v === "warm" || v === "light" || v === "dark" || v === "smoke"

/** Looks offered on the Shisha Lounge page ("smoke" is the original dark-brown lounge look). */
export const SHISHA_THEMES: { id: SiteTheme; label: string; hint: string }[] = [
  { id: "smoke", label: "Smoky lounge", hint: "Warm dark browns, the classic look" },
  { id: "dark", label: "Midnight", hint: "Cool black, club feel" },
  { id: "light", label: "Clean white", hint: "Bright and modern" },
]

export interface SiteOffer { title: string; text: string; code: string }
export interface SiteHighlight { title: string; text: string }
export interface SiteTeamMember { name: string; role: string; photoUrl: string }
export interface SiteTestimonial { name: string; quote: string; rating: number }
export interface SiteFaq { q: string; a: string }
/** A signature mix: a named blend of flavours the lounge is known for. Shisha page only. */
export interface SiteMix { name: string; blend: string; price: string; badge: string }
/** Happy hour: days of the week (0 = Sunday), a start and an end time (HH:MM, shop's own time zone). Shisha page only. */
export interface SiteHappyHour { text: string; days: number[]; start: string; end: string }
export interface SiteSocial { instagram: string; facebook: string; tiktok: string; x: string; website: string }
export type SocialKind = keyof SiteSocial
export const SOCIAL_KINDS: { key: SocialKind; label: string; placeholder: string }[] = [
  { key: "instagram", label: "Instagram", placeholder: "@yourshop or https://instagram.com/yourshop" },
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/yourshop" },
  { key: "tiktok", label: "TikTok", placeholder: "@yourshop" },
  { key: "x", label: "X (Twitter)", placeholder: "@yourshop" },
  { key: "website", label: "Other website", placeholder: "https://yourshop.co.za" },
]

/** Every on/off switch on the page. New ones default to OFF so already-published pages don't change. */
export const SHOW_KEYS = [
  "menu", "areas", "hours", "gallery", "contact", "events", "packages", "services",
  "offer", "highlights", "howItWorks", "team", "testimonials", "faqs", "social", "map",
  "openNow", "queueStatus", "serviceButtons",
  "mixes", "happyHour", "reserve", "builder", "flavourFilter", "ageNotice", "firstTimer",
] as const
export type ShowKey = (typeof SHOW_KEYS)[number]

export interface SiteContent {
  headline: string
  subheadline: string
  about: string
  heroImageUrl: string
  address: string
  /** Digits only, with country code (27...). Empty = no WhatsApp button. */
  whatsappNumber: string
  /** Pre-filled message when a visitor taps Order on WhatsApp. */
  whatsappMessage: string
  /** Owner-chosen button wording (see ./buttons). A missing key means "use the default". */
  buttons: ButtonLabels
  hours: SiteHour[]
  gallery: string[]
  /** Booking & Queue page only. */
  theme: SiteTheme
  offer: SiteOffer
  highlights: SiteHighlight[]
  team: SiteTeamMember[]
  testimonials: SiteTestimonial[]
  faqs: SiteFaq[]
  /** Shisha page only. */
  mixes: SiteMix[]
  happyHour: SiteHappyHour
  social: SiteSocial
  show: Record<ShowKey, boolean>
}

export const DEFAULT_ACCENT = "#F59E0B"
const MAX_HOURS = 7
const MAX_GALLERY = 8
export const MAX_HIGHLIGHTS = 4
export const MAX_TEAM = 6
export const MAX_TESTIMONIALS = 6
export const MAX_FAQS = 8
export const MAX_MIXES = 6

export function defaultContent(shopName: string, template: SiteTemplate = "shisha"): SiteContent {
  const events = template === "events"
  const booking = template === "booking"
  const orders = template === "orders"
  return {
    headline: events ? (shopName ? `What's on at ${shopName}` : "What's on") : orders ? (shopName ? `Order from ${shopName}` : "Order online") : shopName ? `Welcome to ${shopName}` : "Welcome",
    subheadline: events ? "Tickets and tables, sorted on WhatsApp." : booking ? "Book a time or join the queue from your phone." : orders ? "Browse the menu and order on WhatsApp." : "Relax, pick your flavour and enjoy.",
    about: "",
    heroImageUrl: "",
    address: "",
    whatsappNumber: "",
    whatsappMessage: orders ? "Hi, I'd like to place an order." : events || booking ? "Hi, I'd like to book." : "Hi, I'd like to order a shisha.",
    buttons: {},
    hours: [
      { label: "Mon – Thu", value: "16:00 – 23:00" },
      { label: "Fri – Sat", value: "16:00 – 01:00" },
      { label: "Sunday", value: "Closed" },
    ],
    gallery: [],
    theme: template === "shisha" ? "smoke" : "warm",
    offer: { title: "", text: "", code: "" },
    highlights: [],
    team: [],
    testimonials: [],
    faqs: [],
    mixes: [],
    happyHour: { text: "", days: [1, 2, 3, 4], start: "16:00", end: "18:00" },
    social: { instagram: "", facebook: "", tiktok: "", x: "", website: "" },
    show: {
      menu: true, areas: true, hours: true, gallery: false, contact: true, events: true, packages: true, services: true,
      offer: false, highlights: false, howItWorks: false, team: false, testimonials: false, faqs: false, social: false, map: false,
      openNow: false, queueStatus: false, serviceButtons: false,
      mixes: false, happyHour: false, reserve: false, builder: false, flavourFilter: false, ageNotice: false, firstTimer: false,
    },
  }
}

/** Every uploaded photo this content uses (so cleanup never deletes one that's still in use). */
export function contentImages(c: SiteContent): string[] {
  return [c.heroImageUrl, ...c.gallery, ...c.team.map((m) => m.photoUrl)].filter(Boolean)
}

/** wa.me link with a pre-filled message, or null when the shop has no WhatsApp number. */
export function waLink(number: string, message: string): string | null {
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message.slice(0, 300))}` : null
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "")

/** https only, no spaces, bounded length. Anything else becomes "". */
export function cleanUrl(v: unknown): string {
  const s = text(v, 500)
  if (!s || /\s/.test(s)) return ""
  try {
    const u = new URL(s)
    return u.protocol === "https:" ? u.toString() : ""
  } catch {
    return ""
  }
}

/** wa.me needs digits with country code. A leading 0 is taken as South Africa. 8-15 digits or "". */
export function cleanWhatsApp(v: unknown): string {
  let d = text(v, 30).replace(/\D/g, "")
  if (d.startsWith("0")) d = `27${d.slice(1)}`
  return d.length >= 8 && d.length <= 15 ? d : ""
}

const HANDLE = /^@?[A-Za-z0-9._]{1,30}$/

/** "@handle" or a full https link. Anything else becomes "". */
export function cleanSocial(kind: SocialKind, v: unknown): string {
  const s = text(v, 200)
  if (!s) return ""
  if (kind !== "website" && HANDLE.test(s)) {
    const h = s.replace(/^@/, "")
    return { instagram: `https://instagram.com/${h}`, facebook: `https://facebook.com/${h}`, tiktok: `https://www.tiktok.com/@${h}`, x: `https://x.com/${h}` }[kind]
  }
  const withProto = /^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) ? `https://${s}` : s
  return cleanUrl(withProto)
}

/** Keeps at most `max` rows, each cleaned by `pick`; rows `pick` rejects (returns null) are dropped. */
function rows<T>(v: unknown, max: number, fallback: T[], pick: (r: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(v)) return fallback
  const out: T[] = []
  for (const item of v.slice(0, max)) {
    const picked = item && typeof item === "object" ? pick(item as Record<string, unknown>) : null
    if (picked) out.push(picked)
  }
  return out
}

export function sanitizeContent(raw: unknown, shopName: string, template: SiteTemplate = "shisha"): SiteContent {
  const base = defaultContent(shopName, template)
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const show = (r.show && typeof r.show === "object" ? r.show : {}) as Record<string, unknown>
  const flag = (k: ShowKey) => (typeof show[k] === "boolean" ? (show[k] as boolean) : base.show[k])
  const social = (r.social && typeof r.social === "object" ? r.social : {}) as Record<string, unknown>
  const offer = (r.offer && typeof r.offer === "object" ? r.offer : {}) as Record<string, unknown>

  const hours = Array.isArray(r.hours)
    ? r.hours
        .slice(0, MAX_HOURS)
        .map((h) => ({ label: text((h as SiteHour)?.label, 40), value: text((h as SiteHour)?.value, 40) }))
        .filter((h) => h.label || h.value)
    : base.hours

  const hh = (r.happyHour && typeof r.happyHour === "object" ? r.happyHour : {}) as Record<string, unknown>
  const hhDays = Array.isArray(hh.days)
    ? [...new Set(hh.days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : base.happyHour.days
  const hhStart = typeof hh.start === "string" && TIME.test(hh.start) ? hh.start : base.happyHour.start
  const hhEnd = typeof hh.end === "string" && TIME.test(hh.end) ? hh.end : base.happyHour.end

  // The Shisha page has its own set of looks: the old default "warm" means the original smoky look there, and "smoke" only exists on Shisha.
  let theme: SiteTheme = isTheme(r.theme) ? r.theme : base.theme
  if (template === "shisha" && theme === "warm") theme = "smoke"
  if (template !== "shisha" && theme === "smoke") theme = "warm"

  const gallery = Array.isArray(r.gallery) ? r.gallery.map(cleanUrl).filter(Boolean).slice(0, MAX_GALLERY) : base.gallery

  return {
    headline: text(r.headline, 80) || base.headline,
    subheadline: text(r.subheadline, 160),
    about: text(r.about, 600),
    heroImageUrl: cleanUrl(r.heroImageUrl),
    address: text(r.address, 200),
    whatsappNumber: cleanWhatsApp(r.whatsappNumber),
    whatsappMessage: text(r.whatsappMessage, 200),
    buttons: cleanButtons(r.buttons),
    hours,
    gallery,
    theme,
    offer: { title: text(offer.title, 60), text: text(offer.text, 160), code: text(offer.code, 20) },
    highlights: rows(r.highlights, MAX_HIGHLIGHTS, base.highlights, (h) => {
      const title = text(h.title, 40)
      return title ? { title, text: text(h.text, 120) } : null
    }),
    team: rows(r.team, MAX_TEAM, base.team, (m) => {
      const name = text(m.name, 40)
      return name ? { name, role: text(m.role, 40), photoUrl: cleanUrl(m.photoUrl) } : null
    }),
    testimonials: rows(r.testimonials, MAX_TESTIMONIALS, base.testimonials, (t) => {
      const quote = text(t.quote, 240)
      const rating = Math.round(Number(t.rating))
      return quote ? { quote, name: text(t.name, 40), rating: rating >= 1 && rating <= 5 ? rating : 5 } : null
    }),
    faqs: rows(r.faqs, MAX_FAQS, base.faqs, (f) => {
      const q = text(f.q, 120)
      const a = text(f.a, 400)
      return q ? { q, a } : null  // an unanswered question is kept for editing; the public page only shows answered ones
    }),
    mixes: rows(r.mixes, MAX_MIXES, base.mixes, (m) => {
      const name = text(m.name, 40)
      return name ? { name, blend: text(m.blend, 100), price: text(m.price, 20), badge: text(m.badge, 20) } : null
    }),
    happyHour: { text: text(hh.text, 160), days: hhDays, start: hhStart, end: hhEnd },
    social: { instagram: cleanSocial("instagram", social.instagram), facebook: cleanSocial("facebook", social.facebook), tiktok: cleanSocial("tiktok", social.tiktok), x: cleanSocial("x", social.x), website: cleanSocial("website", social.website) },
    show: Object.fromEntries(SHOW_KEYS.map((k) => [k, flag(k)])) as Record<ShowKey, boolean>,
  }
}
