// app/shisha/how-it-works/page.tsx — what a customer sees, what staff see, and the rules behind the timers.
// Everything stated here is how the product behaves today (statuses, defaults, limits, the 10-minute pay window).

import Link from "next/link"
import { ArrowRight, Tv } from "lucide-react"
import type { Metadata } from "next"

import { Soon } from "../Soon"
import { ScreenShowcase } from "../ScreenShowcase"
import styles from "../shisha.module.css"

export const metadata: Metadata = {
  title: "How it works",
  description: "How ZozoShisha runs a lounge: WhatsApp requests, live timers, refills, payments and the rules behind them.",
}

const REQUESTS = [
  ["Start a session", "Picks a station (if you use them) and a flavour, sees the price, and confirms.", "Approves it and picks a free hookah. With online payment on, the customer pays first and staff start the session once it’s paid.", "Session starts, timer runs, customer gets a confirmation with their station and hookah."],
  ["Coal refill", "Asks for a refill from their session. The refill price is quoted if there is one.", "Accepts and tops up the hookah, or rejects with a reason.", "Timer resets to the full session length and the refill price is added to the total."],
  ["End my session", "Asks to close out.", "Accepts, takes the payment method (Card, Cash or EFT) and closes the session.", "Hookah is freed. The customer receives their total in chat."],
  ["Report an issue (WhatsApp)", "Chooses from a list: weak or no smoke, hose problem, water needs changing, coal not hot enough, or other.", "Sees it straight away and goes over.", "Customer is told staff have seen it."],
] as const

export default function HowItWorks() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>How it works</span>
          <h1>One floor, <em>three ways to order,</em> no surprises.</h1>
          <p className={styles.lead}>Customers order at the counter, from staff at their table, or on WhatsApp. Your team runs everything from one page, and the TV shows walk-ins what’s free. Here’s how each way works, and the simple rules that keep the timers honest.</p>
        </div>
      </section>

      <section className={styles.section} id="screens">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>See the screens</span>
              <h2>This is what <em>your lounge will run on.</em></h2>
            </div>
            <p>Three screens, one live set of sessions. Click around: refill a hookah on the counter and watch the TV, or send an order from the floor phone and approve it at the till. Sample data, nothing is saved.</p>
          </div>
          <ScreenShowcase />
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.walkin} style={{ marginTop: 0, marginBottom: 16 }}>
            <Tv size={26} />
            <p><b>It starts with the TV.</b> Walk-ins look up at the lounge screen, see which hookahs are free and what’s on the flavour menu, then order the way that suits them.</p>
          </div>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <span className={styles.kicker}>Way 1</span>
              <h3 style={{ marginTop: 8 }}>At the counter</h3>
              <p>The customer walks up, picks a flavour and pays. Staff choose or scan a hookah (or let the POS assign a free one), record Card, Cash or EFT, and start the session. A receipt prints from the browser. Staff can also run the counter from their phone.</p>
              <ul><li>Starts immediately, no approval step</li><li>Station and phone number optional</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Way 2</span>
              <h3 style={{ marginTop: 8 }}>From staff at the table<Soon /></h3>
              <p>Floor staff carry a mobile POS and take the order and payment at the table. Each order is sent to the POS at the counter as a request, so the counter sees everything in one place.</p>
              <ul><li>Counter approves with one tap</li><li>Session starts and the timer runs</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Way 3 · optional</span>
              <h3 style={{ marginTop: 8 }}>On WhatsApp</h3>
              <p>A customer messages your number and gets a simple menu. They can start a session, ask for a refill, end it, report a problem or track their time, and updates come back in the same chat.</p>
              <div className={styles.chat} role="img" aria-label="Example WhatsApp conversation with the shisha menu" style={{ maxWidth: "100%" }}>
                <div className={styles.bubble}>💨 Shisha Lounge{"\n"}What would you like to do?{"\n\n"}1️⃣ Start a new session{"\n"}2️⃣ Request a coal refill{"\n"}3️⃣ End my session{"\n"}4️⃣ Report an issue{"\n"}5️⃣ Track my session</div>
                <div className={`${styles.bubble} ${styles.me}`}>1</div>
              </div>
            </article>
          </div>
          <article className={styles.panel} style={{ marginTop: 16 }}>
            <span className={styles.kicker}>For your team</span>
            <h3>One page runs the whole shift.</h3>
            <p>Staff sign in and see the floor. Requests wait at the top, whichever way they arrived; running sessions sit below with one-tap actions.</p>
            <ul className={styles.ticks} style={{ marginTop: 20 }}>
              <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>→</span><span><b>Counter.</b> Pick a flavour, pick or scan a hookah, take payment, start, print a receipt.</span></li>
              <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>→</span><span><b>Requests.</b> Approve or reject what floor staff and customers send, with a reason if you reject.</span></li>
              <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>→</span><span><b>Live sessions.</b> Refill, pause, resume or end, each in a tap.</span></li>
              <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>→</span><span><b>Today.</b> Sessions served and revenue so far, at a glance.</span></li>
              <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>→</span><span><b>Close-out.</b> Review the day’s money, tips and top flavours, then count the cash.</span></li>
            </ul>
          </article>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="timers">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>The timer rules</span>
              <h2>Five states. <em>Always clear.</em></h2>
            </div>
            <p>A session runs from the moment it starts, from a stored time, so a refresh, a second screen or a TV can never show something different.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>State</th><th>What it means</th><th>What staff do</th></tr></thead>
              <tbody>
                <tr><td><span className={`${styles.status} ${styles.sActive}`}>In session</span></td><td>Time left, comfortably.</td><td>Nothing. Enjoy the quiet.</td></tr>
                <tr><td><span className={`${styles.status} ${styles.sRefill}`}>Refill due</span></td><td>Time left has dropped to your warning time (15 minutes by default).</td><td>Refill with fresh coal, or leave it if the customer is finishing.</td></tr>
                <tr><td><span className={`${styles.status} ${styles.sLate}`}>Overdue</span></td><td>Time has run out. The most overdue hookah is listed first.</td><td>Refill or end the session.</td></tr>
                <tr><td><span className={`${styles.status} ${styles.sHold}`}>On hold</span></td><td>Paused. The time left is frozen until resumed.</td><td>Resume when the customer is back. A paused session can’t be refilled.</td></tr>
                <tr><td><span className={`${styles.status} ${styles.sFree}`}>Available</span></td><td>No session. A hookah in maintenance shows as out of service.</td><td>Start a session on it.</td></tr>
              </tbody>
            </table>
          </div>
          <ul className={styles.ticks} style={{ marginTop: 28, maxWidth: 760 }}>
            <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>•</span><span><b>You set the lengths.</b> Session length defaults to 60 minutes (anything from 5 to 480). The refill warning defaults to 15 minutes (1 to 120) and must be shorter than the session.</span></li>
            <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>•</span><span><b>A refill starts a fresh session length</b> and adds that flavour’s refill price to the total. Set a refill price to 0 and refills are free.</span></li>
            <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>•</span><span><b>Changing the timing never disturbs a running session.</b> New lengths apply to new sessions and refills.</span></li>
            <li><span style={{ color: "var(--ember)", fontWeight: 800 }}>•</span><span><b>Customers can be reminded.</b> Switch it on and they get a WhatsApp message with a Coal refill button at your warning time, if they messaged you in the last 24 hours.</span></li>
          </ul>
        </div>
      </section>

      <section className={styles.section} id="requests">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>Requests</span>
              <h2>What a customer <em>can ask for.</em></h2>
            </div>
            <p>Counter orders simply start. Orders from floor staff and from WhatsApp arrive as requests at the counter, and WhatsApp customers are told what happened. A WhatsApp customer can only have one open request at a time, so staff never get duplicates.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table} style={{ minWidth: 820 }}>
              <thead><tr><th>Request</th><th>Who asks</th><th>Your team</th><th>Result</th></tr></thead>
              <tbody>{REQUESTS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <p className={styles.fine}>WhatsApp customers can also choose “Track my session” at any time to see their station, flavour, time remaining and refills so far.</p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="payments">
        <div className={styles.wrap}>
          <div className={styles.cols2}>
            <article className={styles.panel}>
              <span className={styles.kicker}>Payment, option one</span>
              <h3>At the counter</h3>
              <p>Staff record how the customer paid, Card, Cash or EFT, when they start or end a session. Card is the default so the common case is one tap. A tip can be added when a session closes. Receipts print on an 80mm thermal printer straight from the browser.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Payment, option two</span>
              <h3>Online, before the session</h3>
              <p>Connect your Yoco account and approving a request sends the customer a secure payment link in WhatsApp. They have 10 minutes to pay; after that the request is closed and they’re told not to pay. Once paid, staff pick a hookah and start the session. If you reject a request that was already paid, the customer is told they’ll be refunded in full.</p>
            </article>
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Next step</span>
        <h2>Set it up in <em>an afternoon.</em></h2>
        <p>The guide walks you from an empty account to your first live session: stations, hookahs, flavours, timing and the TV.</p>
        <div className={styles.btnRow}>
          <Link className={styles.btnPrimary} href="/shisha/guide">Read the set-up guide <ArrowRight size={16} /></Link>
          <Link className={styles.btnGhost} href="/shisha/pricing">See pricing <ArrowRight size={16} /></Link>
        </div>
      </section>
    </>
  )
}
