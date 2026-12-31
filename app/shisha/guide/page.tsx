// app/shisha/guide/page.tsx — the guide for venue owners and staff: set-up, a normal shift, the TV, access levels, billing,
// and fixes for the questions that come up most. Written from how the product behaves today. One page with a
// contents list that jumps to each part (on phones the contents becomes a row you can swipe).

import Link from "next/link"
import { ArrowRight, Info } from "lucide-react"
import type { Metadata } from "next"

import { Soon } from "../Soon"
import styles from "../shisha.module.css"

export const metadata: Metadata = {
  title: "Guide",
  description: "Set up ZozoShisha step by step, run a shift, use the venue TV, and find answers to common questions.",
}

const TOC = [
  ["start", "Before you start"],
  ["setup", "Set up"],
  ["shift", "Running a shift"],
  ["tv", "The venue TV"],
  ["team", "Your team"],
  ["site", "Your venue page"],
  ["billing", "Billing"],
  ["fixes", "If something looks off"],
] as const

function Note({ children }: { children: React.ReactNode }) {
  return <div className={styles.callout}><Info /><p>{children}</p></div>
}

export default function ShishaGuide() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Guide</span>
          <h1>From empty account to <em>first session.</em></h1>
          <p className={styles.lead}>Everything a venue owner or manager needs, in the order you’ll need it. Most venues are up and running in an afternoon.</p>
        </div>
      </section>

      <div className={styles.wrap}>
        <div className={styles.guide}>
          <nav className={styles.toc} aria-label="On this page">
            {TOC.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>

          <article className={styles.doc}>
            <section id="start">
              <span className={styles.kicker}>1 · Before you start</span>
              <h2>What you need</h2>
              <p>Shisha is its own product and is switched on per business by Ndithini. If you can’t see <b>Shisha</b> in your sidebar yet, <a href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha" style={{ color: "var(--ember)", fontWeight: 700 }}>email us</a> and we’ll switch it on.</p>
              <ul>
                <li><b>A device to sign in on</b> — a phone, tablet or PC at the counter.</li>
                <li><b>Optional: a WhatsApp number for your venue</b> if you want customers to also request, refill, end and track their session in chat. The counter and floor POS work fine without it. You connect your own number through Meta’s official API. See the <Link href="/queue/docs/whatsapp" style={{ color: "var(--ember)", fontWeight: 700 }}>WhatsApp connection guide</Link>.</li>
                <li><b>Optional:</b> a receipt printer on one PC for receipts and request slips, a Yoco account for online payment, and a screen with a browser for the TV.</li>
              </ul>
            </section>

            <section id="setup">
              <span className={styles.kicker}>2 · Set up</span>
              <h2>Six steps to a working floor</h2>

              <h3>Step 1 · Add your stations</h3>
              <p>A station is where a customer sits — Terrace, Inside, VIP. Open <b>Settings → Shisha settings → Stations</b> and add each area. Customers pick one when they order, so staff know where to go. You can switch a station off for a night without deleting it.</p>

              <h3>Step 2 · Add your hookahs</h3>
              <p>Open <b>Settings → Shisha settings → Hookahs</b>. Each hookah needs a short <b>code</b> (for example <code>H-01</code>) and can have a friendly name and a usual station. Use <b>maintenance</b> to take one out of service; it shows as out of service and isn’t offered for new sessions until you put it back.</p>
              <Note>Want the counter to scan hookahs? Print a QR sticker for each one that holds the hookah’s code. The scanner understands a plain code, a small JSON payload, or a link that carries the code. Otherwise the counter simply picks the first free hookah, preferring one at the station you chose.</Note>

              <h3>Step 3 · Build your menu</h3>
              <p>Open <b>Settings → Shisha settings → Flavours</b>. Give each flavour a <b>session price</b> and a <b>refill price</b>. A refill price of 0 means refills are free. Toggle a flavour off when you run out; it stops being offered to customers.</p>
              <p><b>Stock (optional).</b> Tick <b>Track tobacco stock</b> on a flavour and enter the grams per session, tin size, tin cost and grams on the shelf. It flips to Sold out at zero; use <b>Restock</b> when new tins arrive. Coal is tracked separately under the <b>Coal</b> button.</p>
              <p><b>Happy hour (optional).</b> Below your flavours, add a percentage off for chosen days and times. Refills keep their normal price, and if two overlap the bigger discount applies.</p>

              <h3>Step 4 · Set your timing</h3>
              <p>Go to <b>Settings → Customer Journey → Shisha settings</b>.</p>
              <ul>
                <li><b>Session length</b> — 5 to 480 minutes. The default is 60.</li>
                <li><b>Refill warning</b> — how many minutes before time runs out a hookah turns to “Refill due”. 1 to 120 minutes, and shorter than the session. The default is 15.</li>
                <li><b>Require a station</b> — when on, every session needs a station. This is only enforced while you have at least one active station.</li>
              </ul>
              <p>New lengths apply to new sessions and refills. Sessions already running keep the time they have.</p>
              <p>The same page has three more settings: <b>coal reminders</b> to customers on WhatsApp (off until you switch it on), <b>tips</b> when a session closes (on by default), and the hour your <b>business day</b> starts (6am by default, so a 1am session counts for the night before).</p>

              <h3>Step 5 · Connect WhatsApp (optional)</h3>
              <p>With your number connected, a customer who replies “shisha” gets the menu and can start a session, request a refill, end their session, report an issue or track their time. Requests then appear alongside everything else for staff to handle. Skip this step and your venue runs perfectly well on the counter and floor POS.</p>

              <h3>Step 6 · Put the TV on the wall</h3>
              <p>This is how walk-ins see which hookahs are free and what flavours you have. See <a href="#tv" style={{ color: "var(--ember)", fontWeight: 700 }}>The venue TV</a> below.</p>
            </section>

            <section id="shift">
              <span className={styles.kicker}>3 · Running a shift</span>
              <h2>The day-to-day</h2>

              <h3>Counter</h3>
              <p>For walk-ins. Pick a flavour, pick or scan a hookah (or let the counter assign one), choose a station if you use them, optionally add the customer’s phone number, choose how they’re paying — Card, Cash or EFT — and start. A receipt can print straight from the browser on an 80mm thermal printer.</p>

              <h3>Floor POS<Soon /></h3>
              <p>Staff sign in on a phone or tablet and open <b>Shisha → Floor POS</b>. Tap a free table, pick a flavour, add the customer’s phone number if you like, record how they paid at the table (or leave it for the counter) and send. The order arrives at the counter as a request tagged with the staff member’s name, with the payment already filled in, ready to approve. On a running table, staff can ask for a refill or close the table the same way, and they see a message on the floor screen if the counter rejects something. It’s an add-on; <a href="mailto:hello@ndithini.com?subject=Shisha%20floor%20POS" style={{ color: "var(--ember)", fontWeight: 700 }}>ask us</a> to switch it on for your venue.</p>

              <h3>Requests</h3>
              <p>Requests from floor staff and WhatsApp wait at the top. <b>Approve</b> to act on one or <b>Reject</b> to decline it with a reason the customer will see. If a flavour has run out or been removed since the customer asked, you’ll see a flag on the request before you accept.</p>
              <p>If you’ve connected Yoco and turned on online payment, approving a session request sends the customer a payment link. They have 10 minutes to pay. Once paid, the request shows as paid and you pick a hookah and start the session. If it isn’t paid in time the request is closed and the customer is told not to pay the link.</p>

              <h3>Sessions</h3>
              <p>Every running session is here with its timer, flavour, hookah and station. The ones that need you are shown first, with the most overdue at the top.</p>
              <ul>
                <li><b>Refill</b> — resets the timer to a full session length and adds that flavour’s refill price to the total.</li>
                <li><b>Pause / Resume</b> — freezes the time left. A paused session can’t be refilled until it’s resumed.</li>
                <li><b>End</b> — closes the session, records how it was paid, and frees the hookah. A customer who asked to end on WhatsApp gets their total in chat.</li>
              </ul>

              <h3>History and close-out</h3>
              <p>Open <b>Shisha → History &amp; close-out</b>. Filter past sessions and download a CSV, or open the end-of-day report to see money by payment method, tips per staff member, top flavours and busiest hours. Count the till, save the cash count and print. <b>Flavour profit</b> shows revenue minus tobacco for tracked flavours with a tin cost.</p>

              <h3>Request slips</h3>
              <p>In <b>Settings → Customer Journey → Shisha settings</b> you can have this computer print a slip whenever a customer requests a session. Turn it on only on the PC with the receipt printer, and keep the Shisha page open there. Requests that arrive while the page is closed aren’t printed. The setting is stored in that browser, so it doesn’t change anything for other computers.</p>
            </section>

            <section id="tv">
              <span className={styles.kicker}>4 · The venue TV</span>
              <h2>A live screen for the wall</h2>
              <p>Walk-ins can see which hookahs are free and what’s on your flavour menu without asking anyone. Open <b>Settings → Shisha settings → TV display</b>. It shows your screen’s address, which opens on any browser with no login. Switch the screen on, set it up, and open the address on your TV.</p>
              <ul>
                <li><b>Screens to show.</b> Board (hookah cards), Lounge (a big ring for the session finishing soonest), Menu board (available flavours, prices optional) and Live orders + featured blend. The ones switched on take turns, with your own timing.</li>
                <li><b>Look.</b> Pick dark, light or a custom background. Custom colours need branding enabled on your account.</li>
                <li><b>What to show.</b> Free hookahs, statistics, flavour, station, a clock, and a ticker with your flavours and prices, so walk-ins know what’s available. Customer first names are off by default; switch them on only if you’re comfortable with that on a public screen.</li>
                <li><b>Wording.</b> Rename every status and message to suit your venue.</li>
                <li><b>Alerts.</b> An optional full-screen time’s-up alert for the number of seconds you choose.</li>
              </ul>
              <Note>The screen only works while Shisha is switched on for your business and “Screen switched on” is enabled in the TV settings. Turn that off to make the address go dark without losing your settings.</Note>
            </section>

            <section id="team">
              <span className={styles.kicker}>5 · Your team</span>
              <h2>Who can do what</h2>
              <p>Each person gets one of three Shisha access levels. Each level includes the one before it.</p>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Level</th><th>What it allows</th></tr></thead>
                  <tbody>
                    <tr><td>View</td><td>See the floor: live sessions, requests, today’s totals, history and reports.</td></tr>
                    <tr><td>Operate</td><td>Run the shift: use the Counter, start, refill, pause, resume and end sessions, approve or reject requests, and save the cash count.</td></tr>
                    <tr><td>Manage</td><td>Run the setup: flavours and prices, stock, coal, happy hour, hookahs, stations, the TV and timing settings. Managers can also see this month’s usage fees.</td></tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section id="site">
              <span className={styles.kicker}>6 · Your venue page</span>
              <h2>A page for your own customers</h2>
              <p>Separate from this site, your venue can have its own branded web page showing your real menu and prices, your seating areas, opening hours, a photo gallery and an <b>Order on WhatsApp</b> button. Publish it on a free address or your own domain. You manage it under <b>Settings → Website</b>, where you can also change the wording on the buttons (for example, “Order on WhatsApp” to “Order your shisha”) under <b>Button wording</b>; see <Link href="/queue/docs/website" style={{ color: "var(--ember)", fontWeight: 700 }}>Your landing page</Link> and <Link href="/queue/docs/domain" style={{ color: "var(--ember)", fontWeight: 700 }}>Your own domain</Link>.</p>
            </section>

            <section id="billing">
              <span className={styles.kicker}>7 · Billing</span>
              <h2>What you’re charged, and when</h2>
              <p>Shisha is billed monthly, counted in calendar months on South African time and invoiced on the 1st. Your venue is on one of two kinds of plan. <strong>Pay as you go</strong> has no monthly fee: you pay for each session and each refill, and a venue that only runs Shisha also pays a per-person fee for each active staff member. A <strong>monthly plan</strong> has a flat fee with a number of staff, sessions and refills included, and you only pay extra above those. Either way, if you also run Booking, Queue or Lounge, your staff are billed once, there, and never twice.</p>
              <p>Managers see this month’s sessions, refills and running total on the Shisha page, and invoices in Billing. Current rates are on the <Link href="/shisha/pricing" style={{ color: "var(--ember)", fontWeight: 700 }}>pricing page</Link>.</p>
            </section>

            <section id="fixes">
              <span className={styles.kicker}>8 · If something looks off</span>
              <h2>Quick fixes</h2>
              <div className={styles.tableWrap}>
                <table className={styles.table} style={{ minWidth: 640 }}>
                  <thead><tr><th>What you see</th><th>Why, and what to do</th></tr></thead>
                  <tbody>
                    <tr><td>“Pick a station for this session.”</td><td>Require a station is on and you have an active station. Pick one, or switch the setting off in Shisha settings.</td></tr>
                    <tr><td>Can’t refill a session</td><td>It’s paused. Resume it first, then refill.</td></tr>
                    <tr><td>“Every hookah is in use or under maintenance.”</td><td>Every hookah either has a live session or is out of service. End a finished session, or take a hookah out of maintenance.</td></tr>
                    <tr><td>A request shows a flavour flag</td><td>The flavour ran out or was removed after the customer asked. Reject with a reason, or pick another with the customer.</td></tr>
                    <tr><td>Customer says the payment link stopped working</td><td>Links are valid for 10 minutes. After that the request is closed and they can send a new one by replying “shisha”.</td></tr>
                    <tr><td>A customer didn’t get a coal reminder</td><td>Check reminders are on, their number is on the session, and they messaged you in the last 24 hours. Paused sessions and customers with an open request are skipped.</td></tr>
                    <tr><td>Slips aren’t printing</td><td>Check auto-print is on for that PC, the Shisha page is open there, and the printer is the default. Requests that arrive while the page was closed aren’t printed.</td></tr>
                    <tr><td>The TV shows “not available”</td><td>Shisha must be switched on for your business and “Screen switched on” must be enabled in Settings → Shisha settings → TV display.</td></tr>
                  </tbody>
                </table>
              </div>
              <p style={{ marginTop: 22 }}>Still stuck? Email <a href="mailto:hello@ndithini.com" style={{ color: "var(--ember)", fontWeight: 700 }}>hello@ndithini.com</a> and tell us what you were doing.</p>
            </section>

            <Link className={styles.btnPrimary} href="/shisha/pricing" style={{ width: "fit-content" }}>See pricing <ArrowRight size={16} /></Link>
          </article>
        </div>
      </div>
    </>
  )
}
