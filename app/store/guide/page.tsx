// app/store/guide/page.tsx: set-up and day-to-day use, step by step. Steps follow the screens in app/admin/orders
// (the Orders board, Products, Categories & vendors, Drivers, Order settings), so they match what staff will see.

import Link from "next/link"
import { Info } from "lucide-react"
import type { Metadata } from "next"

import styles from "../store.module.css"

export const metadata: Metadata = {
  title: "Guide",
  description: "Set up the WhatsApp Online Store step by step: order settings, categories, products, delivery, drivers, the live board and stock take.",
}

const TOC = [
  ["start", "Before you start"],
  ["setup", "Set up in 6 steps"],
  ["board", "Running the board"],
  ["delivery", "Delivery and drivers"],
  ["stock", "Products and stock"],
  ["website", "Your website shop"],
] as const

const link = { color: "var(--accent)", fontWeight: 700 } as const

export default function StoreGuide() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Guide</span>
          <h1>From switched on <em>to first order.</em></h1>
          <p className={styles.lead}>Everything you need to set up the WhatsApp Online Store and run a day with it. Inside your admin it’s called Order Management, and you’ll find it under Orders.</p>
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
              <p>Ndithini switches the Online Store on for your business. <a href="mailto:hello@ndithini.com?subject=Switch%20on%20WhatsApp%20Online%20Store" style={link}>Ask us</a> and we’ll do it. Customers order on WhatsApp, so your WhatsApp number needs to be connected to your account.</p>
              <div className={styles.callout}><Info size={18} /><span>Ordering stays off until you have saved your order settings once. If you skip that step, customers are told ordering isn’t available yet, so do step 1 first.</span></div>
            </section>

            <section id="setup">
              <h2>Set up in 6 steps</h2>
              <ol>
                <li><b>Save your order settings.</b> Open Orders &gt; Order settings. Choose how customers get their order (collection, delivery, dine-in), whether to accept orders automatically, how they can pay, and any minimum or maximum order value. Save, even if you change nothing.</li>
                <li><b>Add categories and vendors.</b> Open Categories &amp; vendors. Categories are what customers tap first, like Mains or Drinks. A vendor is a collection point, like the Main bar or the Kitchen. Mark a category as age restricted if it needs a minimum age.</li>
                <li><b>Add your products.</b> Open Products and add each item with a name, price, category and photo. Turn on stock tracking where you want it, and keep a product as a draft until it’s ready.</li>
                <li><b>Add delivery areas (optional).</b> In Order settings, turn on delivery and add each area with its fee, and an optional “free over” amount.</li>
                <li><b>Choose your wallet’s name.</b> The wallet customers pay from is called whatever you set, such as Passport or Tab.</li>
                <li><b>Place a test order.</b> From your own phone, message your WhatsApp number, tap through to an order and watch it arrive on the board.</li>
              </ol>
              <p>Search shortcuts are worth adding as you go: the nicknames customers actually type, and what they should find.</p>
            </section>

            <section id="board">
              <h2>Running the board</h2>
              <ol>
                <li><b>Accept or decline.</b> If you’ve turned auto-accept off, new orders wait at the top. The customer is told once you decide.</li>
                <li><b>Move it along.</b> The button on each order shows the next step: Start preparing, then Mark ready, then Mark collected or Mark served, or Out for delivery and Mark delivered.</li>
                <li><b>Watch scheduled orders.</b> Pre-orders sit as Scheduled until their time, then move onto the board. You can also release one early.</li>
                <li><b>Cancel when you must.</b> The customer is told, and the order isn’t charged on your bill.</li>
              </ol>
              <p>The board refreshes by itself every few seconds while the tab is open. A card order shows as pending until the payment is confirmed, and it moves on by itself when it is.</p>
            </section>

            <section id="delivery">
              <h2>Delivery and drivers</h2>
              <ol>
                <li><b>Add your drivers.</b> Under Categories &amp; vendors, add each driver’s name and the WhatsApp number they message from. There is no login.</li>
                <li><b>Choose how jobs are given out.</b> In Order settings, either offer each ready delivery to every driver on duty (the first to tap Take job gets it), or assign a driver yourself on the board.</li>
                <li><b>Set driver pay.</b> A flat amount, a percentage of the delivery fee or the whole fee. A driver can have their own rule.</li>
                <li><b>Tell drivers to reply “on duty”</b> to your WhatsApp number at the start of a shift. That is how they start receiving offers.</li>
                <li><b>Settle up.</b> The earnings screen shows each driver’s trips, fees and the cash they hold. Settling up records a payout.</li>
              </ol>
            </section>

            <section id="stock">
              <h2>Products and stock</h2>
              <ul>
                <li><b>Edit in the list.</b> Name, price, stock and availability can all be changed straight in the product list.</li>
                <li><b>Availability always wins.</b> A product you switch off can’t be ordered, whatever the stock count says.</li>
                <li><b>Hide, draft or archive</b> a product instead of deleting it, and duplicate one to make a similar item quickly.</li>
                <li><b>Stock take (add-on).</b> Start a count, type in what is really on the shelf, save as often as you like, and then finish and apply. Products you didn’t count are left alone, and finished counts stay in the history.</li>
              </ul>
            </section>

            <section id="website">
              <h2>Your website shop</h2>
              <p>If your website is built with Ndithini, your menu, delivery areas and payment options appear on it automatically, using the same data. A visitor fills a cart and taps <b>Send order on WhatsApp</b>. The order is then checked and paid in WhatsApp, exactly like any other. If a visitor’s cart has age-restricted items, the cart asks them to confirm their age first.</p>
              <p>Stuck on something? Email <a href="mailto:hello@ndithini.com" style={link}>hello@ndithini.com</a>, or see <Link href="/store/how-it-works" style={link}>how it works</Link> for the rules behind each screen.</p>
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
