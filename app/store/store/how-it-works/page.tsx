// app/store/how-it-works/page.tsx: the life of an order, from the first tap to the handover, and the rules behind it.
// Everything stated here is how the product behaves today (statuses and steps from app/admin/orders/types.ts, settings
// from OrderSettingsPanel.tsx and the ordering flow in lib/services/orders).

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import type { Metadata } from "next"

import styles from "../store.module.css"

export const metadata: Metadata = {
  title: "How it works",
  description: "How the WhatsApp Online Store takes and runs orders: tapping through the menu, paying, the live board, delivery drivers and stock.",
}

const STATUSES = [
  ["Waiting for you", "var(--amber)", "Placed (and paid, if you require payment), and waiting for your team to accept or decline. Only when auto-accept is off."],
  ["Scheduled", "var(--hold)", "Paid or accepted, and waiting for the collection time the customer picked. It moves onto the board when that time arrives."],
  ["Preparing", "var(--accent)", "Your team has started. The customer is told, if you have that update switched on."],
  ["Ready", "var(--ok)", "Ready to collect or serve, or waiting for a driver. The customer is told."],
  ["Out for delivery", "var(--hold)", "Delivery orders only: with the driver."],
  ["Collected, served or delivered", "var(--faint)", "Done. Collection and dine-in end as collected or served, and delivery ends as delivered."],
  ["Cancelled", "var(--late)", "Cancelled by your team or by the customer. Cancelled orders are not charged on your bill."],
] as const

const RULES = [
  ["How customers get it", "Collection on. Delivery and dine-in off", "Any mix. If more than one is on, customers choose at checkout"],
  ["Accepting orders", "Orders go straight to the board", "Turn auto-accept off so each order waits for your team"],
  ["Payment", "Wallet and card, with cash switched on by you", "Require payment first, which turns cash off"],
  ["Order value", "No minimum or maximum", "A minimum and a maximum order value"],
  ["Scheduling", "On, earliest slot 15 minutes ahead", "Switch it off, or change how far ahead the earliest slot is"],
  ["Age", "Off", "A minimum age, applied to categories you mark age restricted"],
  ["Order numbers", "Start with O, like O-000001", "Your own 1 to 4 character prefix"],
  ["Ready in about", "15 minutes for collection, 45 for delivery", "Both times, shown in the confirmation"],
] as const

export default function HowItWorks() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>How it works</span>
          <h1>From the first tap <em>to the handover.</em></h1>
          <p className={styles.lead}>Customers order in WhatsApp. Your team runs the order on a live board. Here is what each side sees, and the rules behind it.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 1</span>
              <h3 style={{ marginTop: 8 }}>The customer orders</h3>
              <p>They message your WhatsApp number and tap through your menu, category and quantity. They can also type an order in their own words, or use the cart on your website.</p>
              <ul><li>Quantity buttons, with “3 or more” typed</li><li>Your search shortcuts and nicknames work</li><li>Repeat, track, cancel and history</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 2</span>
              <h3 style={{ marginTop: 8 }}>They choose and pay</h3>
              <p>Collection, delivery or dine-in, whichever you offer. For delivery they pick an area and give an address. For dine-in, a table number. Then one list for payment and time.</p>
              <ul><li>Wallet, card or cash</li><li>Now, or collect or deliver later</li><li>Fee and minimum order shown up front</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 3</span>
              <h3 style={{ marginTop: 8 }}>You run it</h3>
              <p>The order appears on your board. Move it forward with one tap, and the customer is told on WhatsApp. Delivery orders go to a driver, who takes the job on WhatsApp too.</p>
              <ul><li>Every move is one button</li><li>Updates you can switch off</li><li>Cash and payment status on the card</li></ul>
            </article>
          </div>
          <p className={styles.fine} style={{ textAlign: "center", marginTop: 22 }}>What the customer sees in the chat is only a preview. When the order is placed, the method, area, address, limits and fees are checked again against your live data.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>The board</span>
            <h2>Every status, <em>in plain words.</em></h2>
            <p>The board refreshes by itself, and a move only counts if the order is still where your screen shows it.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Status</th><th>What it means</th></tr></thead>
              <tbody>
                {STATUSES.map(([name, tone, text]) => (
                  <tr key={name}><td><b style={{ color: "var(--ink)", whiteSpace: "nowrap" }}><i className={styles.dot2} style={{ ["--tone" as string]: tone }} />{name}</b></td><td>{text}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.fine}>A card order is held until the payment is confirmed, and it moves on by itself when the payment arrives. It is never moved by hand.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Your rules</span>
            <h2>Settings you <em>control.</em></h2>
            <p>Find these in Orders &gt; Order settings. They’re enforced when the order is placed, so they hold however the customer orders.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Setting</th><th>Starts as</th><th>You can change</th></tr></thead>
              <tbody>{RULES.map(([a, b, c]) => <tr key={a}><td><b style={{ color: "var(--ink)" }}>{a}</b></td><td>{b}</td><td>{c}</td></tr>)}</tbody>
            </table>
          </div>
          <p className={styles.fine}>Ordering won’t switch on until you have saved your order settings once.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.cols2}>
            <article className={styles.panel}>
              <span className={styles.kicker}>Delivery</span>
              <h3>Areas, fees and drivers</h3>
              <p>Each delivery area has its own fee and an optional “free over” amount. The fee is charged once per checkout. Ready deliveries are either offered to every driver on duty, where the first to tap gets the job, or you pick a driver on the board. Drivers see the area, the fee, the total and the cash due, and the full address only once they hold the job.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Driver pay</span>
              <h3>Trips, fees and cash</h3>
              <p>Pay drivers a flat amount, a percentage of the delivery fee or the whole fee, with a different rule for any one driver if you like. The earnings screen shows trips, fees and the cash each driver took at the door, and settling up keeps a record of the payout.</p>
            </article>
          </div>
          <div className={styles.cols2} style={{ marginTop: 16 }}>
            <article className={styles.panel}>
              <span className={styles.kicker}>Products and stock</span>
              <h3>A catalogue you control</h3>
              <p>Add products with photos and prices, group them in categories, and assign each to a vendor or collection point. Track stock per product, and switch a product off by hand whenever you need to. The optional Stock take add-on lets you count the shelf and correct all your stock at once.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Your website</span>
              <h3>A shop on your site</h3>
              <p>If your website is built with Ndithini, your menu, delivery areas and payment options appear on it by themselves. Visitors fill a cart, and “Send order on WhatsApp” opens WhatsApp, where the order is checked and paid. Nothing is ordered or paid on the web page.</p>
            </article>
          </div>
          <div className={styles.btnRow} style={{ justifyContent: "center", marginTop: 36 }}>
            <Link className={styles.btnPrimary} href="/store/guide">Read the set-up guide <ArrowRight size={16} /></Link>
            <Link className={styles.btnGhost} href="/store/pricing">See pricing <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </>
  )
}
