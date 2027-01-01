// app/(zozo)/modules.ts
//
// THE list of modules on the ZozoApp platform site. The home page, the pricing page, the top bar's Products menu
// and the footer all read this one file, so a module is added or promoted in ONE place.
//
// To launch a module's own website later: set `href` to its route (e.g. "/events"), `pricingHref` to its pricing
// page, and change `status` from "soon" to "live". Everything on the platform site updates by itself.

export type ZozoModuleStatus = "live" | "soon"

export interface ZozoModule {
  key: string
  /** Product name as customers see it. */
  name: string
  /** One short line under the name. */
  tagline: string
  /** Two sentences at most. */
  blurb: string
  /** Three or four plain-language points. */
  points: readonly string[]
  /** "live" = the module has its own website; "soon" = module works in the product, its website is on the way. */
  status: ZozoModuleStatus
  /** Route of the module's own website. Only set when status is "live". */
  href?: string
  /** Route of the module's own pricing page. Only set when status is "live". */
  pricingHref?: string
  /** How it is billed, in a few words (pricing page). */
  billing: string
  /** Accent colour used on the module's card. */
  accent: string
  /** Name of the lucide icon (resolved in ModuleIcon.tsx so this file stays plain data). */
  icon: "queue" | "shisha" | "lounge" | "events" | "orders" | "tables" | "passport" | "staff" | "web"
}

export const SIGN_IN_URL = "https://system-eta-azure.vercel.app/login"
export const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"
export const CONTACT_EMAIL = "hello@ndithini.com"

export const mailto = (subject: string) => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`

export const MODULES: readonly ZozoModule[] = [
  {
    key: "queue",
    name: "ZozoQueue",
    tagline: "Bookings and walk-in queues",
    blurb: "One live list for WhatsApp bookings and walk-ins, so nobody is double-booked and nobody loses their place.",
    points: ["Appointments booked on WhatsApp or online", "Walk-in queue with a kiosk and a TV display", "Waitlist, deposits and reminders", "Your own booking page"],
    status: "live",
    href: "/queue",
    pricingHref: "/queue/pricing",
    billing: "Monthly plans",
    accent: "#126849",
    icon: "queue",
  },
  {
    key: "shisha",
    name: "ZozoShisha",
    tagline: "Shisha lounges on live timers",
    blurb: "Every hookah timed from a stored start, with a warning before the coal runs out and one board for counter, floor and WhatsApp orders.",
    points: ["Counter POS and mobile floor POS", "Refill alerts and a lounge TV", "Optional WhatsApp requests", "Pay-per-use billing"],
    status: "live",
    href: "/shisha",
    pricingHref: "/shisha/pricing",
    billing: "Pay per session and refill",
    accent: "#f08a3c",
    icon: "shisha",
  },
  {
    key: "lounge",
    name: "ZozoLounge",
    tagline: "Members’ venues: door and floor",
    blurb: "Member IDs on WhatsApp, an ID check at the door, and timed pods with a cleaning gate between guests.",
    points: ["Membership plans with end dates", "Door check-in with QR", "Timed pod sessions and hire items", "Closing checklist"],
    status: "live",
    href: "/lounge",
    pricingHref: "/lounge/pricing",
    billing: "Monthly plans",
    accent: "#2bb3a0",
    icon: "lounge",
  },
  {
    key: "events",
    name: "ZozoEvents",
    tagline: "Tickets, box office and gate",
    blurb: "Sell tickets on WhatsApp and at the door, then check people in by scanning a QR code at the gate.",
    points: ["WhatsApp ticket sales, multi-day and seated events", "Box office for door and counter sales", "QR gate check-in", "Sales and attendance analytics"],
    status: "live",
    href: "/events",
    pricingHref: "/events/pricing",
    billing: "Yearly licence, unlimited tickets",
    accent: "#7c5cf0",
    icon: "events",
  },
  {
    key: "orders",
    name: "WhatsApp Online Store",
    tagline: "Orders, delivery and stock",
    blurb: "Customers browse, order and pay without leaving WhatsApp, and your team runs every order from one live board.",
    points: ["Catalogue and WhatsApp ordering", "Live order board", "Collection, delivery and dine-in", "Drivers and stock take"],
    status: "live",
    href: "/store",
    pricingHref: "/store/pricing",
    billing: "Monthly plan with orders included",
    accent: "#2f6fed",
    icon: "orders",
  },
  {
    key: "tables",
    name: "ZozoTables",
    tagline: "Reserved tables and tabs",
    blurb: "Sell table packages, seat the party when they arrive, and keep each customer’s tab in one place.",
    points: ["Table packages and bookings", "Check-in, seating and completion", "Customer tabs and top-ups", "Analytics"],
    status: "soon",
    billing: "On request",
    accent: "#e0405f",
    icon: "tables",
  },
  {
    key: "passport",
    name: "ZozoPassport",
    tagline: "A customer wallet",
    blurb: "A balance customers top up and spend across your business, with a full ledger behind every rand.",
    points: ["Customer top-ups", "Spend across modules", "Ledger of every movement", "Needed for event wallets"],
    status: "soon",
    billing: "On request",
    accent: "#c99a14",
    icon: "passport",
  },
  {
    key: "staff",
    name: "ZozoStaff",
    tagline: "Staff, shifts and payroll",
    blurb: "Profiles, PIN clock-in, rosters, leave and pay runs for the people who keep the business moving.",
    points: ["Staff profiles and PIN clock-in", "Shifts, swaps and approvals", "Leave and timesheets", "Payroll and payslips"],
    status: "live",
    href: "/zozostaff",
    pricingHref: "/zozostaff#pricing",
    billing: "Per staff member",
    accent: "#4b5d78",
    icon: "staff",
  },
  {
    key: "web",
    name: "ZozoWeb",
    tagline: "A website built from your live data",
    blurb: "A branded page with your real menu, prices and hours, on a free address or your own domain.",
    points: ["Booking, Shisha and Events templates", "Free address or your own domain", "Opening hours and gallery", "Order and booking buttons"],
    status: "soon",
    billing: "On request",
    accent: "#c13fc4",
    icon: "web",
  },
] as const

export const LIVE_MODULES = MODULES.filter((m) => m.status === "live")
export const SOON_MODULES = MODULES.filter((m) => m.status === "soon")
