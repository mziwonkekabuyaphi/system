// app/events/guide/page.tsx: set-up and the night itself, step by step. Steps follow the screens in app/admin/events
// (Events, Box office, Gate), Settings > Event settings and the scanner at /scan/<shop>, so they match what staff will see.

import Link from "next/link"
import { Info } from "lucide-react"
import type { Metadata } from "next"

import styles from "../events.module.css"

export const metadata: Metadata = {
  title: "Guide",
  description: "Set up ZozoEvents step by step: create an event, add ticket tiers, sell on WhatsApp and at the box office, scan at the gate and refund.",
}

const TOC = [
  ["start", "Before you start"],
  ["event", "Create your first event"],
  ["settings", "Event settings"],
  ["sell", "Selling tickets"],
  ["gate", "The gate"],
  ["tables", "Tables and tabs"],
  ["after", "Refunds and closing"],
] as const

const link = { color: "var(--accent)", fontWeight: 700 } as const

export default function EventsGuide() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Guide</span>
          <h1>From switched on <em>to first scan.</em></h1>
          <p className={styles.lead}>Everything you need to set up ZozoEvents and run a night with it. The screens are called Events, Box office and Gate, and you’ll find them under Events in your admin.</p>
        </div>
      </section>

      <div className={styles.wrap}>
        <div className={styles.guide}>
          <nav className={styles.toc} aria-label="On this page">
            {TOC.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>

          <div className={styles.doc}>
            <section id="start">
              <h2>Before you start</h2>
              <p>Ndithini switches ZozoEvents on for your business. <a href="mailto:hello@ndithini.com?subject=Switch%20on%20ZozoEvents" style={link}>Ask us</a> and we’ll do it. Customers buy on WhatsApp, so your WhatsApp number needs to be connected to your account.</p>
              <div className={styles.callout}><Info size={18} /><span>Each person on your team gets only the permissions they need: viewing events, managing events, viewing sales, issuing tickets, refunding and scanning are separate. Ask the owner to set them under Staff.</span></div>
            </section>

            <section id="event">
              <h2>Create your first event</h2>
              <ol>
                <li><b>Add the event.</b> Open Events and add a new event with a name, a description, the place, the start time and (if you have one) the end time, and a banner image.</li>
                <li><b>Add ticket tiers.</b> Each tier has a name, a price, a capacity and a number of entries. A free tier has a price of zero.</li>
                <li><b>Running over several days?</b> Choose multi-day, give each day a date, times and capacity, then set which days each tier covers.</li>
                <li><b>Early bird?</b> Give a tier a sales open or sales close time.</li>
                <li><b>Seats or names?</b> Switch them on in Event settings, then on the event. For seats, save the event and use <b>Seating</b> to lay out each tier.</li>
                <li><b>Put it on sale.</b> A new event is a draft. When you’re ready, put it on sale. You can take it off sale again at any time.</li>
                <li><b>Check it on WhatsApp.</b> Message your own number and tap Events. You should see the event, its tiers, the prices and what’s left.</li>
              </ol>
              <p>Ending an event closes ticket sales and the gate. Tickets that weren’t used stay as they are, and tickets already sold aren’t refunded automatically.</p>
            </section>

            <section id="settings">
              <h2>Event settings</h2>
              <p>Open <b>Settings &gt; Event settings</b>. The defaults work, but these are worth a look before your first night:</p>
              <ul>
                <li><b>Sales rules:</b> how many tickets one person can buy at once (up to 10), a limit per customer for each event, and when sales stop before the event starts.</li>
                <li><b>Ticket design:</b> the classic or modern layout, your header colours, and what shows on the ticket: logo, price, reference, phone number and address.</li>
                <li><b>Box office:</b> whether tickets print automatically, on request or never, whether the till prints QR tickets or wristbands, and whether counter tickets are marked as already inside.</li>
                <li><b>Scanner:</b> the Express scanner (camera first, built for queues) or the Classic one, and how early the gate opens. Your scanner link is shown here too.</li>
                <li><b>Tables:</b> whether customers pick their own table, your own word for a table, deposits and guest passes.</li>
                <li><b>Reminders and notices:</b> a day-before reminder and cancellation notices. Without an approved WhatsApp template, they only reach people who messaged you in the last 24 hours.</li>
                <li><b>Seating and attendee names:</b> off until you switch them on.</li>
              </ul>
            </section>

            <section id="sell">
              <h2>Selling tickets</h2>
              <h3>On WhatsApp</h3>
              <p>Customers tap <b>Events</b>, choose the event and the tier, pick how many, and pay from their Passport balance or by card. Free tiers go straight through. The ticket arrives as an image with a QR code once the payment is confirmed, and they can ask for it again under <b>My tickets</b>.</p>
              <h3>At the box office</h3>
              <ol>
                <li>Open <b>Box office</b> and pick the event, the tier and the quantity.</li>
                <li>Choose how the customer is paying: cash, card, EFT or Passport. Complimentary tickets are for event managers only.</li>
                <li>Press sell. If you’ve set up printing, the tickets or wristbands print.</li>
              </ol>
              <h3>On a staff phone</h3>
              <p>With Staff Management and the Box office add-on on, tick <b>box office</b> for a staff member. They unlock it with their clock-in PIN and sell by cash, card or EFT. Refunds and complimentary tickets stay in admin.</p>
            </section>

            <section id="gate">
              <h2>The gate</h2>
              <ol>
                <li><b>Open your scanner link</b> on a phone. It’s at <b>/scan/your-shop</b>, and Settings shows it for you. To stop other phones scanning, pair your gate phones under <b>Scanner phones</b> before event day.</li>
                <li><b>Pick the event and the gate.</b> The scanner starts on the event that’s running now and remembers your gate on that device.</li>
                <li><b>Scan.</b> Point the camera at the QR code. A handheld scanner works too, and you can type a ticket number, phone number or email if a code won’t scan.</li>
                <li><b>Read the answer.</b> Access granted, already checked in, ticket cancelled, wrong event, invalid ticket or gate closed.</li>
              </ol>
              <p>The same check-in is also on the <b>Gate</b> screen in your admin, with a live board of the last scans, sold, admitted and refused.</p>
            </section>

            <section id="tables">
              <h2>Tables and tabs</h2>
              <p>If the Tables and Tabs add-on is on, add table packages in <b>VVIP</b>: a name, a price, a bar-tab credit and how many tables, linked to an event. Customers can then book in WhatsApp by choosing the event and package, or by typing “tables”. You can see who booked, and add a booking yourself for someone at the counter.</p>
            </section>

            <section id="after">
              <h2>Refunds and closing</h2>
              <ul>
                <li><b>Refund a ticket:</b> open Recent purchases, choose the ticket and cancel it, with or without a refund. A Passport payment goes back to the customer’s Passport. Any other payment is recorded as refunded, and you hand the money back yourself.</li>
                <li><b>Cancel an event:</b> use Cancel event to stop sales and refund unused tickets. Cash, card and EFT refunds are recorded, and you pay them yourself.</li>
                <li><b>Close the event:</b> when the night is over, end the event. Sales and the gate close.</li>
                <li><b>Look at the numbers:</b> the analytics screen shows what sold, what came in and how each tier did.</li>
              </ul>
              <p>Stuck on something? Email <a href="mailto:hello@ndithini.com" style={link}>hello@ndithini.com</a>, or see <Link href="/events/how-it-works" style={link}>how it works</Link> for the rules behind each screen.</p>
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
