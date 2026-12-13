// lib/site/types.ts
//
// What a tenant's website says, and the ONE place that decides what is allowed in it.
// Everything that goes into tenant_sites (draft or published) passes through sanitizeContent,
// so the public page never renders anything this file wouldn't let in. Text is rendered by React
// (escaped); URLs must be https; the WhatsApp number is reduced to digits.

import { cleanButtons, type ButtonLabels } from "./buttons"
import { cleanVideoUrl } from "./video"
import { BUNDLE_MAX_SERVICES, MAX_BUNDLES, type SiteBundle } from "./bundles"
import { MAX_MEALS, MEAL_MAX_LINES, MEAL_MAX_QTY, type SiteMealDeal } from "./meals"
import { MAX_MENU_TAGS, isAllergenId, isBadgeId, isDietId, type AllergenId, type DietId, type SiteMenuTag } from "./menu-tags"
import { emptySchedule, type SiteSchedule } from "./schedule"
import { BLOCK_IDS, CUSTOM_SLOTS, TITLE_MAX, isBlockId, isCustomBlock, type CustomSlot, type SiteLayout } from "./layout"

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

/**
 * Looks offered on the Events page. A separate setting from `theme` (which the other templates use), so nothing that already
 * reads `theme` can ever meet one of these. "night" is the original violet club look and the default, so pages published
 * before looks existed are unchanged. How each one is drawn lives in components/site/events-looks.ts.
 */
export type EventsLookId = "night" | "gold" | "festival" | "warehouse" | "aurora"
export const EVENTS_LOOKS: { id: EventsLookId; label: string; hint: string }[] = [
  { id: "night", label: "Neon night", hint: "Deep violet and glow. The classic club look" },
  { id: "gold", label: "Black & gold", hint: "Champagne gala. Serif type, gold hairlines" },
  { id: "festival", label: "Sunset poster", hint: "Bright, loud and fun. Chunky type, hard shadows" },
  { id: "warehouse", label: "Warehouse", hint: "Raw techno. Mono type, grid lines, ticket stubs" },
  { id: "aurora", label: "Aurora glass", hint: "Soft northern lights behind frosted glass" },
]
export const isEventsLook = (v: unknown): v is EventsLookId => EVENTS_LOOKS.some((l) => l.id === v)

/**
 * Looks offered on the WhatsApp Orders shop. "fresh" is the default. How each one is drawn lives in
 * components/site/orders-looks.ts.
 */
export type OrdersLookId = "fresh" | "midnight" | "market" | "sorbet" | "minimal" | "white"
export const ORDERS_LOOKS: { id: OrdersLookId; label: string; hint: string }[] = [
  { id: "fresh", label: "Fresh counter", hint: "Deep green and tangerine. Bold and friendly" },
  { id: "midnight", label: "Midnight bar", hint: "Dark with electric lime. Great for late nights" },
  { id: "market", label: "Street market", hint: "Kraft paper, brick red, chunky square cards" },
  { id: "sorbet", label: "Sorbet", hint: "Pink and plum, very round. Bakeries and treats" },
  { id: "minimal", label: "Editorial", hint: "Black, white and serif. Calm and premium" },
  { id: "white", label: "Clean white", hint: "Crisp and modern, in your own brand colour" },
]
export const isOrdersLook = (v: unknown): v is OrdersLookId => ORDERS_LOOKS.some((l) => l.id === v)

export interface SiteOffer { title: string; text: string; code: string; /** Optional dates / weekdays it shows on (see ./schedule). */ schedule: SiteSchedule }

/** How the badge picker groups the ready-made badges. Display only: the order of TRUST_BADGES below is what the page uses. */
export const TRUST_GROUPS = [
  { id: "food", label: "Food & drink" },
  { id: "comfort", label: "Access & comfort" },
  { id: "payments", label: "Payments & rewards" },
  { id: "safety", label: "Safety & hygiene" },
  { id: "service", label: "Service" },
  { id: "about", label: "About us" },
  { id: "vibe", label: "Atmosphere" },
] as const
export type TrustGroupId = (typeof TRUST_GROUPS)[number]["id"]

/**
 * Ready-made "good to know" badges. A fixed list (no free text) so there is nothing to sanitise and every badge reads the same on
 * every page. The first nine are the original badges and keep their ids and order, so pages saved before this list grew are unchanged.
 * Add new ones at the END: the page draws badges in this order. An owner who needs a badge that isn't here adds a custom one (below).
 */
export const TRUST_BADGES = [
  { id: "halaal", label: "Halaal", group: "food" },
  { id: "wheelchair", label: "Wheelchair friendly", group: "comfort" },
  { id: "wifi", label: "Free Wi-Fi", group: "comfort" },
  { id: "card", label: "Card accepted", group: "payments" },
  { id: "loadshedding", label: "Load-shedding backup", group: "comfort" },
  { id: "parking", label: "Parking available", group: "comfort" },
  { id: "outdoor", label: "Outdoor seating", group: "comfort" },
  { id: "kids", label: "Kid friendly", group: "comfort" },
  { id: "pets", label: "Pet friendly", group: "comfort" },
  // Food & drink
  { id: "vegan", label: "Vegan options", group: "food" },
  { id: "vegetarian", label: "Vegetarian options", group: "food" },
  { id: "glutenfree", label: "Gluten-free options", group: "food" },
  { id: "alcoholfree", label: "Alcohol-free", group: "food" },
  { id: "licensed", label: "Licensed venue", group: "food" },
  { id: "freshdaily", label: "Made fresh daily", group: "food" },
  // Access & comfort
  { id: "aircon", label: "Air conditioned", group: "comfort" },
  { id: "securepark", label: "Secure parking", group: "comfort" },
  { id: "evcharging", label: "EV charging", group: "comfort" },
  { id: "prayer", label: "Prayer room", group: "comfort" },
  { id: "nosmoking", label: "Non-smoking area", group: "comfort" },
  // Payments & rewards
  { id: "contactless", label: "Contactless payments", group: "payments" },
  { id: "eft", label: "EFT accepted", group: "payments" },
  { id: "mobilepay", label: "Mobile payments", group: "payments" },
  { id: "cash", label: "Cash accepted", group: "payments" },
  { id: "securepay", label: "Secure online payments", group: "payments" },
  { id: "vouchers", label: "Gift vouchers", group: "payments" },
  { id: "loyalty", label: "Loyalty rewards", group: "payments" },
  // Safety & hygiene
  { id: "security", label: "Security on site", group: "safety" },
  { id: "cctv", label: "CCTV monitored", group: "safety" },
  { id: "hygiene", label: "Hygiene first", group: "safety" },
  { id: "agecheck", label: "18+ ID checked", group: "safety" },
  // Service
  { id: "walkins", label: "Walk-ins welcome", group: "service" },
  { id: "onlinebooking", label: "Book online", group: "service" },
  { id: "delivery", label: "Delivery available", group: "service" },
  { id: "collection", label: "Click & collect", group: "service" },
  { id: "opendaily", label: "Open 7 days", group: "service" },
  { id: "openlate", label: "Open late", group: "service" },
  { id: "groups", label: "Group friendly", group: "service" },
  { id: "private", label: "Private areas", group: "service" },
  { id: "qualified", label: "Qualified team", group: "service" },
  { id: "guarantee", label: "Satisfaction guaranteed", group: "service" },
  // About us
  { id: "familyowned", label: "Family owned", group: "about" },
  { id: "localowned", label: "Proudly South African", group: "about" },
  { id: "womenowned", label: "Women owned", group: "about" },
  { id: "blackowned", label: "Black owned", group: "about" },
  // Atmosphere
  { id: "livemusic", label: "Live music", group: "vibe" },
  { id: "djs", label: "Resident DJs", group: "vibe" },
  { id: "sports", label: "Big-screen sports", group: "vibe" },
] as const satisfies readonly { id: string; label: string; group: TrustGroupId }[]
export type TrustId = (typeof TRUST_BADGES)[number]["id"]
export const isTrustId = (v: unknown): v is TrustId => TRUST_BADGES.some((b) => b.id === v)

/** The little symbol before a badge. A fixed set (never typed in), so a custom badge can't smuggle anything onto the page. "✓" is what every ready-made badge uses. */
export const TRUST_ICONS = ["✓", "★", "♥", "⚡", "🔒", "🌿", "🎵", "🚗", "🏆", "🎁", "📍", "☕"] as const
export type TrustIcon = (typeof TRUST_ICONS)[number]
export const DEFAULT_TRUST_ICON: TrustIcon = "✓"
export const isTrustIcon = (v: unknown): v is TrustIcon => TRUST_ICONS.some((i) => i === v)

/** A badge the owner wrote themselves ("Est. 2009", "Free chai on Fridays"). Plain text only; rendered through React, so it is escaped. */
export interface SiteTrustCustom { label: string; icon: TrustIcon }
export const MAX_CUSTOM_BADGES = 6
export const CUSTOM_BADGE_MAX = 32

/** The Google review link and (typed in by the owner, never fetched) the rating Google shows for the business. */
export interface SiteGoogleReviews { url: string; /** 1.0 to 5.0, or 0 = not shown */ rating: number; /** number of Google reviews, or 0 = not shown */ count: number }

/** Floating "chat with us" button (tablet and up; phones already have the WhatsApp bar). */
export type BubbleSide = "right" | "left"
export interface SiteBubble { side: BubbleSide; greeting: string; message: string }

export interface SiteVideo { /** The one tidy youtube.com / vimeo.com link, or "" (see ./video). */ url: string; /** What the video is, for people using a screen reader. */ title: string }
export interface SiteDownload { label: string; /** https link to a PDF or any file the owner hosts. */ url: string }

/** A gift-voucher or loyalty card: a title, a line or two, and a button that opens WhatsApp with a ready message. */
export interface SitePerk { title: string; text: string; buttonLabel: string; message: string; schedule: SiteSchedule }

/** A one-time welcome offer that appears a few seconds after the page opens. */
export interface SitePopup { title: string; text: string; code: string; buttonLabel: string; message: string; delaySeconds: number; schedule: SiteSchedule }
export const POPUP_DELAY = { min: 3, max: 60, fallback: 8 } as const
export interface SiteHighlight { title: string; text: string }
export interface SiteTeamMember {
  name: string
  role: string
  photoUrl: string
  /** Booking & Queue: the real staff member customers can book with (their id), or "". See ./load-site (staff). */
  staffId: string
}

/** Shisha: tonight's special / flavour of the week / new flavour. Can link to a real flavour (live price, "Sold out") and run on set days or dates. */
export type SpecialKind = "tonight" | "week" | "new"
export const SPECIAL_KINDS: { id: SpecialKind; label: string }[] = [
  { id: "tonight", label: "Tonight’s special" },
  { id: "week", label: "Flavour of the week" },
  { id: "new", label: "New on the menu" },
]
export const isSpecialKind = (v: unknown): v is SpecialKind => v === "tonight" || v === "week" || v === "new"
export const MAX_SPECIALS = 3
export interface SiteSpecial {
  /** Which place it holds (1 to MAX_SPECIALS). Stays the same when another is removed. */
  slot: number
  kind: SpecialKind
  title: string
  text: string
  /** A real flavour (shisha_products id) this special is about, or "". Gives the live price and a "Sold out" tag. */
  productId: string
  schedule: SiteSchedule
}
/** Shisha: "Double Apple + Iced Mint Tea". Plain text the owner writes. */
export interface SitePairing { mix: string; drink: string; note: string }
export const MAX_PAIRINGS = 6
/** Shisha: a picture of the shop's own stamp-card offer. The shop hands out the stamps; the system does not count them. */
export interface SiteStampCard { goal: number; reward: string; text: string; buttonLabel: string }
export const STAMP_GOAL = { min: 3, max: 12, fallback: 8 } as const
/** Shisha: a birthday / group enquiry form that opens WhatsApp with the details filled in. */
export interface SiteGroupBooking { title: string; intro: string; minGuests: number }
export const GROUP_MIN_GUESTS = { min: 3, max: 40, fallback: 6 } as const

/** Events: an artist or act. Can be tied to one event, or shown for every event. */
export interface SiteLineupEntry { name: string; role: string; photoUrl: string; /** An event id, or "" = every event. */ eventId: string }
export const MAX_LINEUP = 12
/** Events: a photo from a past night. */
export interface SiteEventPhoto { url: string; caption: string }
export const MAX_EVENT_PHOTOS = 12

/** The words on the "Join our list" form. Blank = the standard wording. The consent sentence is NOT editable (see ./signup). */
export interface SiteSignupCopy { intro: string; buttonLabel: string }

/** Booking & Queue: a result picture pair. */
export interface SiteBeforeAfter { before: string; after: string; caption: string }
export const MAX_BEFORE_AFTER = 6
export interface SiteTestimonial { name: string; quote: string; rating: number }
export interface SiteFaq { q: string; a: string }
/** A signature mix: a named blend of flavours the lounge is known for. Shisha page only. */
export interface SiteMix { name: string; blend: string; price: string; badge: string }
/** Happy hour: days of the week (0 = Sunday), a start and an end time (HH:MM, shop's own time zone). Shisha page only. */
export interface SiteHappyHour { text: string; days: number[]; start: string; end: string }
/** A notice strip across the top of every page: closures, load-shedding, public holidays. Unlike the offer banner it can be scheduled and dismissed. */
export type AnnouncementTone = "info" | "warning" | "success"
export const ANNOUNCEMENT_TONES: { id: AnnouncementTone; label: string; hint: string }[] = [
  { id: "info", label: "Notice", hint: "Dark strip, for general news" },
  { id: "warning", label: "Important", hint: "Amber strip, for closures and changes" },
  { id: "success", label: "Good news", hint: "Green strip, for openings and launches" },
]
export const isTone = (v: unknown): v is AnnouncementTone => v === "info" || v === "warning" || v === "success"
export interface SiteAnnouncement {
  text: string
  tone: AnnouncementTone
  /** YYYY-MM-DD in the shop's own time zone, inclusive. "" = no limit. */
  startsOn: string
  endsOn: string
  linkLabel: string
  /** https only. */
  linkUrl: string
  /** Visitors can close it (remembered for that visit only). */
  dismissible: boolean
}

/** A section the owner writes themselves (title, text, optional picture and button). Up to MAX_CUSTOM per page. */
export type ImagePosition = "right" | "left" | "top"
export const IMAGE_POSITIONS: { id: ImagePosition; label: string }[] = [
  { id: "right", label: "Picture on the right" },
  { id: "left", label: "Picture on the left" },
  { id: "top", label: "Picture on top, full width" },
]
export const isImagePosition = (v: unknown): v is ImagePosition => v === "right" || v === "left" || v === "top"
export const MAX_CUSTOM = 3
export const CUSTOM_TEXT_MAX = 800
export interface SiteCustomSection {
  /** Which place it holds (1 to 3). Stays the same when another section is removed, so its position in the layout is kept. */
  slot: CustomSlot
  title: string
  /** Plain text. A blank line starts a new paragraph. */
  text: string
  /** https only. */
  imageUrl: string
  /** What the picture shows, for people who can't see it. */
  imageAlt: string
  imagePosition: ImagePosition
  buttonLabel: string
  /** https only. */
  buttonUrl: string
  /** The owner can hide it without deleting it. */
  visible: boolean
  /** Optional dates / weekdays it shows on (see ./schedule). */
  schedule: SiteSchedule
}

/** What Google and social apps show for the page. A blank field falls back to text taken from the page itself (see ./seo). */
export interface SiteSeo { title: string; description: string; imageUrl: string; hideFromSearch: boolean }
export const SEO_TITLE_MAX = 60
export const SEO_DESCRIPTION_MAX = 160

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
  "ticketsLeft", "announcement",
  "trust", "video", "googleReviews", "whatsappBubble", "perk", "download", "popup",
  "staffPicker", "beforeAfter", "bookingPolicy", "serviceEstimates", "bundles",
  "specials", "soldOutBadge", "pairings", "stampCard", "busyStatus", "groupBooking",
  "countdown", "lineup", "calendar", "waitlist", "venue", "pastEvents",
  "menuBadges", "dietFilter", "feeChecker", "reorder", "mealDeals", "preorder",
  "newsletter",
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
  /** Events page only: which of EVENTS_LOOKS it is drawn in. */
  eventsLook: EventsLookId
  /** WhatsApp Orders page only: which of ORDERS_LOOKS it is drawn in. */
  ordersLook: OrdersLookId
  offer: SiteOffer
  highlights: SiteHighlight[]
  team: SiteTeamMember[]
  beforeAfter: SiteBeforeAfter[]
  bundles: SiteBundle[]
  signup: SiteSignupCopy
  menuTags: SiteMenuTag[]
  mealDeals: SiteMealDeal[]
  lineup: SiteLineupEntry[]
  eventPhotos: SiteEventPhoto[]
  /** Events: how to get to the venue (parking, drop-off, landmarks). */
  directions: string
  specials: SiteSpecial[]
  pairings: SitePairing[]
  stampCard: SiteStampCard
  groupBooking: SiteGroupBooking
  /** Booking & Queue: the owner's own words under the booking policy (for example a no-show rule). */
  policyNote: string
  testimonials: SiteTestimonial[]
  faqs: SiteFaq[]
  /** Shisha page only. */
  mixes: SiteMix[]
  happyHour: SiteHappyHour
  social: SiteSocial
  announcement: SiteAnnouncement
  seo: SiteSeo
  /** Section order and the owner's own section headings (see ./layout). */
  layout: SiteLayout
  customSections: SiteCustomSection[]
  trust: TrustId[]
  /** The owner's own badges, drawn after the ready-made ones (same on/off switch: show.trust). */
  trustCustom: SiteTrustCustom[]
  googleReviews: SiteGoogleReviews
  bubble: SiteBubble
  video: SiteVideo
  download: SiteDownload
  perk: SitePerk
  popup: SitePopup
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
    eventsLook: "night",
    ordersLook: "fresh",
    offer: { title: "", text: "", code: "", schedule: emptySchedule() },
    highlights: [],
    team: [],
    beforeAfter: [],
    bundles: [],
    signup: { intro: "", buttonLabel: "" },
    menuTags: [],
    mealDeals: [],
    lineup: [],
    eventPhotos: [],
    directions: "",
    specials: [],
    pairings: [],
    stampCard: { goal: STAMP_GOAL.fallback, reward: "", text: "", buttonLabel: "" },
    groupBooking: { title: "", intro: "", minGuests: GROUP_MIN_GUESTS.fallback },
    policyNote: "",
    testimonials: [],
    faqs: [],
    mixes: [],
    happyHour: { text: "", days: [1, 2, 3, 4], start: "16:00", end: "18:00" },
    social: { instagram: "", facebook: "", tiktok: "", x: "", website: "" },
    announcement: { text: "", tone: "info", startsOn: "", endsOn: "", linkLabel: "", linkUrl: "", dismissible: true },
    seo: { title: "", description: "", imageUrl: "", hideFromSearch: false },
    layout: { order: [], titles: {} },
    customSections: [],
    trust: [],
    trustCustom: [],
    googleReviews: { url: "", rating: 0, count: 0 },
    bubble: { side: "right", greeting: "Chat with us", message: "" },
    video: { url: "", title: "" },
    download: { label: "", url: "" },
    perk: { title: "", text: "", buttonLabel: "", message: "", schedule: emptySchedule() },
    popup: { title: "", text: "", code: "", buttonLabel: "", message: "", delaySeconds: POPUP_DELAY.fallback, schedule: emptySchedule() },
    show: {
      menu: true, areas: true, hours: true, gallery: false, contact: true, events: true, packages: true, services: true,
      offer: false, highlights: false, howItWorks: false, team: false, testimonials: false, faqs: false, social: false, map: false,
      openNow: false, queueStatus: false, serviceButtons: false,
      mixes: false, happyHour: false, reserve: false, builder: false, flavourFilter: false, ageNotice: false, firstTimer: false,
      ticketsLeft: false, announcement: false,
      trust: false, video: false, googleReviews: false, whatsappBubble: false, perk: false, download: false, popup: false,
      staffPicker: false, beforeAfter: false, bookingPolicy: false, serviceEstimates: false, bundles: false,
      specials: false, soldOutBadge: false, pairings: false, stampCard: false, busyStatus: false, groupBooking: false,
      countdown: false, lineup: false, calendar: false, waitlist: false, venue: false, pastEvents: false,
      menuBadges: false, dietFilter: false, feeChecker: false, reorder: false, mealDeals: false, preorder: false,
      newsletter: false,
    },
  }
}

/** Every uploaded photo this content uses (so cleanup never deletes one that's still in use). */
export function contentImages(c: SiteContent): string[] {
  return [c.heroImageUrl, c.seo.imageUrl, ...c.beforeAfter.flatMap((b) => [b.before, b.after]), ...c.lineup.map((a) => a.photoUrl), ...c.eventPhotos.map((ph) => ph.url), ...c.gallery, ...c.team.map((m) => m.photoUrl), ...c.customSections.map((s) => s.imageUrl)].filter(Boolean)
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

/** A database id as it travels through a URL or a saved page: letters, digits, "-" and "_" only, or "". */
export function cleanId(v: unknown): string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v.trim()) ? v.trim() : ""
}

/** Optional dates and weekdays. Junk becomes "no limit"; picking all seven days is the same as picking none. */
export function cleanSchedule(v: unknown): SiteSchedule {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : []
  return { startsOn: cleanDate(r.startsOn), endsOn: cleanDate(r.endsOn), days: days.length === 7 ? [] : days }
}

/** Google review links only point at Google (a few of its own short-link hosts), so the button can't be used for anything else. */
const GOOGLE_HOSTS = new Set(["g.page", "g.co", "google.com", "www.google.com", "search.google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl"])
export function cleanGoogleUrl(v: unknown): string {
  const u = cleanUrl(v)
  if (!u) return ""
  try {
    return GOOGLE_HOSTS.has(new URL(u).hostname.toLowerCase()) ? u : ""
  } catch {
    return ""
  }
}

/** Orders: per-product badge, dietary tags and allergens the owner wrote. Entries with nothing in them are dropped; one entry per product. */
function cleanMenuTags(v: unknown): SiteMenuTag[] {
  const out: SiteMenuTag[] = []
  if (!Array.isArray(v)) return out
  const seen = new Set<string>()
  for (const item of v.slice(0, MAX_MENU_TAGS)) {
    const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const productId = cleanId(it.productId)
    if (!productId || seen.has(productId)) continue
    const diet: DietId[] = []
    if (Array.isArray(it.diet)) for (const d of it.diet.slice(0, 10)) if (isDietId(d) && !diet.includes(d)) diet.push(d)
    // null (not listed) stays null; only a real list means "the owner has listed this dish's allergens"
    let allergens: AllergenId[] | null = null
    if (Array.isArray(it.allergens)) {
      allergens = []
      for (const a of it.allergens.slice(0, 20)) if (isAllergenId(a) && !allergens.includes(a)) allergens.push(a)
    }
    const badge = isBadgeId(it.badge) ? it.badge : ""
    if (!badge && diet.length === 0 && allergens === null) continue
    seen.add(productId)
    out.push({ productId, badge, diet, allergens })
  }
  return out
}

/** Meal deals: up to MAX_MEALS, each in its own slot, each with 2 to 6 lines of one to 5 of a product. Half-written ones are kept (the owner may be mid-edit). */
function cleanMealDeals(v: unknown): SiteMealDeal[] {
  const out: SiteMealDeal[] = []
  if (!Array.isArray(v)) return out
  for (const item of v.slice(0, MAX_MEALS * 2)) {
    if (out.length >= MAX_MEALS) break
    const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const want = Number(it.slot)
    const free = Array.from({ length: MAX_MEALS }, (_, i) => i + 1)
    const slot = Number.isInteger(want) && want >= 1 && want <= MAX_MEALS && !out.some((m) => m.slot === want) ? want : free.find((n) => !out.some((m) => m.slot === n))
    if (!slot) break
    const items: SiteMealDeal["items"] = []
    if (Array.isArray(it.items)) {
      for (const line of it.items.slice(0, 20)) {
        const l = (line && typeof line === "object" ? line : {}) as Record<string, unknown>
        const productId = cleanId(l.productId)
        const qty = Math.round(Number(l.qty))
        if (productId && !items.some((x) => x.productId === productId)) items.push({ productId, qty: qty >= 1 && qty <= MEAL_MAX_QTY ? qty : 1 })
      }
    }
    out.push({ slot, name: text(it.name, 60), description: text(it.description, 160), items: items.slice(0, MEAL_MAX_LINES) })
  }
  return out.sort((a, b) => a.slot - b.slot)
}

/** Specials: up to MAX_SPECIALS, each in its own slot. Half-written ones are kept (the owner may be mid-edit). */
function cleanSpecials(v: unknown): SiteSpecial[] {
  const out: SiteSpecial[] = []
  if (!Array.isArray(v)) return out
  for (const item of v.slice(0, MAX_SPECIALS * 2)) {
    if (out.length >= MAX_SPECIALS) break
    const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const want = Number(it.slot)
    const free = Array.from({ length: MAX_SPECIALS }, (_, i) => i + 1)
    const slot = Number.isInteger(want) && want >= 1 && want <= MAX_SPECIALS && !out.some((s) => s.slot === want) ? want : free.find((n) => !out.some((s) => s.slot === n))
    if (!slot) break
    out.push({ slot, kind: isSpecialKind(it.kind) ? it.kind : "tonight", title: text(it.title, 60), text: text(it.text, 160), productId: cleanId(it.productId), schedule: cleanSchedule(it.schedule) })
  }
  return out.sort((a, b) => a.slot - b.slot)
}

function cleanStampCard(v: unknown): SiteStampCard {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const goal = Math.round(Number(r.goal))
  return {
    goal: goal >= STAMP_GOAL.min && goal <= STAMP_GOAL.max ? goal : STAMP_GOAL.fallback,
    reward: text(r.reward, 40),
    text: text(r.text, 160),
    buttonLabel: cleanButtons({ main: r.buttonLabel }).main ?? "",
  }
}

function cleanGroupBooking(v: unknown): SiteGroupBooking {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const min = Math.round(Number(r.minGuests))
  return { title: text(r.title, 60), intro: text(r.intro, 200), minGuests: min >= GROUP_MIN_GUESTS.min && min <= GROUP_MIN_GUESTS.max ? min : GROUP_MIN_GUESTS.fallback }
}

/** Bundles: 2 to 4 services each, up to MAX_BUNDLES, each in its own slot. Half-written ones are kept (the owner may be mid-edit). */
function cleanBundles(v: unknown): SiteBundle[] {
  const out: SiteBundle[] = []
  if (!Array.isArray(v)) return out
  for (const item of v.slice(0, MAX_BUNDLES * 2)) {
    if (out.length >= MAX_BUNDLES) break
    const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const want = Number(it.slot)
    const free = Array.from({ length: MAX_BUNDLES }, (_, i) => i + 1)
    const slot = Number.isInteger(want) && want >= 1 && want <= MAX_BUNDLES && !out.some((b) => b.slot === want) ? want : free.find((n) => !out.some((b) => b.slot === n))
    if (!slot) break
    const ids: string[] = []
    if (Array.isArray(it.serviceIds)) for (const id of it.serviceIds.slice(0, 20)) { const c = cleanId(id); if (c && !ids.includes(c)) ids.push(c) }
    out.push({ slot, name: text(it.name, 60), description: text(it.description, 160), serviceIds: ids.slice(0, BUNDLE_MAX_SERVICES) })
  }
  return out.sort((a, b) => a.slot - b.slot)
}

/** A real calendar date as YYYY-MM-DD, or "". */
export function cleanDate(v: unknown): string {
  const s = text(v, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ""
  const [y, m, d] = s.split("-").map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? s : ""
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

  const an = (r.announcement && typeof r.announcement === "object" ? r.announcement : {}) as Record<string, unknown>
  const seo = (r.seo && typeof r.seo === "object" ? r.seo : {}) as Record<string, unknown>

  const lay = (r.layout && typeof r.layout === "object" ? r.layout : {}) as Record<string, unknown>
  const layTitles = (lay.titles && typeof lay.titles === "object" ? lay.titles : {}) as Record<string, unknown>
  const layOrder: SiteLayout["order"] = []
  if (Array.isArray(lay.order)) for (const id of lay.order.slice(0, 40)) if (isBlockId(id) && !layOrder.includes(id)) layOrder.push(id)
  const layout: SiteLayout = { order: layOrder, titles: {} }
  for (const id of BLOCK_IDS) {
    if (isCustomBlock(id)) continue // a custom section's heading is its own title field
    const t = text(layTitles[id], TITLE_MAX)
    if (t) layout.titles[id] = t
  }

  // Custom sections: at most MAX_CUSTOM, each in its own slot (1 to 3). Empty ones are kept (the owner may be mid-edit);
  // the page just doesn't draw a section with nothing in it.
  const customSections: SiteCustomSection[] = []
  if (Array.isArray(r.customSections)) {
    for (const item of r.customSections.slice(0, MAX_CUSTOM * 2)) {
      if (customSections.length >= MAX_CUSTOM) break
      const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
      const wanted = CUSTOM_SLOTS.find((n) => n === it.slot)
      const slot = wanted && !customSections.some((x) => x.slot === wanted) ? wanted : CUSTOM_SLOTS.find((n) => !customSections.some((x) => x.slot === n))
      if (!slot) break
      customSections.push({
        slot,
        title: text(it.title, TITLE_MAX),
        text: text(it.text, CUSTOM_TEXT_MAX),
        imageUrl: cleanUrl(it.imageUrl),
        imageAlt: text(it.imageAlt, 120),
        imagePosition: isImagePosition(it.imagePosition) ? it.imagePosition : "right",
        buttonLabel: cleanButtons({ main: it.buttonLabel }).main ?? "",
        buttonUrl: cleanUrl(it.buttonUrl),
        visible: typeof it.visible === "boolean" ? it.visible : true,
        schedule: cleanSchedule(it.schedule),
      })
    }
    customSections.sort((a, b) => a.slot - b.slot)
  }

  const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const gr = obj(r.googleReviews), bub = obj(r.bubble), vid = obj(r.video), dl = obj(r.download), pk = obj(r.perk), pop = obj(r.popup)
  const rating = Math.round(Number(gr.rating) * 10) / 10
  const reviewCount = Math.floor(Number(gr.count))
  const delay = Math.round(Number(pop.delaySeconds))
  const trust: TrustId[] = []
  if (Array.isArray(r.trust)) for (const id of r.trust.slice(0, TRUST_BADGES.length * 2)) if (isTrustId(id) && !trust.includes(id)) trust.push(id)
  // Custom badges: a label (and one icon from a fixed set). Blank labels are dropped, and so is a label that repeats a ready-made
  // badge or an earlier custom one, so a page never shows the same badge twice.
  const seenBadge = new Set(TRUST_BADGES.map((b) => b.label.toLowerCase()))
  const trustCustom = rows(r.trustCustom, MAX_CUSTOM_BADGES, base.trustCustom, (b): SiteTrustCustom | null => {
    const label = text(b.label, CUSTOM_BADGE_MAX).replace(/\s+/g, " ")
    if (!label || seenBadge.has(label.toLowerCase())) return null
    seenBadge.add(label.toLowerCase())
    return { label, icon: isTrustIcon(b.icon) ? b.icon : DEFAULT_TRUST_ICON }
  })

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
    eventsLook: isEventsLook(r.eventsLook) ? r.eventsLook : base.eventsLook,
    ordersLook: isOrdersLook(r.ordersLook) ? r.ordersLook : base.ordersLook,
    offer: { title: text(offer.title, 60), text: text(offer.text, 160), code: text(offer.code, 20), schedule: cleanSchedule(offer.schedule) },
    highlights: rows(r.highlights, MAX_HIGHLIGHTS, base.highlights, (h) => {
      const title = text(h.title, 40)
      return title ? { title, text: text(h.text, 120) } : null
    }),
    team: rows(r.team, MAX_TEAM, base.team, (m) => {
      const name = text(m.name, 40)
      return name ? { name, role: text(m.role, 40), photoUrl: cleanUrl(m.photoUrl), staffId: cleanId(m.staffId) } : null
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
    layout,
    customSections,
    beforeAfter: rows(r.beforeAfter, MAX_BEFORE_AFTER, base.beforeAfter, (b) => {
      const before = cleanUrl(b.before), after = cleanUrl(b.after)
      return before || after ? { before, after, caption: text(b.caption, 80) } : null
    }),
    bundles: cleanBundles(r.bundles),
    signup: {
      intro: text(obj(r.signup).intro, 200),
      buttonLabel: cleanButtons({ main: obj(r.signup).buttonLabel }).main ?? "",
    },
    menuTags: cleanMenuTags(r.menuTags),
    mealDeals: cleanMealDeals(r.mealDeals),
    lineup: rows(r.lineup, MAX_LINEUP, base.lineup, (a) => {
      const name = text(a.name, 40)
      return name ? { name, role: text(a.role, 40), photoUrl: cleanUrl(a.photoUrl), eventId: cleanId(a.eventId) } : null
    }),
    eventPhotos: rows(r.eventPhotos, MAX_EVENT_PHOTOS, base.eventPhotos, (ph) => {
      const url = cleanUrl(ph.url)
      return url ? { url, caption: text(ph.caption, 80) } : null
    }),
    directions: text(r.directions, 500),
    specials: cleanSpecials(r.specials),
    pairings: rows(r.pairings, MAX_PAIRINGS, base.pairings, (x) => {
      const mix = text(x.mix, 60), drink = text(x.drink, 60)
      return mix || drink ? { mix, drink, note: text(x.note, 100) } : null
    }),
    stampCard: cleanStampCard(r.stampCard),
    groupBooking: cleanGroupBooking(r.groupBooking),
    policyNote: text(r.policyNote, 300),
    trust,
    trustCustom,
    googleReviews: {
      url: cleanGoogleUrl(gr.url),
      rating: rating >= 1 && rating <= 5 ? rating : 0,
      count: reviewCount >= 1 && reviewCount <= 1_000_000 ? reviewCount : 0,
    },
    bubble: { side: bub.side === "left" ? "left" : "right", greeting: text(bub.greeting, 30) || base.bubble.greeting, message: text(bub.message, 200) },
    video: { url: cleanVideoUrl(vid.url), title: text(vid.title, 80) },
    download: { label: cleanButtons({ main: dl.label }).main ?? "", url: cleanUrl(dl.url) },
    perk: {
      title: text(pk.title, 60), text: text(pk.text, 300), buttonLabel: cleanButtons({ main: pk.buttonLabel }).main ?? "",
      message: text(pk.message, 200), schedule: cleanSchedule(pk.schedule),
    },
    popup: {
      title: text(pop.title, 60), text: text(pop.text, 240), code: text(pop.code, 20), buttonLabel: cleanButtons({ main: pop.buttonLabel }).main ?? "",
      message: text(pop.message, 200),
      delaySeconds: delay >= POPUP_DELAY.min && delay <= POPUP_DELAY.max ? delay : POPUP_DELAY.fallback,
      schedule: cleanSchedule(pop.schedule),
    },
    announcement: {
      text: text(an.text, 160),
      tone: isTone(an.tone) ? an.tone : base.announcement.tone,
      startsOn: cleanDate(an.startsOn),
      endsOn: cleanDate(an.endsOn),
      linkLabel: cleanButtons({ main: an.linkLabel }).main ?? "",
      linkUrl: cleanUrl(an.linkUrl),
      dismissible: typeof an.dismissible === "boolean" ? an.dismissible : base.announcement.dismissible,
    },
    seo: {
      title: text(seo.title, SEO_TITLE_MAX),
      description: text(seo.description, SEO_DESCRIPTION_MAX),
      imageUrl: cleanUrl(seo.imageUrl),
      hideFromSearch: seo.hideFromSearch === true,
    },
    social: { instagram: cleanSocial("instagram", social.instagram), facebook: cleanSocial("facebook", social.facebook), tiktok: cleanSocial("tiktok", social.tiktok), x: cleanSocial("x", social.x), website: cleanSocial("website", social.website) },
    show: Object.fromEntries(SHOW_KEYS.map((k) => [k, flag(k)])) as Record<ShowKey, boolean>,
  }
}
