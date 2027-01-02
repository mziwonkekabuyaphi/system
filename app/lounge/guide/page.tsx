// app/lounge/guide/page.tsx: set-up and day-to-day use, step by step. Every step is taken from the Getting started
// checklist and the screens in app/admin/lounge, so it matches what staff will actually see.

import Link from "next/link"
import { Info } from "lucide-react"
import type { Metadata } from "next"

import styles from "../lounge.module.css"

export const metadata: Metadata = {
  title: "Guide",
  description: "Set up ZozoShisha Lounge step by step: terms, membership plans, house rules, pods, the door, the floor and closing the night.",
}

const TOC = [
  ["start", "Before you start"],
  ["setup", "Set up in 7 steps"],
  ["door", "Running the door"],
  ["floor", "Running the floor"],
  ["members", "Looking after members"],
  ["close", "Closing the night"],
  ["settings", "Settings worth a look"],
] as const

export default function LoungeGuide() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>Guide</span>
          <h1>From switched on <em>to first session.</em></h1>
          <p className={styles.lead}>Everything you need to set up ZozoShisha Lounge and run a night with it. The screens are called Door, Floor and Members, and you’ll find them under Lounge in your admin.</p>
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
              <p>Ndithini switches ZozoShisha Lounge on for your business. <a href="mailto:hello@ndithini.com?subject=Switch%20on%20ZozoShisha%20Lounge" style={{ color: "var(--accent)", fontWeight: 700 }}>Ask us</a> and we’ll do it. You’ll need a WhatsApp number connected to your account, because members join and get their Member ID there.</p>
              <div className={styles.callout}><Info size={18} /><span>The owner has to accept the Lounge terms before anything else works. You’re confirming that the venue is for adults only, that you’re responsible for how it is run, and that it won’t be used to sell or advertise cannabis or take payments for it.</span></div>
            </section>

            <section id="setup">
              <h2>Set up in 7 steps</h2>
              <p>A <b>Getting started</b> checklist at the top of the Members page ticks these off as you go.</p>
              <ol>
                <li><b>Accept the terms.</b> Read the statement and accept it. Nothing else works until you do.</li>
                <li><b>Add a membership plan.</b> On the Plans tab, give it a name, a price and a period. A plan gives each member an end date.</li>
                <li><b>Write your house rules.</b> Open <b>General</b> settings. Members agree to them when they join on WhatsApp, and the door can check they signed the current version.</li>
                <li><b>Add your pods.</b> Go to Floor &gt; Floor setup. Add a zone, then the pods guests sit in, with how many seats each has. Add hire items too if you charge for extras.</li>
                <li><b>Get your first member.</b> From a phone, message “member id” to your WhatsApp number. You’ll get a Member ID card back.</li>
                <li><b>Check someone in at the Door.</b> Check their ID, scan the QR on the Member ID and press Check in.</li>
                <li><b>Start your first session.</b> On the Floor, press Start session on a free pod and pick who is sitting there.</li>
              </ol>
              <p>You can rename Member, Pod and Zone to suit your venue. The guide uses the standard names.</p>
            </section>

            <section id="door">
              <h2>Running the door</h2>
              <ol>
                <li><b>Find the person.</b> Scan their Member ID with the camera, or search by phone, member number or name. For someone new, choose Register a walk-in.</li>
                <li><b>Read the checks.</b> Membership, house rules, ban list and capacity each show a result.</li>
                <li><b>Decide.</b> Check them in, or refuse with a reason from your list. If you allow overrides, “Let in anyway” asks for a reason that is logged.</li>
                <li><b>Check people out.</b> Everyone inside is listed on the door screen. A forgotten check-out clears itself overnight.</li>
              </ol>
              <p>A new member starts as <b>pending</b>. Look at their ID, press <b>Verify</b> and choose the kind of ID you checked. We keep only the result: who checked, when, and which kind.</p>
            </section>

            <section id="floor">
              <h2>Running the floor</h2>
              <ol>
                <li><b>Start a session.</b> Pick a free pod and choose who is sitting there. Only people who are inside can be seated.</li>
                <li><b>Extend it.</b> Add time in the steps you’ve set, up to your limit.</li>
                <li><b>Add items.</b> Add hire items and extras to the session as they’re used.</li>
                <li><b>End it.</b> The pod goes to Needs cleaning. Tick the checklist and press Mark sanitised before the next guest.</li>
                <li><b>Mark it paid.</b> Record the bill as paid at the counter.</li>
              </ol>
              <p>A session is refused if the pod is busy or dirty, the person isn’t inside, or they’ve reached the sessions allowed per visit. If a pod breaks, use <b>Take out of service</b>, add a note, and use <b>Back in service</b> when it’s fixed.</p>
            </section>

            <section id="members">
              <h2>Looking after members</h2>
              <ul>
                <li><b>Filter the list</b> by ID to check, active, ending soon, expired, or suspended or banned.</li>
                <li><b>Renew or change a plan</b> from the member’s row.</li>
                <li><b>Suspend, ban, reinstate or end</b> a membership. A ban shows on the door straight away.</li>
              </ul>
              <p>Members can also ask for their Member ID again, renew, or leave in WhatsApp, depending on which of those you switch on.</p>
            </section>

            <section id="close">
              <h2>Closing the night</h2>
              <p>Press <b>Close for the night</b> on the Floor. You’ll see people still inside, running sessions, pods waiting to be cleaned and unpaid bills.</p>
              <ol>
                <li>End any running sessions.</li>
                <li>Check out everyone still inside.</li>
                <li>Tick every item on your closing checklist (if you require all of them).</li>
                <li>Close. Unpaid bills and dirty pods don’t block you, but they’re written on the night’s record.</li>
              </ol>
            </section>

            <section id="settings">
              <h2>Settings worth a look</h2>
              <ul>
                <li><b>Entry:</b> minimum age, capacity, whether to block when full, last call.</li>
                <li><b>Checks at the door:</b> required, warn only or off for membership and house rules.</li>
                <li><b>Sessions:</b> default length, extension step, how many extensions, sessions per visit.</li>
                <li><b>Cleaning gate and closing checklist:</b> write your own lists.</li>
                <li><b>Wording and hours:</b> your labels, opening hours and the messages members get.</li>
                <li><b>Tickets and look:</b> the Member ID design, colour and what it shows.</li>
              </ul>
              <p>Stuck on something? Email <a href="mailto:hello@ndithini.com" style={{ color: "var(--accent)", fontWeight: 700 }}>hello@ndithini.com</a>, or see <Link href="/lounge/how-it-works" style={{ color: "var(--accent)", fontWeight: 700 }}>how it works</Link> for the rules behind each screen.</p>
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
