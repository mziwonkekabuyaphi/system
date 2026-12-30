// app/events/how-it-works/page.tsx: the life of a ticket, from the sale to the scan, and the rules behind it.
// Everything stated here is how the product behaves today (defaults from lib/services/event-settings.ts and the scanner).

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import type { Metadata } from "next"

import styles from "../events.module.css"

export const metadata: Metadata = {
  title: "How it works",
  description: "How ZozoEvents sells and checks tickets: WhatsApp sales, the box office, the gate scanner, refunds and VIP tables.",
}

const RESULTS = [
  ["ACCESS GRANTED", "The ticket is good. The entry is counted and the person goes in."],
  ["ALREADY CHECKED IN", "Every entry on the ticket has been used. Shows when it was last scanned."],
  ["TICKET CANCELLED", "The ticket was cancelled or refunded."],
  ["WRONG EVENT", "The ticket belongs to another event."],
  ["INVALID TICKET", "No ticket matches the code that was scanned or typed."],
  ["GATE CLOSED", "The event has ended, or check-in hasn’t opened yet."],
] as const

const RULES = [
  ["Tickets per purchase", "10 in one go", "Anywhere from 1 to 10"],
  ["Tickets per customer", "No limit", "A limit per customer for each event"],
  ["Stop selling", "Until the event ends", "A number of minutes before the start"],
  ["Gate opens", "3 hours before the start", "0 minutes to a full day before"],
  ["Entries per ticket", "1", "More than one, per tier"],
] as const

export default function HowItWorks() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>How it works</span>
          <h1>From the sale to the scan, <em>nothing guessed.</em></h1>
          <p className={styles.lead}>Customers buy on WhatsApp or at your counter. Every ticket carries a QR code, and the gate checks it against the database. Here is what each side sees, and the rules behind it.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 1</span>
              <h3 style={{ marginTop: 8 }}>You create the event</h3>
              <p>Name, date, place and a banner. Then ticket tiers, each with a price, a capacity and a number of entries. An event is a draft until you put it on sale.</p>
              <ul><li>Draft, on sale, ended or cancelled</li><li>Switch a tier off, or give it sales dates</li><li>One day or several, with full and day passes</li><li>Optional seat maps and attendee names</li><li>Ending an event closes sales and the gate</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 2</span>
              <h3 style={{ marginTop: 8 }}>Customers buy on WhatsApp</h3>
              <p>They tap Events, choose the event and tier, pick how many, and pay. Prices and what’s left always come from your live data, so the chat can’t quote a stale price.</p>
              <ul><li>Pay from Passport, or by card</li><li>Free tiers need no payment</li><li>Tickets are issued once payment is confirmed</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 3</span>
              <h3 style={{ marginTop: 8 }}>Or at the box office</h3>
              <p>Your team picks a tier and a quantity, then records how the customer paid: cash, card, EFT or Passport. Managers can issue complimentary tickets.</p>
              <ul><li>Print QR tickets or wristbands</li><li>Optionally mark them as already inside</li><li>Sales show up in the same totals</li></ul>
            </article>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>The gate</span>
            <h2>Six possible <em>answers.</em></h2>
            <p>Every scan comes back as one of these, and every one is written to the event’s scan log with the gate and the time.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Result</th><th>What it means</th></tr></thead>
              <tbody>{RESULTS.map(([a, b]) => <tr key={a}><td><b style={{ color: "var(--ink)" }}>{a}</b></td><td>{b}</td></tr>)}</tbody>
            </table>
          </div>
          <p className={styles.fine}>Staff scan with a phone camera, a handheld scanner, or by typing a ticket number, phone number or email. The scanner shows live sold, inside and refused numbers.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Your rules</span>
            <h2>Limits you can <em>set.</em></h2>
            <p>These are the starting values. Change them in Settings &gt; Event settings. The database enforces every one of them, so they hold even if a customer tries to get around the chat.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Rule</th><th>Starts as</th><th>You can change</th></tr></thead>
              <tbody>{RULES.map(([a, b, c]) => <tr key={a}><td><b style={{ color: "var(--ink)" }}>{a}</b></td><td>{b}</td><td>{c}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.cols2}>
            <article className={styles.panel}>
              <span className={styles.kicker}>Refunds</span>
              <h3>Cancel and refund</h3>
              <p>Cancel a ticket, or cancel and refund it, from the order. If the customer paid from their Passport, the money goes straight back to it. If they paid any other way, it is recorded as refunded and you hand the money back yourself. The scanner refuses a cancelled ticket at once. Cancelling a whole event stops sales, deals with unused tickets and unseated tables, and can send holders a WhatsApp notice.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Tables and tabs</span>
              <h3>Sell VIP tables</h3>
              <p>A table package has its own price, a bar-tab credit and a number of tables, and belongs to an event. Customers book in WhatsApp and get a table pass with a QR code. You can let them pick a table, or give them the next free one. Deposits and one guest pass per seat are optional.</p>
            </article>
          </div>
          <div className={styles.cols2} style={{ marginTop: 16 }}>
            <article className={styles.panel}>
              <span className={styles.kicker}>Your numbers</span>
              <h3>See how it went</h3>
              <p>The analytics screen shows tickets sold, revenue over time, sales by tier, attendance against capacity, your top events and alerts. People without permission to view sales still see tickets and capacity.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Your website</span>
              <h3>Events on your site</h3>
              <p>If your website is built with Ndithini, an event you add in admin appears on it by itself, with its tiers and tables. Each Buy button opens WhatsApp with the event named. Tickets are not bought on the website itself.</p>
            </article>
          </div>
          <div className={styles.btnRow} style={{ justifyContent: "center", marginTop: 36 }}>
            <Link className={styles.btnPrimary} href="/events/guide">Read the set-up guide <ArrowRight size={16} /></Link>
            <Link className={styles.btnGhost} href="/events/pricing">See pricing <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </>
  )
}
