// app/shisha/products.ts
// ZozoShisha's own products: the "Products" menu and each /shisha/products/<slug> page read from here.
export type ShishaProduct = {
  slug: string
  label: string
  hint: string
  headline: string
  lead: string
  demo?: "counter" | "floor" | "tv" | "payment" | "analytics"
  points: Array<[title: string, text: string]>
  /** A fuller site for this product, if it has one. */
  site?: { href: string; label: string }
}

export const SHISHA_PRODUCTS: ShishaProduct[] = [
  {
    slug: "counter", label: "Counter", hint: "Your till and live sessions", demo: "counter",
    headline: "Run every hookah from the counter.",
    lead: "Start sessions, approve requests, refill and close, with a live timer on each hookah.",
    points: [
      ["Quick to start", "Pick a flavour, scan the sticker on the hookah or auto-assign a free one, and start."],
      ["Refill alerts", "You set the session length and how much warning staff get."],
      ["Requests in one place", "Table and WhatsApp orders wait for one-tap approval."],
      ["Receipts", "Print 80mm receipts and request slips from the browser."],
    ],
  },
  {
    slug: "floor-pos", label: "Floor POS (mobile)", hint: "Take orders at the table", demo: "floor",
    headline: "Take the order at the table.",
    lead: "Staff use a phone or tablet, and the order lands on the counter as a request. It’s an optional add-on we switch on for your venue.",
    points: [
      ["No walking back", "Send the order without leaving the floor."],
      ["One person approves", "The session starts when the counter accepts the request."],
      ["Access levels", "Choose whether each person can view the floor, run sessions or manage the venue."],
    ],
  },
  {
    slug: "tv-display", label: "TV display", hint: "The Shisha Monitor for your wall", demo: "tv",
    headline: "Put the whole floor on the wall.",
    lead: "The Shisha Monitor shows walk-ins which hookahs are free and what’s on your flavour menu.",
    points: [
      ["Four screens", "Hookah cards, a countdown ring, a menu board and live orders. Those you switch on take turns."],
      ["Time’s-up alert", "An optional full-screen alert so nobody misses it."],
      ["Your words and look", "Rename statuses, add a ticker and choose dark or light. Custom colours need branding enabled."],
      ["Safe in public", "Customer names are off by default, and first names only when on."],
    ],
  },
  {
    slug: "payments", label: "Payments", hint: "Card, cash, EFT and pay links", demo: "payment",
    headline: "Every session paid and accounted for.",
    lead: "Record Card, Cash or EFT at the counter, or connect Yoco and send customers a payment link.",
    points: [
      ["At the counter", "Staff record how each session was paid and can print a receipt."],
      ["Pay before it starts", "With Yoco, approving a request can send a link. The session starts once they’ve paid."],
      ["Rejected after paying", "The customer is told they’ll be refunded in full."],
      ["Tips", "Add an optional tip, credited to the staff member and kept apart from the price."],
      ["Happy hour", "Take a percentage off on the days and times you choose."],
    ],
  },
  {
    slug: "analytics", label: "Analytics", hint: "Takings, flavours and busy hours", demo: "analytics",
    headline: "Know what the night really made.",
    lead: "Takings, flavours and busy hours, recorded as your team works.",
    points: [
      ["End-of-day close-out", "Money by payment method, tips, top flavours and busiest hours. Count the cash against what’s expected."],
      ["Profit per flavour", "Track tobacco in grams and see what each flavour earns after tobacco."],
      ["Coal use", "Daily usage and cost, with a low-stock warning."],
      ["Session history", "Filter by date, flavour, station, payment or customer, and download a CSV."],
    ],
  },
  {
    slug: "lounge", label: "Lounge", hint: "Premium: door, pods and members",
    headline: "Run your members’ lounge too.",
    lead: "ZozoShisha Lounge adds a door check and timed pods to your shisha venue. Included with Shisha Plus and higher.",
    site: { href: "/lounge", label: "Explore Lounge" },
    points: [
      ["Member IDs on WhatsApp", "Members join in chat and get an ID with a QR code. Staff check their real ID in person."],
      ["A door that checks", "Membership, house rules, ban list and capacity are checked before anyone is let in."],
      ["Timed pods", "Start, extend and end pod sessions, with a cleaning step before the next guest."],
      ["Shisha from the pod", "Start a hookah on an occupied pod. It runs and is paid in ZozoShisha."],
      ["Close the night", "See who is still inside, what is running and what is unpaid."],
    ],
  },
]

export const productHref = (slug: string) => `/shisha/products/${slug}`
