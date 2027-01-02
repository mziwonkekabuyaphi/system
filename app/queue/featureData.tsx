// app/queue/featureData.tsx
//
// Every feature card in one place. Each card's `scene` says which animation sits beside it
// (see SCENES in FeatureShowcase.tsx). Cards listed in OVERVIEW_SCENES appear on the overview
// page (/queue); all the others appear on /queue/features.

import type { ReactNode } from "react"

export type SceneKey =
  | "ai"
  | "kiosk"
  | "clash"
  | "queue"
  | "waitlist"
  | "ticket"
  | "payroll"
  | "hours"
  | "brand"
  | "payments"
  | "bookingRules"
  | "queueRules"
  | "domain"
  | "whatsapp"
  | "theme"
  | "aiKey"
  | "website"
  | "locations"
  | "staffChat"
  | "voice"

export type Feature = { scene: SceneKey; title: string; text: string; icon: ReactNode; isNew?: boolean }

const FEATURES: Feature[] = [
  {
    scene: "voice",
    title: "Book by WhatsApp voice note",
    text: "Customers just say what they want. The assistant writes it down, shows them what it heard, then books or queues them like a typed message. It’s an AI feature you switch on; with your own AI key, it needs to be OpenAI.",
    isNew: true,
    icon: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      </>
    ),
  },
  {
    scene: "ai",
    title: "WhatsApp AI receptionist",
    text: "Books appointments, joins the queue, and answers “are you open?” without anyone touching a phone.",
    icon: <path d="M20.5 11.5a8 8 0 0 1-11.9 6.98L4 19.5l1.1-3.9A8 8 0 1 1 20.5 11.5Z" />,
  },
  {
    scene: "kiosk",
    title: "Self-service kiosk",
    text: "A tablet by the door where walk-ins book a time or join the queue in a few taps, in your name, logo and colours. It prints a queue ticket or booking reference, then resets itself after every customer.",
    icon: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M9 8h6M9 12h6M9 16h3" />
      </>
    ),
  },
  {
    scene: "clash",
    title: "Bookings that can’t clash",
    text: "Two customers can’t get the same staff member at the same time, even if they confirm in the same second.",
    icon: (
      <>
        <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
  },
  {
    scene: "queue",
    title: "Live queue with wait estimates",
    text: "Customers get a ticket, a place in line and an estimated wait. Appointments and the walk-in line sit on one screen that updates as it happens.",
    icon: (
      <>
        <path d="M8 6h12M8 12h12M8 18h12" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" />
      </>
    ),
  },
  {
    scene: "waitlist",
    title: "Waitlist for full days",
    text: "When a day is full, customers ask to be told if a time opens up. When someone cancels, the next person is messaged.",
    isNew: true,
    icon: (
      <>
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </>
    ),
  },
  {
    scene: "ticket",
    title: "Branded booking ticket",
    text: "Business plan. Confirmations can carry a ticket with a QR code, in your colours, sent straight to the customer on WhatsApp.",
    icon: (
      <>
        <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Z" />
        <path d="M9 11h2v2H9zM14 9v6" />
      </>
    ),
  },
  {
    scene: "payroll",
    title: "Staff, shifts and payroll",
    text: "Every plan includes staff. On Growth and Business, add a PIN-pad clock-in tablet, rotas, shift swaps and payroll: clocked hours turn into gross pay, with PAYE and UIF estimated for you. No spreadsheet.",
    icon: (
      <>
        <circle cx="9" cy="8.2" r="3.1" />
        <path d="M3.3 20c0-3.4 2.6-6.1 5.7-6.1s5.7 2.7 5.7 6.1" />
        <circle cx="17.2" cy="8.4" r="2.5" />
        <path d="M15.6 14.3c2.4.5 4.2 2.9 4.2 5.7" />
      </>
    ),
  },
  {
    scene: "hours",
    title: "Business hours, enforced",
    text: "Set your hours once. The WhatsApp bot and kiosk simply can’t accept a booking outside them.",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.2 1.9" />
      </>
    ),
  },
  {
    scene: "brand",
    title: "Your brand, not ours",
    text: "Your logo and colours on every screen customers see, with the option to remove “Powered by ZozoQueue” entirely.",
    icon: (
      <>
        <path d="M12.4 3H5.8A1.8 1.8 0 0 0 4 4.8v6.6c0 .48.19.93.53 1.27l8.4 8.4a1.8 1.8 0 0 0 2.54 0l6.6-6.6a1.8 1.8 0 0 0 0-2.54l-8.4-8.4A1.8 1.8 0 0 0 12.4 3Z" />
        <circle cx="8.4" cy="8.4" r="1.3" />
      </>
    ),
  },
  {
    scene: "payments",
    title: "Payments and deposits",
    text: "Business plan. Optional. Ask customers to pay in full or put down a deposit to hold their time, or take payment after the service. You set the deadline and the refund policy, and unpaid bookings release their slot. Connect Yoco, Ozow, PayFast, Paystack or Peach Payments, and the money goes straight to your own account.",
    isNew: true,
    icon: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M3 10h18M7 15h3" />
      </>
    ),
  },
  {
    scene: "bookingRules",
    title: "Booking rules you control",
    text: "Minimum notice, how far ahead people can book, cancel and reschedule cut-offs, limits per customer, repeat appointments, and an optional approval step where you confirm each booking yourself.",
    isNew: true,
    icon: (
      <>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </>
    ),
  },
  {
    scene: "queueRules",
    title: "Queue rules you control",
    text: "Auto-call the next customer, set a maximum queue size, warn people a few places before their turn, let them leave or check their place, show an estimated wait, and choose whether walk-ins join on WhatsApp, the kiosk or both.",
    isNew: true,
    icon: (
      <>
        <path d="M4 6h16M4 12h10M4 18h6" />
        <path d="M17 14l3 3-3 3" />
      </>
    ),
  },
  {
    scene: "domain",
    title: "Your own web address",
    text: "Business plan. Put your booking page, kiosk and waiting-area screen on your own domain, like book.yourshop.com. Type the address, add the records we show you, and we check them and connect it for you.",
    isNew: true,
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.6 2.7 3.8 5.7 3.8 9s-1.2 6.3-3.8 9c-2.6-2.7-3.8-5.7-3.8-9S9.4 5.7 12 3Z" />
      </>
    ),
  },
  {
    scene: "whatsapp",
    title: "Your own WhatsApp number",
    text: "Connect your own business number from Settings through Meta’s official sign-in pop-up. The number is yours, and Meta bills you directly for the WhatsApp messages.",
    isNew: true,
    icon: <path d="M20.5 11.5a8 8 0 0 1-11.9 6.98L4 19.5l1.1-3.9A8 8 0 1 1 20.5 11.5Z M9.5 9.5c.3 1.6 1.6 3 3.2 3.6" />,
  },
  {
    scene: "theme",
    title: "Light or dark dashboard",
    text: "Switch the whole dashboard to a dark look that is easier on the eyes in a dim shop, and pick a light or dark theme for the waiting-area screen too.",
    isNew: true,
    icon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  },
  {
    scene: "aiKey",
    title: "Bring your own AI",
    text: "Business plan. Add your own Claude (Anthropic) or OpenAI key and your WhatsApp assistant understands normal sentences. Set a monthly limit in rand and see what it uses. You pay your AI provider directly, and with the AI off or paused customers get the standard menu.",
    isNew: true,
    icon: (
      <>
        <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
        <path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8L18 15Z" />
      </>
    ),
  },
  {
    scene: "website",
    title: "Your own landing page",
    text: "Business plan. Give customers a mobile-friendly website with your headline, photos, services, prices, opening hours and optional WhatsApp contact. Preview before publishing on a free yourshop.zozoweb.co.za address; an own domain uses the Custom domain module. Services, prices and hours refresh from your settings about every five minutes. There is no live queue count, and visitors keep seeing your normal booking page until you publish.",
    isNew: true,
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 9h18M7 14h6M7 17h4" />
      </>
    ),
  },
  {
    scene: "locations",
    title: "Multiple locations",
    text: "Business plan. Run more than one branch from one business. Each location has its own queue, bookings, staff and opening hours, and its own kiosk and waiting-area screen links.",
    isNew: true,
    icon: (
      <>
        <path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21Z" />
        <circle cx="12" cy="10.5" r="2.3" />
      </>
    ),
  },
  {
    scene: "staffChat",
    title: "Your staff on WhatsApp",
    text: "Growth and Business. Add a staff member’s number and they can message your shop’s WhatsApp to see their shifts, ask a colleague to swap, and get shift and pay alerts. Managers approve swaps there too. Optional, and it needs a connected WhatsApp number.",
    isNew: true,
    icon: (
      <>
        <circle cx="9" cy="8.2" r="3.1" />
        <path d="M3.3 20c0-3.4 2.6-6.1 5.7-6.1s5.7 2.7 5.7 6.1" />
        <path d="M21 11.5a5 5 0 0 1-7.4 4.4L11 16.6l.8-2.5A5 5 0 1 1 21 11.5Z" />
      </>
    ),
  },
];

const OVERVIEW_SCENES: SceneKey[] = ["voice", "clash", "queue", "bookingRules", "queueRules", "brand"]

export const OVERVIEW_FEATURES = OVERVIEW_SCENES.map((key) => FEATURES.find((ft) => ft.scene === key)!)
export const OTHER_FEATURES = FEATURES.filter((ft) => !OVERVIEW_SCENES.includes(ft.scene))
