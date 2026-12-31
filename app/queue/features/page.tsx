import type { ReactNode } from "react"
import "../../auth/theme.css"
import styles from "../demo.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"
import { FeatureShowcase } from "../FeatureShowcase"

export const metadata = {
  title: "ZozoQueue features — WhatsApp & kiosk booking and queueing",
  description: "Everything in ZozoQueue: WhatsApp booking, the self-service kiosk, live queue, waitlist, payments, staff, your own brand and more.",
}

const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"
const HOME_URL = "/queue"
const PRICING_URL = "/queue/pricing"

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

// The order here must match SCENES in FeatureShowcase.tsx.
const FEATURES: Array<{ title: string; text: string; icon: ReactNode; isNew?: boolean }> = [
  {
    title: "WhatsApp AI receptionist",
    text: "Books appointments, joins the queue, and answers “are you open?” without anyone touching a phone.",
    icon: <path d="M20.5 11.5a8 8 0 0 1-11.9 6.98L4 19.5l1.1-3.9A8 8 0 1 1 20.5 11.5Z" />,
  },
  {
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
    title: "Staff, shifts and payroll",
    text: "Every plan includes staff and a PIN-pad clock-in tablet. On Growth and Business, add rotas, shift swaps and payroll: clocked hours turn into gross pay, with PAYE and UIF estimated for you. No spreadsheet.",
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
    title: "Your own WhatsApp number",
    text: "Connect your own business number from Settings through Meta’s official sign-in pop-up. The number is yours, and Meta bills you directly for the WhatsApp messages.",
    isNew: true,
    icon: <path d="M20.5 11.5a8 8 0 0 1-11.9 6.98L4 19.5l1.1-3.9A8 8 0 1 1 20.5 11.5Z M9.5 9.5c.3 1.6 1.6 3 3.2 3.6" />,
  },
  {
    title: "Light or dark dashboard",
    text: "Switch the whole dashboard to a dark look that is easier on the eyes in a dim shop, and pick a light or dark theme for the waiting-area screen too.",
    isNew: true,
    icon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  },
  {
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

export default function FeaturesPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="features" />

      <section id="included">
        <div className={styles.wrapWide}>
          <p className={styles.sectionLabel}>Features</p>
          <div className={styles.sectionHead}>
            <h1>Everything the front of your shop needs, in one system.</h1>
          </div>
          <FeatureShowcase features={FEATURES} />
          <p style={{ marginTop: 32 }}>
            Which plan includes what? <a href={PRICING_URL}>See the full comparison</a>.
          </p>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.wrap} style={{ textAlign: "center" }}>
          <h2 style={{ margin: "0 auto" }}>Want to see it on your own shop?</h2>
          <p style={{ marginLeft: "auto", marginRight: "auto" }}>
            We&rsquo;ll run ZozoQueue on your own WhatsApp number and kiosk, with your own services and hours, in a
            20-minute walkthrough.
          </p>
          <div className={styles.heroCtas} style={{ justifyContent: "center" }}>
            <a className={`${styles.btn} ${styles.btnPrimary}`} href={`${HOME_URL}#contact`}>
              Book a demo
            </a>
            <a className={`${styles.btn} ${styles.btnSecondary}`} href={SIGN_UP_URL}>
              Try for free
            </a>
          </div>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
