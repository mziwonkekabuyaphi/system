// app/events/page.tsx: ZozoEvents overview (the front page of the Events site).
// A server component. The prices come from the same tables the invoices use (lib/services/event-pricing.ts), so they
// can't drift from what is billed. Every feature below was checked against app/admin/events, app/scan, the WhatsApp
// ticket flow (lib/services/event-tickets.ts, vvip-tables.ts) and the Event settings.
// Tickets are sold on WhatsApp and at the box office today. The website lists events and tiers, and its Buy button opens
// WhatsApp, so nothing here claims checkout on the website.

import Link from "next/link"
import type { ComponentType } from "react"
import {
  ArrowRight, ArrowUpRight, BarChart3, BellRing, CalendarDays, Check, ClipboardList, Globe, KeyRound, Landmark, Music2, PartyPopper,
  Percent, ReceiptText, ShieldCheck, Smartphone, Sparkles, Ticket, Users, Wallet, Wine,
} from "lucide-react"

import { getEventPublicPricing, randsFromCents } from "@/lib/services/event-pricing"
import { Faq, type FaqItem } from "./Faq"
import { LiveGateDemo } from "./LiveGateDemo"
import { GET_EVENTS_MAILTO, SIGN_IN_URL } from "./EventsNav"
import { PlanCards } from "./PlanCards"
import styles from "./events.module.css"

export const revalidate = 3600

type Icon = ComponentType<{ size?: number }>

const WHO: ReadonlyArray<readonly [Icon, string, string]> = [
  [Wine, "Clubs and bars", "Door sales, a box office at the till, and VIP tables sold with a bar tab."],
  [PartyPopper, "Promoters and parties", "Early bird and general tiers on WhatsApp, with sold and inside counts you can watch live."],
  [Music2, "Shows and festivals", "Capacity per tier, tickets with more than one entry, and gates your team can name."],
  [Landmark, "Venues with a website", "If your site is built with Ndithini, your events and tiers appear on it by themselves, with a Buy tickets button."],
] as const

const STEPS = [
  ["01", "Create the event", "Add the name, date, place and a banner. Add ticket tiers, each with a price, a capacity and a number of entries. Put it on sale when you’re ready."],
  ["02", "Sell it", "On WhatsApp, customers pick the event, the tier and how many, then pay. At the box office, your team sells cash, card, EFT or Passport."],
  ["03", "Tickets arrive", "The ticket lands in WhatsApp as an image with a QR code, in your colours. At the counter you can print QR tickets or wristbands."],
  ["04", "Scan at the gate", "Scan with a phone camera or a hardware scanner. Every scan is logged, and the sold and inside counts update as you go."],
] as const

const SCAN_RESULTS = [
  ["ACCESS GRANTED", "Let them in", "var(--ok)"],
  ["ALREADY CHECKED IN", "All entries on this ticket are used", "var(--hold)"],
  ["TICKET CANCELLED", "Cancelled or refunded", "var(--late)"],
  ["WRONG EVENT", "This ticket is for another event", "var(--sky)"],
  ["INVALID TICKET", "No ticket matches this code", "var(--late)"],
  ["GATE CLOSED", "Event has ended, no entry", "var(--faint)"],
] as const

const FEATURES: ReadonlyArray<readonly [Icon, string, string]> = [
  [Ticket, "Ticket tiers", "Price, capacity and entries per tier. Free tiers need no payment, and a tier can be switched off without deleting it."],
  [ClipboardList, "Sales rules", "Limit how many a customer can buy at once (1 to 10) or per event, and stop sales a set time before the event starts."],
  [Wallet, "Passport and refunds", "Customers can pay from their Passport balance. Cancel and refund a ticket, and the money goes back to their Passport, or is recorded for you to hand back."],
  [BarChart3, "Event analytics", "Sales, revenue over time, sales by tier, attendance against capacity, your top events and alerts, all on one screen."],
  [KeyRound, "Permissions per person", "Viewing events, managing events, viewing sales, issuing tickets, refunding and scanning are all separate, so the door person scans and the till person sells."],
  [Globe, "Your website, kept up to date", "On a Ndithini website, an event you add in admin appears by itself, with its tiers and tables. Buy buttons open WhatsApp with the event already named."],
  [CalendarDays, "Early bird windows", "Give a tier its own opening and closing time, so one price closes and the next opens without you touching it."],
  [BellRing, "Reminders and cancellations", "Send a WhatsApp reminder the day before. Cancel an event and unused tickets are cancelled and refunded, with holders told."],
  [Smartphone, "Box office on a staff phone", "Staff you allow sell cash, card or EFT from their own phone, behind their PIN. Needs the Box office add-on and Staff Management."],
  [Sparkles, "Complimentary tickets", "Event managers can issue free tickets for guests and staff. They get a QR code and scan like any other."],
  [ReceiptText, "Every scan on record", "Valid scans, duplicates and refusals are all kept in the event’s scan log, with the gate and the time."],
  [Users, "One customer list", "People who buy a ticket are in the same customer list as everything else you run with Ndithini."],
] as const

const BIGGER = [
  ["Multi-day events", "Give each day its own times and capacity. Sell full passes or day passes, and each ticket gets one entry on every day it covers."],
  ["Reserved seating", "Lay out rows and seats for each tier. On WhatsApp, customers take the best seats available or choose their own."],
  ["Attendee names", "Ask who will use each ticket. The name shows at the gate, and you can download the attendee list."],
] as const

const FAQS: readonly FaqItem[] = [
  ["Can I run a three-day conference or festival?", "Yes. Set up each day with its times and capacity, then choose which tiers are full passes and which are day passes. A day can’t be oversold."],
  ["Can customers pick their seats?", "Yes. Switch on reserved seating, lay out each section, and customers choose seats on WhatsApp or take the best available."],
  ["Can customers buy tickets on my website?", "Today tickets are sold on WhatsApp and at the box office. If your website is built with Ndithini, it lists your events and tiers on its own, and each Buy tickets button opens WhatsApp with the event named, so the customer is one tap from buying."],
  ["How do customers pay?", "From their Passport balance, or by card, with the money going into your own card account and not ours. Free tiers need no payment. Tickets are issued once the payment is confirmed."],
  ["What do I need at the gate?", "A phone with a camera, opened on your scanner page. A hardware QR scanner also works, and so does typing a ticket number, phone number or email when a code won’t scan."],
  ["Do you take a cut of my ticket sales?", "No percentage. We bill a fixed fee per ticket, set by your plan, and the prices on this page are read from our billing tables. Card payments go into your account."],
  ["Can I sell tables as well as tickets?", "Yes, with the Tables and Tabs add-on. A table package has its own price, a bar-tab credit and a number of tables, and customers can book one in WhatsApp."],
  ["Can I refund a ticket?", "Yes. Cancel and refund it from the order, and the money returns to the customer’s Passport. If they paid another way, it’s recorded as refunded and you hand the money back yourself."],
  ["Who can sell, scan and refund?", "Each staff member gets only the permissions they need. Selling, scanning, viewing sales and refunding are all separate."],
  ["Does it work with ZozoLounge or ZozoShisha?", "Yes, and none of them needs another. They share one admin, one staff list and one customer list, so a ticket buyer is the same person in all of them."],
]

export default async function EventsOverview() {
  const pricing = await getEventPublicPricing()
  const standard = pricing.plans[0]
  const f = (c: number) => randsFromCents(c, pricing.currency)
  const headline = standard && standard.monthlyFeeCents === 0 ? `${f(standard.perTicketCents)} a ticket` : standard ? `From ${f(standard.monthlyFeeCents)} a month` : "Simple pricing"

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> TICKETING FOR CLUBS, PROMOTERS AND VENUES</div>
              <h1>Sell it on WhatsApp. <em>Scan it at the gate.</em></h1>
              <p className={styles.lead}>
                ZozoEvents sells your tickets on WhatsApp and at the box office, puts a QR code in every customer’s hand, and
                checks people in at the gate from any phone. You see sold, inside and refused numbers live.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href={GET_EVENTS_MAILTO}>Get ZozoEvents for your venue <ArrowUpRight size={17} /></a>
                <Link className={styles.btnGhost} href="/events/how-it-works">See how it works <ArrowRight size={16} /></Link>
              </div>
              <div className={styles.proof}>
                <div><b>{headline}</b>{standard && standard.monthlyFeeCents === 0 ? "No monthly fee" : "Billed monthly"}</div>
                <div><b>Tickets on WhatsApp</b>No app for customers</div>
                <div><b>Gate in any phone</b>Or a hardware scanner</div>
              </div>
            </div>
            <LiveGateDemo />
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why venues use it">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}><ShieldCheck /><span><strong>The database does the sums</strong><small>Sales, check-ins and refunds all run as database transactions, never as arithmetic on a screen.</small></span></div>
            <div className={styles.trustItem}><ReceiptText /><span><strong>Every scan is on record</strong><small>Valid scans and refusals are both logged, with the gate and the time.</small></span></div>
            <div className={styles.trustItem}><Wallet /><span><strong>Card money is yours</strong><small>Card payments go into your own account. We only start the checkout.</small></span></div>
            <div className={styles.trustItem}><Percent /><span><strong>Your limits really hold</strong><small>Tickets per purchase, per customer and when sales stop are enforced in the database, not just shown.</small></span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="who">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Who it’s for</span>
            <h2>Built for anyone who <em>sells a night out.</em></h2>
            <p>If people buy a ticket and you check it at a door, ZozoEvents is for you.</p>
          </div>
          <div className={styles.who}>
            {WHO.map(([I, title, body]) => (
              <article key={title} className={styles.whoCard}>
                <span className={styles.featIcon}><I size={20} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="how">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>An event, start to finish</span>
              <h2>From “we’re doing a night” <em>to a full house.</em></h2>
            </div>
            <p>Create the event once. Customers buy it where they already are, and your team sees every ticket from the sale to the scan.</p>
          </div>
          <div className={styles.steps}>
            {STEPS.map(([n, title, body]) => (
              <article key={n} className={styles.step}>
                <div className={styles.stepNum}>{n}</div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} id="gate">
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.results} role="img" aria-label="The six results the gate scanner can show">
              {SCAN_RESULTS.map(([title, note, tone]) => (
                <div key={title} className={styles.resRow} style={{ ["--tone" as string]: tone }}><b>{title}</b><span>{note}</span></div>
              ))}
            </div>
            <div>
              <span className={styles.kicker}>The gate</span>
              <h2>A clear answer <em>in a second.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Two scanners to choose from.</b> Express keeps the camera open between tickets and is built for queues. Classic has a big Scan Ticket button, torch and flip.</span></li>
                <li><Check /><span><b>Hardware scanners work.</b> The scan field keeps focus, so a handheld QR scanner or a typed ticket number both go straight through.</span></li>
                <li><Check /><span><b>Type it if the code won’t scan.</b> Look a ticket up by ticket number, phone number or email.</span></li>
                <li><Check /><span><b>Only your phones, if you like.</b> Pair your gate phones and no other phone can scan.</span></li>
                <li><Check /><span><b>Name your gates.</b> Pick the event and the gate (Main Gate to start with). The scanner remembers your choice on that device.</span></li>
                <li><Check /><span><b>It opens when you say.</b> Check-in opens a set time before the event starts (3 hours by default) and closes when it ends.</span></li>
                <li><Check /><span><b>More than one entry.</b> A tier can allow several entries, and the scanner counts them.</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="tickets">
        <div className={styles.wrap}>
          <div className={`${styles.split} ${styles.splitRev}`}>
            <div>
              <span className={styles.kicker}>Tickets and the box office</span>
              <h2>Tickets people <em>actually keep.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>A ticket in your colours.</b> Choose the classic or modern layout, your header colours and logo, and decide whether it shows the price, the reference, a phone number or your address.</span></li>
                <li><Check /><span><b>Sold at the counter too.</b> The box office takes cash, card, EFT or Passport, and managers can issue complimentary tickets.</span></li>
                <li><Check /><span><b>Print what you prefer.</b> QR tickets on the receipt printer, or wristbands on a wristband printer. Print automatically, on request, or not at all.</span></li>
                <li><Check /><span><b>Already inside, if you like.</b> Counter tickets can be marked as admitted straight away, for sales made at the door.</span></li>
              </ul>
            </div>
            <div className={styles.ticket} role="img" aria-label="Example of a ZozoEvents ticket with a QR code">
              <div className={styles.ticketHead}><small>TICKET CONFIRMED</small><strong>Friday Sessions</strong></div>
              <div className={styles.ticketBody}>
                <dl>
                  <div><dt>TIER</dt><dd>General entry</dd></div>
                  <div><dt>TICKET</dt><dd>TKT-4F2A9C21</dd></div>
                  <div><dt>DOORS</dt><dd>Fri, 21:00</dd></div>
                </dl>
                <div className={styles.qr} aria-hidden="true">
                  {Array.from({ length: 81 }, (_, i) => <i key={i} className={((i * 7 + (i % 9) * 3 + Math.floor(i / 9)) % 3 === 0 || [0, 1, 2, 9, 11, 18, 19, 20, 6, 7, 8, 15, 17, 24, 25, 26, 54, 55, 56, 63, 65, 72, 73, 74].includes(i)) ? styles.on : undefined} />)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="bigger">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Beyond one night</span>
            <h2>Conferences, theatres <em>and weekends.</em></h2>
            <p>Switch on what an event needs. Single-day, standing events stay as simple as before.</p>
          </div>
          <div className={styles.feats}>
            {BIGGER.map(([title, body]) => (
              <article key={title} className={styles.feat}>
                <h3 style={{ marginTop: 0 }}>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="tables">
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.results} role="img" aria-label="Example VIP table packages">
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--accent)" }}><b>BOOTH PACKAGE</b><span>Table + bar tab credit</span></div>
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--sky)" }}><b>VIP PACKAGE</b><span>Bigger table, bigger tab</span></div>
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--ok)" }}><b>BOOKED</b><span>Table pass with a QR code</span></div>
            </div>
            <div>
              <span className={styles.kicker}>Tables and tabs</span>
              <h2>Sell the table, <em>not just the door.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Packages with a bar tab.</b> Each package has its own price, a bar-tab credit and a number of tables, and belongs to an event.</span></li>
                <li><Check /><span><b>Booked in WhatsApp.</b> Customers choose the event and package, or just type “tables”, and pay from their Passport or by card.</span></li>
                <li><Check /><span><b>Give them the next table, or let them pick.</b> You choose whether customers see the free tables and choose one.</span></li>
                <li><Check /><span><b>Deposits, if you want them.</b> Customers pay part now and the rest by your deadline or at the venue.</span></li>
                <li><Check /><span><b>A pass for every guest.</b> The host gets one QR code per seat to forward, and you see who has arrived.</span></li>
                <li><Check /><span><b>Your word for it.</b> Call them Booths, Suites or anything else, and your customers see your word.</span></li>
              </ul>
              <p className={styles.fine}>Tables and tabs is an add-on, switched on per venue.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="features">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Everything the night runs on</span>
            <h2>The details that make a <em>full venue</em> calm.</h2>
            <p>Built around how events really run: tiers, limits, counters, gates and the people working them.</p>
          </div>
          <div className={styles.feats}>
            {FEATURES.map(([I, title, body]) => (
              <article key={title} className={styles.feat}>
                <span className={styles.featIcon}><I size={20} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Simple pricing</span>
            <h2>Pay per ticket, <em>or go flat.</em></h2>
            <p>Start on Standard with no monthly fee, and move to a monthly plan when you sell enough to make it cheaper. All prices are in rands.</p>
          </div>
          <PlanCards pricing={pricing} />
          <div className={styles.btnRow} style={{ justifyContent: "center" }}>
            <Link className={styles.btnPrimary} href="/events/pricing">Estimate your monthly bill <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <section className={styles.section} id="faq">
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2>Good to know <em>before you start.</em></h2>
              <p>Want the full walkthrough? The <Link href="/events/guide" style={{ color: "var(--accent)", fontWeight: 700 }}>guide</Link> covers set-up and the night itself, step by step.</p>
            </div>
            <Faq items={FAQS} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Ready when you are</span>
        <h2>Fill the room, <em>then check it in.</em></h2>
        <p>Tell us about your venue and we’ll switch ZozoEvents on for your business and help you set up your first event, tiers and gate.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_EVENTS_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <a className={styles.btnGhost} href={SIGN_IN_URL}>Already a customer? Sign in <ArrowRight size={16} /></a>
        </div>
      </section>
    </>
  )
}
