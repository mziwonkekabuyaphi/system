// app/store/page.tsx: WhatsApp Online Store overview (the front page of the Store site).
// A server component. The prices come from the same tables the invoices use (lib/services/store-pricing.ts), so they
// can't drift from what is billed. Every feature below was checked against app/admin/orders, lib/services/orders/*
// and the shop website template (components/site/OrdersTemplate.tsx, ShopCart.tsx).
// The module is "Order Management" inside the admin and the "WhatsApp Orders shop" on the website; publicly it is the
// WhatsApp Online Store. Not live yet and therefore not claimed as live: barcode and shelf-label printing.

import Link from "next/link"
import type { ComponentType } from "react"
import {
  ArrowRight, ArrowUpRight, Bike, Boxes, Check, Cookie, KeyRound, LayoutList, MapPin,
  Package, Percent, ReceiptText, ShieldCheck, ShoppingBag, Store, Utensils, Wallet, Wine,
} from "lucide-react"

import { getStorePublicPricing, randsFromCents } from "@/lib/services/store-pricing"
import { Faq, type FaqItem } from "./Faq"
import { LiveOrderDemo } from "./LiveOrderDemo"
import { GET_STORE_MAILTO, SIGN_IN_URL } from "./StoreNav"
import { PlanCards } from "./PlanCards"
import styles from "./store.module.css"

export const revalidate = 3600

type Icon = ComponentType<{ size?: number }>

const WHO: ReadonlyArray<readonly [Icon, string, string]> = [
  [Utensils, "Takeaways and restaurants", "Collection, delivery and dine-in orders to a table, with a “ready in about” time on every confirmation."],
  [Wine, "Bottle stores", "Mark categories as age restricted, and your website’s cart asks for age before it sends an order."],
  [Cookie, "Bakeries and pre-orders", "Let customers pick a collection time. The order appears on your board when that time arrives."],
  [Store, "Shops with delivery", "Delivery areas with their own fees, free delivery over a set amount, and drivers who take jobs on WhatsApp."],
] as const

const STEPS = [
  ["01", "They tap through your menu", "A tap list for the menu, then the category, then the quantity. Nothing is typed except quantities of three or more, a delivery address and a table number."],
  ["02", "They choose how and pay", "Collection, delivery or dine-in. Then one list to pay and pick the time: wallet, card or cash, now or later."],
  ["03", "Your team runs the board", "The order lands on a live board. Accept it (or let orders in automatically), start preparing, mark it ready. The customer is told on WhatsApp at each step."],
  ["04", "It reaches the customer", "Collected, served at the table, or delivered by a driver who took the job on WhatsApp. Then it’s done."],
] as const

const FEATURES: ReadonlyArray<readonly [Icon, string, string]> = [
  [LayoutList, "Your menu, your categories", "Products with photos, prices and descriptions, grouped in categories with emoji and the nicknames customers type. Hide, draft or archive a product without deleting it."],
  [Boxes, "Stock that stays honest", "Track stock per product. Sold-out items can’t be ordered, and a manual “available” switch always wins over the count."],
  [Package, "Stock take", "Count what’s on the shelf, save as you go, then apply it. Stock is corrected in one go, and the history is kept. An add-on."],
  [MapPin, "Vendors and collection points", "Set up where orders are picked up, like the main bar or the kitchen. Products belong to a vendor, and an order is split by vendor."],
  [Wallet, "Wallet, card or cash", "Customers can pay from their wallet balance, by card into your own account, or with cash. Or require payment up front and turn cash off."],
  [ShieldCheck, "Order limits that hold", "Set a minimum and a maximum order value, and a minimum age. Delivery fees and limits are worked out on the server, not trusted from the chat."],
  [Bike, "Delivery drivers on WhatsApp", "Drivers need no app and no login. They reply “on duty”, take jobs, and you see trips, fees and the cash they hold, with a settle-up."],
  [ReceiptText, "WhatsApp updates you control", "Customers hear when you accept, prepare, mark ready, send out or complete an order. Switch off any update you don’t want sent."],
  [KeyRound, "Three access levels", "View orders, run the board, or manage products, vendors and settings. The till person doesn’t need access to your prices."],
] as const

const FAQS: readonly FaqItem[] = [
  ["Do customers need an app?", "No. They order on WhatsApp, and on your website’s cart if you have one, which sends the order to WhatsApp. Nothing to install."],
  ["How do customers pay?", "From their wallet balance or by card (the money goes into your own account, not ours), and with cash at the counter or the door if you switch that on. You can require payment up front, which turns cash off."],
  ["Can I deliver?", "Yes. Set up delivery areas, each with a fee and an optional “free over” amount. Add drivers by their WhatsApp number, and choose whether ready jobs are offered to every driver on duty or you assign them yourself."],
  ["Can I sell age-restricted products?", "You can mark categories as age restricted and set a minimum age. Your website’s cart then asks the visitor to confirm their age before it sends the order. Checking age at collection or on delivery is still up to your team."],
  ["Can customers order for later?", "Yes. Scheduling is on by default, with the earliest slot 15 minutes ahead (you can change that or switch it off). Customers pick a collection time, and the order appears on your board when that time arrives."],
  ["What if something is out of stock?", "Items with tracked stock can’t be ordered once they’re gone, and every order is re-checked against your live stock and prices when it is placed."],
  ["What counts as an order on my bill?", "An order counts once it is paid, collected or completed. Cancelled, failed and refunded orders are not charged. The prices on this page are read from our billing tables, so they are always current."],
  ["Who can do what?", "Each staff member gets one of three access levels: view orders, run the board and cancel orders, or manage products, vendors and settings."],
]

export default async function StoreOverview() {
  const pricing = await getStorePublicPricing()
  const standard = pricing.plans[0]
  const f = (c: number) => randsFromCents(c, pricing.currency)

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> ONLINE ORDERING FOR TAKEAWAYS, BOTTLE STORES AND SHOPS</div>
              <h1>Your shop, <em>open on WhatsApp.</em></h1>
              <p className={styles.lead}>
                WhatsApp Online Store lets customers browse your menu, order, pay and choose collection, delivery or dine-in without leaving
                WhatsApp. Your team runs every order from one live board.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href={GET_STORE_MAILTO}>Get the Online Store for your shop <ArrowUpRight size={17} /></a>
                <Link className={styles.btnGhost} href="/store/how-it-works">See how it works <ArrowRight size={16} /></Link>
              </div>
              <div className={styles.proof}>
                <div><b>{standard ? `From ${f(standard.monthlyFeeCents)} a month` : "Simple pricing"}</b>{standard ? `${standard.includedOrders.toLocaleString("en-ZA")} orders included` : "Billed monthly"}</div>
                <div><b>No app for customers</b>Just WhatsApp</div>
                <div><b>One live board</b>For the whole team</div>
              </div>
            </div>
            <LiveOrderDemo />
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why shops use it">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}><ShieldCheck /><span><strong>Prices come from your data</strong><small>What the customer sees in chat is a preview. Every item, price, fee and stock level is re-checked when the order is placed.</small></span></div>
            <div className={styles.trustItem}><ReceiptText /><span><strong>One step places an order</strong><small>An order is placed in a single database transaction. If anything fails, nothing is charged.</small></span></div>
            <div className={styles.trustItem}><Wallet /><span><strong>Card money is yours</strong><small>Card payments go into your own account. We only start the checkout.</small></span></div>
            <div className={styles.trustItem}><Percent /><span><strong>Your limits really hold</strong><small>Minimum and maximum order values and delivery areas are enforced on the server, not just shown in the chat.</small></span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="who">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Who it’s for</span>
            <h2>Built for shops that <em>take orders all day.</em></h2>
            <p>If customers already message you to order, this gives them a menu and gives you a board.</p>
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
              <span className={styles.kicker}>An order, start to finish</span>
              <h2>From “I’d like a…” <em>to it in their hands.</em></h2>
            </div>
            <p>Customers tap instead of type, so orders arrive complete. Your team sees them as they come, and nobody has to retype a chat into a till.</p>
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

      <section className={styles.section} id="ordering">
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div>
              <span className={styles.kicker}>For your customers</span>
              <h2>Ordering that <em>feels like WhatsApp.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Tap, don’t type.</b> Menu, category, quantity and cart are all tap lists, so there are fewer mistakes and fewer “what did you mean?” messages.</span></li>
                <li><Check /><span><b>Or just say it.</b> A customer can type something like “buy 1 castle lager and use my passport to pay”, and the order is built from it. Anything unclear is asked back.</span></li>
                <li><Check /><span><b>Same again.</b> Customers can repeat their last order, track an order, cancel one, see their history, and reuse their last delivery address.</span></li>
                <li><Check /><span><b>Nicknames work.</b> Add search shortcuts so that “henny” finds the right product.</span></li>
                <li><Check /><span><b>From your website too.</b> If your site is built with Ndithini, its cart sends the order to WhatsApp, where it is checked and paid. Nothing is ordered or paid on the web page itself.</span></li>
              </ul>
            </div>
            <div className={styles.chat} role="img" aria-label="Example of ordering in WhatsApp">
              <div className={styles.bubble}>Hi! What would you like today?<br />🍔 Mains · 🍟 Sides · 🥤 Drinks</div>
              <div className={`${styles.bubble} ${styles.me}`}>Mains</div>
              <div className={styles.bubble}>Burger and chips · R92<br />Chicken wrap · R64</div>
              <div className={`${styles.bubble} ${styles.me}`}>Chicken wrap</div>
              <div className={styles.bubble}>How many? 1 · 2 · 3 or more</div>
              <div className={`${styles.bubble} ${styles.me}`}>2</div>
              <div className={styles.bubble}>How would you like it?<br />Collection · Delivery · Dine-in</div>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="board">
        <div className={styles.wrap}>
          <div className={`${styles.split} ${styles.splitRev}`}>
            <div>
              <span className={styles.kicker}>For your team</span>
              <h2>One board for <em>every order.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Accept or decline.</b> Let orders straight in, or have each one wait for your team. The customer is told when you decide.</span></li>
                <li><Check /><span><b>One tap forward.</b> Start preparing, mark ready, then collected, served or out for delivery. The button always shows the next step for that kind of order.</span></li>
                <li><Check /><span><b>Safe on two screens.</b> If two people tap the same order, only one move counts, so an order is never advanced twice.</span></li>
                <li><Check /><span><b>Pre-orders arrive on time.</b> Scheduled orders sit quietly until their time, then jump onto the board.</span></li>
                <li><Check /><span><b>Delivery handled.</b> Orders for delivery show the area and address, and the driver who has the job.</span></li>
              </ul>
            </div>
            <div className={styles.results} role="img" aria-label="The order statuses on the board">
              {[
                ["WAITING FOR YOU", "Not auto-accepted: accept or decline", "var(--amber)"],
                ["SCHEDULED", "Paid, waiting for its collection time", "var(--hold)"],
                ["PREPARING", "Your team is on it", "var(--accent)"],
                ["READY", "Waiting to be collected or picked up", "var(--ok)"],
                ["OUT FOR DELIVERY", "With the driver", "var(--hold)"],
                ["COLLECTED OR DELIVERED", "Done", "var(--faint)"],
              ].map(([title, note, tone]) => (
                <div key={title} className={styles.resRow} style={{ ["--tone" as string]: tone }}><b>{title}</b><span>{note}</span></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="delivery">
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.results} role="img" aria-label="Example delivery areas with fees">
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--accent)" }}><b>CITY BOWL</b><span>R25 · free over R300</span></div>
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--amber)" }}><b>SEA POINT</b><span>R35 · free over R400</span></div>
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--hold)" }}><b>NORTHERN SUBURBS</b><span>R60 · never free</span></div>
              <div className={styles.resRow} style={{ ["--tone" as string]: "var(--ok)" }}><b>DRIVER JOB</b><span>First to tap “Take job” gets it</span></div>
            </div>
            <div>
              <span className={styles.kicker}>Delivery</span>
              <h2>Drivers, <em>without an app.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Areas, fees and free-over.</b> Each area has its own fee and an optional amount over which delivery is free. Pause an area when you can’t cover it.</span></li>
                <li><Check /><span><b>Drivers on WhatsApp.</b> A driver is a name and a WhatsApp number. They reply “on duty” to start getting jobs. No login, no app.</span></li>
                <li><Check /><span><b>You choose who gets the job.</b> Offer every ready delivery to all drivers on duty (first to tap wins), or assign a driver yourself on the board.</span></li>
                <li><Check /><span><b>Pay and cash, settled.</b> Set a driver’s pay as a flat amount, a percentage of the fee or the whole fee. See trips, fees and the cash each driver holds, then settle up.</span></li>
              </ul>
              <p className={styles.fine}>The area names and amounts above are examples.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="features">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Everything the shop runs on</span>
            <h2>The details that make a <em>busy day</em> calm.</h2>
            <p>Built around how shops and takeaways really work: a menu, a till, a kitchen, a shelf and a driver.</p>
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

      <section className={styles.section} id="soon">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>On the way</span>
            <h2>Not live yet, <em>and we’ll say so.</em></h2>
            <p>This is planned, not working today, so please don’t count on it.</p>
          </div>
          <div className={styles.cols3}>
            <article className={styles.chan}><span className={styles.featIcon}><ShoppingBag size={20} /></span><h3>Barcode and shelf labels<span className={styles.soonTag}>Coming soon</span></h3><p>Print barcodes and shelf labels for your products straight from the product list. For now, products are added and edited by hand, and stock is counted with the stock take.</p></article>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Simple pricing</span>
            <h2>One flat fee, <em>orders included.</em></h2>
            <p>A monthly fee with orders included, then a small price for each extra order. Billed in rands.</p>
          </div>
          <PlanCards pricing={pricing} />
          <div className={styles.btnRow} style={{ justifyContent: "center" }}>
            <Link className={styles.btnPrimary} href="/store/pricing">Estimate your monthly bill <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <section className={styles.section} id="faq">
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2>Good to know <em>before you start.</em></h2>
              <p>Want the full walkthrough? The <Link href="/store/guide" style={{ color: "var(--accent)", fontWeight: 700 }}>guide</Link> covers set-up and the day-to-day, step by step.</p>
            </div>
            <Faq items={FAQS} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Ready when you are</span>
        <h2>Open your shop on <em>WhatsApp.</em></h2>
        <p>Tell us about your shop and we’ll switch the Online Store on for your business and help you set up your menu, delivery areas and board.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_STORE_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <a className={styles.btnGhost} href={SIGN_IN_URL}>Already a customer? Sign in <ArrowRight size={16} /></a>
        </div>
      </section>
    </>
  )
}
