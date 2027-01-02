// app/shisha/page.tsx — Shisha overview (the front page of the Shisha site).
// A server component. The only live number on it is the per-session / per-refill fee, read from the
// same table the invoices use (lib/services/shisha-pricing.ts), so it can't drift from what is billed.

import Link from "next/link"
import {
  ArrowRight, ArrowUpRight, Bell, Check, ClipboardCheck, Clock3, Coins, CreditCard, Flame, History, Package, Percent, MessageCircle, Printer, ShieldCheck, Smartphone, Store, Tv, Wallet, Zap,
} from "lucide-react"

import { formatRate, getShishaPublicPlans, getShishaPublicRates } from "@/lib/services/shisha-pricing"
import { Faq, type FaqItem } from "./Faq"
import { LiveBoardDemo } from "./LiveBoardDemo"
import { Soon } from "./Soon"
import { SIGN_IN_URL } from "./ShishaNav"
import styles from "./shisha.module.css"

export const revalidate = 3600

const STEPS = [
  ["01", "A customer orders", "Walk-ins check the TV for free hookahs and flavours, then order at the counter or from staff at their table. Others can ask on WhatsApp."],
  ["02", "It lands at the counter", "Counter orders start straight away. Table and WhatsApp orders arrive as requests for one-tap approval, with optional online payment."],
  ["03", "The clock runs", "A timer starts from a server-stored time, so it’s right on every screen. The floor board and your TV show who needs what."],
  ["04", "Refill, then close", "A warning appears before time runs out. Refill on one tap, or close the session and record Card, Cash or EFT. WhatsApp customers get their total in chat."],
] as const

const FEATURES: ReadonlyArray<readonly [React.ComponentType<{ size?: number }>, string, string]> = [
  [Clock3, "Live timers on every hookah", "In session, refill due, overdue, on hold or available — the whole floor in one glance, ticking in real time."],
  [Wallet, "A counter POS that moves fast", "Pick a flavour, scan the sticker on the hookah, take Card, Cash or EFT and start. Runs on the counter PC or a staff phone, with 80mm receipts from the browser."],
  [Smartphone, "Mobile POS for the floor", "Staff take the order at the table on a phone or tablet. It reaches the counter POS as a request, ready to approve."],
  [Bell, "Refill alerts before it’s too late", "You choose the session length and how many minutes’ warning staff get. Refills can carry their own price, or be free. Customers can get a WhatsApp reminder too."],
  [Tv, "A TV for the wall", "Hookah board, countdown ring, menu board and live orders, with a full-screen “time’s up” alert."],
  [CreditCard, "Online payment, handled", "Connect Yoco and customers pay by link before the session starts. Reject a paid request and they’re told they’ll be refunded in full."],
  [MessageCircle, "WhatsApp, if you want it", "Customers can request a session or a refill, end their session, report a problem and track their time left, all in chat. Entirely optional."],
  [Printer, "Request slips", "Print a slip on the receipt printer the moment a request arrives, so nothing waits on a screen no one is looking at."],
  [Store, "Your own venue page", "A branded page with your menu, seating areas, opening hours and an “Order on WhatsApp” button, on a free address or your own domain."],
] as const

const BACK_OFFICE: typeof FEATURES = [
  [Package, "Flavour stock and profit", "Track tobacco in grams. Each session takes its share, a flavour shows Sold out at zero, and you see profit per flavour after tobacco."],
  [Flame, "Coal count", "Every session and refill uses coals from your stock, with daily usage, cost and a low-stock warning."],
  [Percent, "Happy hour", "Take a percentage off the session price on the days and times you choose, for all flavours or just some."],
  [ClipboardCheck, "End-of-day close-out", "Money by payment method, tips, top flavours and busiest hours, then count the cash against what’s expected and print."],
  [Coins, "Tips for your team", "Add an optional tip when a session closes. It’s credited to the staff member and kept separate from the session price."],
  [History, "Full session history", "Filter past sessions by date, flavour, station, payment or customer, and download them as a CSV."],
]

const FAQS: readonly FaqItem[] = [
  ["Can it remind a customer when their coal is almost done?", "Yes, if you switch it on. They get one WhatsApp message per coal round with a Coal refill button. Their number has to be on the session, and WhatsApp only delivers it if they messaged your venue in the last 24 hours."],
  ["Can I track flavour stock and coal?", "Yes. Flavour stock is tracked in grams, for the flavours you choose, and coal is counted in pieces. Both warn you when you’re running low."],
  ["Do my customers need an app or a phone?", "No. Walk-ins order at the counter or from a staff member at their table, and the TV shows what’s free. Nothing to install, no account to create."],
  ["Do I have to use WhatsApp?", "No. The counter and floor POS work without it. If you connect your number, customers can also request a session or refill, end their session, report a problem and track their time in chat. Many venues use both."],
  ["How does the floor POS work?", "Staff take the order at the table on a phone or tablet and it arrives at the counter POS as a request, so one person approves everything. It’s an optional add-on: ask us to switch it on for your venue."],
  ["Is Shisha part of the ZozoQueue plans?", "No. Shisha is its own product with its own pay-per-use billing, so you never pay for a plan you don’t use. Ndithini switches it on for your business; ask us and we’ll do it."],
  ["Can I have more than one area?", "Yes. You set up stations — a Terrace, an Indoor area, a VIP corner — and link each hookah to its usual station. You can require a station on every session or switch that off."],
  ["How does payment work?", "At the counter staff record Card, Cash or EFT. If you connect Yoco, approving a request can send the customer a payment link instead; the session starts once they’ve paid."],
  ["What do I need at the venue?", "A PC or tablet for the counter. For receipts and slips, a receipt printer on that PC. For the TV, any screen with a browser. A phone or tablet per floor staff member once you add the floor POS."],
  ["Who can see what?", "Every staff member gets one of three access levels: view the floor, run sessions and requests, or manage the menu, hookahs, stations and settings."],
]

export default async function ShishaOverview() {
  const [rates, plans] = await Promise.all([getShishaPublicRates(), getShishaPublicPlans()])
  const hasPlans = plans.some((p) => !p.isPayAsYouGo)
  const session = formatRate(rates.sessionFee, rates.currency)
  const refill = formatRate(rates.refillFee, rates.currency)

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> Session software for shisha venues</div>
              <h1>Session management for shisha service</h1>
              <p className={styles.lead}>
                Customers order at the counter, from staff at their table, or on WhatsApp, and every order lands on one live board.
                Timers that never drift, and a warning before the coal runs out. No clipboards, no guessing, no forgotten tables.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href="mailto:hello@ndithini.com?subject=Demo%20request">Book a demo <ArrowUpRight size={17} /></a>
                <Link className={styles.btnGhost} href="/shisha/how-it-works">See how it works <ArrowRight size={16} /></Link>
              </div>
              <div className={styles.proof}>
                <div><b>{session} / session</b>Pay as you go</div>
                <div><b>{refill} / refill</b>{hasPlans ? "Monthly plans too" : "No monthly plan fee"}</div>
                <div><b>Counter, floor &amp; WhatsApp</b>Order any way</div>
              </div>
            </div>
            <LiveBoardDemo />
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why venues use it">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}><Clock3 /><span><strong>Timers that stay true</strong><small>Counted from a stored start time, so a refresh or a second screen never changes them.</small></span></div>
            <div className={styles.trustItem}><Wallet /><span><strong>Works without a phone</strong><small>Counter and floor POS need no app or account for customers. WhatsApp is a bonus.</small></span></div>
            <div className={styles.trustItem}><ShieldCheck /><span><strong>Each venue kept separate</strong><small>Your hookahs, menu and customers are only ever yours.</small></span></div>
            <div className={styles.trustItem}><Zap /><span><strong>Pay as you serve</strong><small>Pay per session and refill, plus a small staff fee for Shisha-only venues{hasPlans ? ", or pick a monthly plan" : ""}.</small></span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="ways">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Three ways to order</span>
            <h2>However they order, <em>it lands in one place.</em></h2>
            <p>Counter, table or chat. Your team never has to ask “where did that order come from?”</p>
          </div>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <span className={styles.featIcon}><Wallet size={20} /></span>
              <h3>Counter POS</h3>
              <p>Customers walk up, choose a flavour and pay. Staff start the session in seconds.</p>
              <ul><li>Card, Cash or EFT</li><li>Scan the hookah’s sticker, or auto-assign a free one</li><li>80mm receipt from the browser</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.featIcon}><Smartphone size={20} /></span>
              <h3>Floor POS<Soon /></h3>
              <p>Staff walk the floor with a phone or tablet and take the order at the table.</p>
              <ul><li>Order sent to the counter POS as a request</li><li>Counter approves; the session starts</li><li>No walking back and forth</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.featIcon}><MessageCircle size={20} /></span>
              <h3>WhatsApp <small style={{ fontSize: 12, color: "var(--muted)", fontFamily: "inherit", fontWeight: 600 }}>optional</small></h3>
              <p>Customers who’d rather chat can handle their own session from their phone.</p>
              <ul><li>Request a session or a refill</li><li>End a session or report an issue</li><li>Track time left, live</li></ul>
            </article>
          </div>
          <div className={styles.walkin}>
            <Tv size={26} />
            <p><b>Walk-ins don’t need a phone, or an app.</b> The venue TV shows which hookahs are free and what’s on your flavour menu, so customers know what to ask for before they reach the counter or wave down a staff member.</p>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="how">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>A session, start to finish</span>
              <h2>From “can I get a shisha?” <em>to a closed tab.</em></h2>
            </div>
            <p>Customers order at the counter, from staff at the table, or on WhatsApp. Your team sees every request and every running session on one screen, and nothing falls between the cracks.</p>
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

      <section className={styles.section} id="features">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Everything a venue runs on</span>
            <h2>The details that make a <em>busy Saturday</em> calm.</h2>
            <p>Built around how venues actually work: hookahs, stations, flavours, coal, and the people carrying it all.</p>
          </div>
          <div className={styles.feats}>
            {FEATURES.map(([Icon, title, body]) => (
              <article key={title} className={styles.feat}>
                <span className={styles.featIcon}><Icon size={20} /></span>
                <h3>{title}{title === "Mobile POS for the floor" && <Soon />}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} id="back-office">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Stock and money</span>
            <h2>Know what the night <em>really made.</em></h2>
            <p>Flavours, coal, discounts, tips and cash, recorded as your team works.</p>
          </div>
          <div className={styles.feats}>
            {BACK_OFFICE.map(([Icon, title, body]) => (
              <article key={title} className={styles.feat}>
                <span className={styles.featIcon}><Icon size={20} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.tv} role="img" aria-label="Illustration of the venue TV: a large countdown ring beside a list of every hookah">
              <div className={styles.ringWrap}>
                <div className={styles.ring}><div><small>FINISHING SOONEST</small><strong>14:52</strong><span>H-02 · Mint</span></div></div>
              </div>
              <div className={styles.burn}>
                {[["H-01", 64, "ok", "38:12"], ["H-02", 25, "refill", "14:52"], ["H-03", 38, "ok", "22:40"], ["H-05", 6, "late", "03:10"], ["H-04", 0, "ok", "Free"]].map(([c, w, s, t]) => (
                  <div key={c as string} className={styles.burnRow} data-s={s as string}><b>{c}</b><span className={styles.burnBar}><i style={{ width: `${w}%` }} /></span><span>{t}</span></div>
                ))}
              </div>
              <div className={styles.tvTicker}>Flavours today: Double Apple · Mint · Blueberry · Watermelon · Order at the counter or ask our team</div>
            </div>
            <div>
              <span className={styles.kicker}>The venue TV</span>
              <h2>Put the whole floor <em>on the wall.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Walk-ins see what’s free.</b> Available hookahs and your flavour menu are on screen, so customers know what to ask for at the counter or the table.</span></li>
                <li><Check /><span><b>Four screens, your pick.</b> Hookah cards, a big ring for the session finishing soonest, a menu board with prices, and live orders beside a featured blend. The ones you switch on take turns.</span></li>
                <li><Check /><span><b>An optional time’s-up alert</b> that takes over the screen for the seconds you choose, so no one misses it.</span></li>
                <li><Check /><span><b>Your words, your look.</b> Rename every status, add a scrolling ticker with your flavours and prices, pick dark, light or a custom background.</span></li>
                <li><Check /><span><b>Safe on a public screen.</b> Customer names are off by default, and when shown they’re first names only.</span></li>
              </ul>
              <p className={styles.fine}>Custom colours need branding enabled on your account. The TV opens at your own address — no login, no app.</p>
            </div>
          </div>
        </div>
      </section>


      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Simple pricing</span>
            <h2>Pay for what you <em>serve.</em></h2>
            <p>{hasPlans ? "Pay as you go with no monthly fee, or choose a monthly plan with staff, sessions and refills included. Billed monthly in rands." : "No monthly plan fee. Each session and each refill has a small fee, billed monthly in rands."}</p>
          </div>
          <div className={styles.priceGrid}>
            <div className={`${styles.priceCard} ${styles.hot}`}><small>Per session</small><div className={styles.price}>{session}<span> / session</span></div><p>Charged once, when a session starts.</p></div>
            <div className={styles.priceCard}><small>Per refill</small><div className={styles.price}>{refill}<span> / refill</span></div><p>Charged each time a hookah is topped up with fresh coal.</p></div>
          </div>
          <p className={styles.fine} style={{ textAlign: "center" }}>Lounges that only run Shisha also pay {formatRate(rates.staffFee, rates.currency)} per active staff member each month.</p>
          <div className={styles.btnRow} style={{ justifyContent: "center" }}>
            <Link className={styles.btnPrimary} href="/shisha/pricing">Estimate your monthly bill <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="faq">
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2>Good to know <em>before you start.</em></h2>
              <p>Want the full walkthrough? The <Link href="/shisha/guide" style={{ color: "var(--ember)", fontWeight: 700 }}>guide</Link> covers set-up and day-to-day use step by step.</p>
            </div>
            <Faq items={FAQS} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Premium add-on</span>
        <h2>ZozoShisha <em>Lounge.</em></h2>
        <p>Running a members’ venue? Add Member IDs on WhatsApp, a door check, timed pod sessions and a closing checklist to your ZozoShisha. Included with Shisha Plus and higher.</p>
        <div className={styles.btnRow}>
          <Link className={styles.btnPrimary} href="/lounge">Explore Lounge <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Ready when you are</span>
        <h2>Light up a calmer <em>shift.</em></h2>
        <p>Tell us about your venue and we’ll switch Shisha on for your business and help you get your first hookahs on the board.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha">Ask us to switch it on <ArrowUpRight size={17} /></a>
          <a className={styles.btnGhost} href={SIGN_IN_URL}>Already a customer? Sign in <ArrowRight size={16} /></a>
        </div>
      </section>
    </>
  )
}
