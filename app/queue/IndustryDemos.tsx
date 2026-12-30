"use client"

// app/queue/IndustryDemos.tsx
//
// The body of an industry page: the hero preview, use cases, then the demos that industry lists in
// industryPages.ts, all locked to its example shop.
import styles from "./demo.module.css"
import hero from "./liveHero.module.css"
import own from "./industries.module.css"
import { IndustryProvider, useIndustry } from "./IndustryContext"
import type { IndustryPage, SectionId } from "./industryPages"
import { HeroRotator } from "./HeroRotator"
import { ChatDemo } from "./ChatDemo"
import { WhatsAppAdminDemo } from "./WhatsAppAdminDemo"
import { PaymentDemo } from "./PaymentDemo"
import { AiKeyDemo } from "./AiKeyDemo"
import { KioskDemo } from "./KioskDemo"
import { KioskPrinter } from "./KioskPrinter"
import { DisplayDemo } from "./DisplayDemo"
import { LandingPageDemo } from "./LandingPageDemo"
import { StaffBotDemo } from "./StaffBotDemo"
import { LocationsDemo } from "./LocationsDemo"
import { DashboardDemo } from "./DashboardDemo"
import { SetupDemo } from "./SetupDemo"

function Dashboard() {
  const { industry } = useIndustry()
  return <DashboardDemo shop={industry.shop} services={industry.services} />
}

const SECTIONS: Record<SectionId, { label: string; title: string; intro?: string; demo: () => React.ReactNode }> = {
  whatsapp: {
    label: "WhatsApp",
    title: "On their phone, customers book in the chat they already have.",
    intro: "Customers message your number at any hour to book, reschedule, cancel or ask if you are open, and you can take over with one tap.",
    demo: () => <ChatDemo />,
  },
  templates: {
    label: "When the customer hasn’t messaged you",
    title: "Kiosk customers get a WhatsApp too, and you choose the wording.",
    intro: "Someone who checks in at the kiosk has no open chat with you, so WhatsApp only lets you message them with a template Meta has approved. Switch each message on or off, reword it, and send it for approval from your dashboard.",
    demo: () => <WhatsAppAdminDemo />,
  },
  payments: {
    label: "Business plan: take payment or a deposit",
    title: "Hold the time with a deposit, so a booking is a real booking.",
    intro: "Connect a card provider (Yoco, Ozow, PayFast, Paystack or Peach Payments) and decide when customers pay: in full, a deposit, or after the service. Set the deadline and your refund policy, and add an approval step if you want to confirm each booking yourself. The money goes straight to your own account.",
    demo: () => <PaymentDemo />,
  },
  ai: {
    label: "Business plan: a smarter WhatsApp assistant",
    title: "Bring your own AI, and your assistant understands real sentences.",
    intro: "Add your own Claude (Anthropic) or OpenAI key, switch the AI on and set a monthly spending limit in rand. You pay your AI provider directly, and when the AI is off or paused at your limit, customers get the standard menu.",
    demo: () => <AiKeyDemo />,
  },
  kiosk: {
    label: "The self-serve kiosk",
    title: "At your door, walk-ins check themselves in.",
    intro: "Choose what the kiosk offers: bookings, the walk-in queue, or both. Every button, title and colour is yours to change, and it resets after each customer so details never show up for the next.",
    demo: () => <KioskDemo />,
  },
  printer: { label: "Printed tickets", title: "Send walk-ins away with a ticket in hand.", demo: () => <KioskPrinter /> },
  display: {
    label: "The waiting-area screen",
    title: "Put a TV in the waiting area, and everyone can see where they stand.",
    intro: "Open one link on any TV browser and leave it. You decide what it shows, and customer phone numbers are always masked.",
    demo: () => <DisplayDemo />,
  },
  website: {
    label: "Included with the Business plan · ZozoWeb",
    title: "A shop-branded website that turns visits into bookings.",
    intro: "Give customers one place to meet your shop, browse your services and choose Book now, Join the queue, or WhatsApp. This is a sample site and does not publish a real website.",
    demo: () => <LandingPageDemo />,
  },
  staff: {
    label: "Growth and Business: your team on WhatsApp",
    title: "Your staff get a WhatsApp bot of their own.",
    intro: "Publish a rota and your staff can check shifts, ask a colleague to swap and get shift and pay alerts, and managers approve swaps there too.",
    demo: () => <StaffBotDemo />,
  },
  locations: {
    label: "Business plan: more than one branch",
    title: "Run every branch from one business, each with its own queue.",
    intro: "Each location has its own queue, bookings, staff, opening hours, kiosk link and waiting-area screen link.",
    demo: () => <LocationsDemo />,
  },
  dashboard: {
    label: "Your side of the counter",
    title: "And this is what you see, live.",
    intro: "Every WhatsApp chat, kiosk check-in and booking lands on one dashboard the moment it happens.",
    demo: () => <Dashboard />,
  },
  setup: {
    label: "Set it up yourself",
    title: "From your logo to payday, set up your whole shop right here.",
    intro: "Brand it, add your team, let them clock in, and see their hours turn into pay. Change anything and the rest follows.",
    demo: () => <SetupDemo />,
  },
}

export function IndustryDemos({ page }: { page: IndustryPage }) {
  return (
    <IndustryProvider initialId={page.id} locked>
      <section className={`${styles.flow} ${hero.hero}`} id="top">
        <div className={hero.inner}>
          <span className={hero.eyebrow}>ZozoQueue for {page.name.toLowerCase()}</span>
          <h1 className={hero.title}>{page.headline}</h1>
          <p className={hero.lead}>{page.lead}</p>
          <div className={hero.stage}>
            <HeroRotator standalone={false} />
          </div>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>How {page.name.toLowerCase()} use it</h2>
          </div>
          <ul className={own.cases}>
            {page.useCases.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {page.sections.map((id, i) => {
        const s = SECTIONS[id]
        const tone = id === "dashboard" ? styles.dashSection : i % 2 === 0 ? styles.flow : undefined
        return (
          <section key={id} id={id} className={tone}>
            <div className={styles.wrapWide}>
              <p className={styles.sectionLabel}>{s.label}</p>
              <div className={styles.sectionHead}>
                <h2>{s.title}</h2>
              </div>
              {s.intro && <p className={id === "dashboard" ? styles.dashIntro : styles.sectionIntro}>{s.intro}</p>}
              {s.demo()}
            </div>
          </section>
        )
      })}
    </IndustryProvider>
  )
}
