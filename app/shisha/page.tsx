// app/shisha/page.tsx — Shisha overview (the front page of the Shisha site).
// A server component. The only live number on it is the per-session / per-refill fee, read from the
// same table the invoices use (lib/services/shisha-pricing.ts), so it can't drift from what is billed.

import Link from "next/link"
import {
  ArrowRight, ArrowUpRight, Bell, Check, Clock3, CreditCard, MessageCircle, Printer, QrCode, ShieldCheck, Store, Tv, Wrench, Zap,
} from "lucide-react"

import { formatRate, getShishaPublicRates } from "@/lib/services/shisha-pricing"
import { Faq, type FaqItem } from "./Faq"
import { LiveBoardDemo } from "./LiveBoardDemo"
import { SIGN_IN_URL } from "./ShishaNav"
import styles from "./shisha.module.css"

export const revalidate = 3600

const STEPS = [
  ["01", "A customer asks", "They message your WhatsApp number and reply “shisha”, pick a station and a flavour, and the request lands with your staff. Walk-ins are started at the counter."],
  ["02", "Staff approve", "One tap on the request. If you take payment online, the customer gets a secure link and the session starts once they’ve paid."],
  ["03", "The clock runs", "A timer starts from a server-stored time, so it’s right on every screen. The floor board and your TV show who needs what."],
  ["04", "Refill, then close", "A warning appears before time runs out. Refill on one tap, or close the session, record Card, Cash or EFT, and the customer gets their total."],
] as const

const FEATURES = [
  [Clock3, "Live timers on every hookah", "In session, refill due, overdue, on hold or available — the whole floor in one glance, ticking in real time."],
  [MessageCircle, "WhatsApp ordering & tracking", "Customers start a session, ask for coal, report a problem, end their session or check their time left, all in chat."],
  [QrCode, "A counter that moves fast", "Pick a flavour, scan the sticker on the hookah, take payment and start. Print an 80mm receipt straight from the browser."],
  [Bell, "Refill alerts before it’s too late", "You choose the session length and how many minutes’ warning staff get. Refills can carry their own price, or be free."],
  [Tv, "A TV for the wall", "Show the lounge on a screen in three layouts, with a full-screen “time’s up” alert and your own wording."],
  [CreditCard, "Online payment, handled", "Connect Yoco and customers pay by link before the session starts. Reject a paid request and they’re told they’ll be refunded in full."],
  [Wrench, "Issues reported, not shouted", "Customers report weak smoke, hose or water problems and coal that isn’t hot from their phone. Staff see it straight away."],
  [Printer, "Request slips", "Print a slip on the receipt printer the moment a request arrives, so nothing waits on a screen no one is looking at."],
  [Store, "Your own lounge page", "A branded page with your menu, seating areas, opening hours and an “Order on WhatsApp” button, on a free address or your own domain."],
] as const

const FAQS: readonly FaqItem[] = [
  ["Do my customers need an app?", "No. Customers use WhatsApp, which they already have. Your staff can also start sessions from the counter, so walk-ins without a phone are covered."],
  ["Is Shisha part of the ZozoQueue plans?", "No. Shisha is its own product with its own pay-per-use billing, so you never pay for a plan you don’t use. Ndithini switches it on for your business; ask us and we’ll do it."],
  ["Can I have more than one area?", "Yes. You set up stations — a Terrace, an Inside lounge, a VIP corner — and link each hookah to its usual station. You can require a station on every session or switch that off."],
  ["How does payment work?", "At the counter staff record Card, Cash or EFT. If you connect Yoco, approving a request can send the customer a payment link instead; the session starts once they’ve paid."],
  ["What do I need at the lounge?", "A phone, tablet or PC to sign in on. For receipts and slips, a receipt printer on one PC. For the TV, any screen with a browser."],
  ["Who can see what?", "Every staff member gets one of three access levels: view the floor, run sessions and requests, or manage the menu, hookahs, stations and settings."],
]

export default async function ShishaOverview() {
  const rates = await getShishaPublicRates()
  const session = formatRate(rates.sessionFee, rates.currency)
  const refill = formatRate(rates.refillFee, rates.currency)

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> SHISHA LOUNGE MANAGEMENT</div>
              <h1>Every hookah timed. <em>Every refill on time.</em></h1>
              <p className={styles.lead}>
                ZozoShisha puts your whole floor on one live board: timers that never drift, WhatsApp requests from customers,
                and a warning before the coal runs out. No clipboards, no guessing, no forgotten tables.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha">Get Shisha for your lounge <ArrowUpRight size={17} /></a>
                <Link className={styles.btnGhost} href="/shisha/how-it-works">See how it works <ArrowRight size={16} /></Link>
              </div>
              <div className={styles.proof}>
                <div><b>{session} / session</b>Pay as you go</div>
                <div><b>{refill} / refill</b>No monthly plan fee</div>
                <div><b>Official WhatsApp API</b>Your own number</div>
              </div>
            </div>
            <LiveBoardDemo />
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why lounges use it">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}><Clock3 /><span><strong>Timers that stay true</strong><small>Counted from a stored start time, so a refresh or a second screen never changes them.</small></span></div>
            <div className={styles.trustItem}><MessageCircle /><span><strong>Customers stay in WhatsApp</strong><small>No app to install, no account to create.</small></span></div>
            <div className={styles.trustItem}><ShieldCheck /><span><strong>Each lounge kept separate</strong><small>Your hookahs, menu and customers are only ever yours.</small></span></div>
            <div className={styles.trustItem}><Zap /><span><strong>Pay as you serve</strong><small>A fee per session and refill, plus a small per-person staff fee. Quiet month, smaller bill.</small></span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="how">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>A session, start to finish</span>
              <h2>From “can I get a shisha?” <em>to a closed tab.</em></h2>
            </div>
            <p>Customers ask on WhatsApp or at the counter. Your team sees every request and every running session on one screen, and nothing falls between the two.</p>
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

      <section className={`${styles.section} ${styles.sectionAlt}`} id="features">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Everything a lounge runs on</span>
            <h2>The details that make a <em>busy Saturday</em> calm.</h2>
            <p>Built around how lounges actually work: hookahs, stations, flavours, coal, and the people carrying it all.</p>
          </div>
          <div className={styles.feats}>
            {FEATURES.map(([Icon, title, body]) => (
              <article key={title} className={styles.feat}>
                <span className={styles.featIcon}><Icon size={20} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.tv} role="img" aria-label="Illustration of the lounge TV: a large countdown ring beside a list of every hookah">
              <div className={styles.ringWrap}>
                <div className={styles.ring}><div><small>FINISHING SOONEST</small><strong>14:52</strong><span>H-02 · Mint</span></div></div>
              </div>
              <div className={styles.burn}>
                {[["H-01", 64, "ok", "38:12"], ["H-02", 25, "refill", "14:52"], ["H-03", 38, "ok", "22:40"], ["H-05", 6, "late", "03:10"]].map(([c, w, s, t]) => (
                  <div key={c as string} className={styles.burnRow} data-s={s as string}><b>{c}</b><span className={styles.burnBar}><i style={{ width: `${w}%` }} /></span><span>{t}</span></div>
                ))}
              </div>
              <div className={styles.tvTicker}>Ask our staff to start your session</div>
            </div>
            <div>
              <span className={styles.kicker}>The lounge TV</span>
              <h2>Put the whole floor <em>on the wall.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Board, Lounge or Rotate.</b> A grid of hookah cards, a big ring for the session finishing soonest, or the TV alternating between the two.</span></li>
                <li><Check /><span><b>An optional time’s-up alert</b> that takes over the screen for the seconds you choose, so no one misses it.</span></li>
                <li><Check /><span><b>Your words, your look.</b> Rename every status, add a scrolling ticker with your flavours and prices, pick dark, light or a custom background.</span></li>
                <li><Check /><span><b>Safe on a public screen.</b> Customer names are off by default, and when shown they’re first names only.</span></li>
              </ul>
              <p className={styles.fine}>Custom colours need branding enabled on your account. The TV opens at your own address — no login, no app.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Simple pricing</span>
            <h2>Pay for what you <em>serve.</em></h2>
            <p>No monthly plan fee. Each session and each refill has a small fee, billed monthly in rands.</p>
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

      <section className={styles.section} id="faq">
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
        <span className={styles.kicker}>Ready when you are</span>
        <h2>Light up a calmer <em>shift.</em></h2>
        <p>Tell us about your lounge and we’ll switch Shisha on for your business and help you get your first hookahs on the board.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha">Ask us to switch it on <ArrowUpRight size={17} /></a>
          <a className={styles.btnGhost} href={SIGN_IN_URL}>Already a customer? Sign in <ArrowRight size={16} /></a>
        </div>
      </section>
    </>
  )
}
