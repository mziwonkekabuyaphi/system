// app/lounge/how-it-works/page.tsx: what a member sees, what staff see, and the rules behind the door and the floor.
// Everything stated here is how the product behaves today (defaults come from app/admin/lounge/lounge-types.ts).

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import type { Metadata } from "next"

import { Soon } from "../Soon"
import styles from "../lounge.module.css"

export const metadata: Metadata = {
  title: "How it works",
  description: "How ZozoShisha Lounge runs a members’ venue: joining on WhatsApp, the door check, timed pod and shisha sessions, the cleaning gate and closing the night.",
}

const DOOR_CHECKS = [
  ["Membership", "Is the member active, and not past their end date?", "Required, warn only, or off"],
  ["House rules", "Did they sign the current version of your rules?", "Required, warn only, or off"],
  ["Ban list", "Are they banned or on hold?", "Required or warn only. Never off"],
  ["Capacity", "Is there room?", "Block when full, or just show it"],
] as const

const SESSION_RULES = [
  ["Length", "A new session lasts 120 minutes.", "Any length you like"],
  ["Extending", "Staff extend in steps of 30 minutes, up to 2 times.", "Step size and the number of extensions"],
  ["Warning", "The pod flashes with 15 minutes left.", "Minutes of warning, or none"],
  ["Per visit", "A visit can have up to 2 sessions.", "Sessions per visit"],
  ["Time checks", "Staff are prompted to check on the guests every 2 hours.", "Hours between checks, or off"],
  ["Cleaning", "A pod must be sanitised before the next guest, with every checklist item ticked.", "On or off, and your own checklist"],
] as const

export default function HowItWorks() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>How it works</span>
          <h1>One door, <em>one floor,</em> nothing left to chance.</h1>
          <p className={styles.lead}>Members carry an ID on WhatsApp. Your team runs the door and the floor from one page. Here is what each side sees, and the rules behind it.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 1</span>
              <h3 style={{ marginTop: 8 }}>A member joins</h3>
              <p>They message your WhatsApp number. The chat asks for their name (if you don’t have it), confirms their age, shows your house rules and offers your membership plans.</p>
              <ul><li>They get a Member ID with a QR code</li><li>The membership waits as pending</li><li>It goes live after staff check their ID in person</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 2</span>
              <h3 style={{ marginTop: 8 }}>They arrive</h3>
              <p>At the door staff scan the Member ID, or search by phone, member number or name. The door screen runs every check and shows the result.</p>
              <ul><li>Check in, or refuse with a reason</li><li>Walk-ins can be registered on the spot</li><li>Everyone inside is listed on the door screen</li></ul>
            </article>
            <article className={styles.chan}>
              <span className={styles.kicker}>Step 3</span>
              <h3 style={{ marginTop: 8 }}>They take a pod</h3>
              <p>Staff start a timed session in a free, clean pod. Pods sit in zones you set up, and a zone can limit how many sessions run at once.</p>
              <ul><li>Only people who are inside can be seated</li><li>Start a shisha session from the pod</li><li>Add hire items and extras to the bill</li><li>Mark it paid at the counter</li></ul>
            </article>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>The door</span>
            <h2>What the door <em>checks.</em></h2>
            <p>Staff press one button. Before anyone is let in, the server re-runs every check, so the result on screen is never the only safeguard.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Check</th><th>What it asks</th><th>You choose</th></tr></thead>
              <tbody>
                {DOOR_CHECKS.map(([a, b, c]) => <tr key={a}><td><b style={{ color: "var(--ink)" }}>{a}</b></td><td>{b}</td><td>{c}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className={styles.fine}>If a check fails, staff can refuse with a reason from your list. If you allow overrides, they can let the person in anyway, but they must write down why, and it is logged. Your minimum age is 18 unless you set it higher.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>The floor</span>
            <h2>The rules behind <em>every session.</em></h2>
            <p>These are the starting values. Change any of them in Lounge &gt; Members &gt; Floor rules.</p>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Rule</th><th>Starts as</th><th>You can change</th></tr></thead>
              <tbody>
                {SESSION_RULES.map(([a, b, c]) => <tr key={a}><td><b style={{ color: "var(--ink)" }}>{a}</b></td><td>{b}</td><td>{c}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className={styles.fine}>A session can’t start for someone who isn’t checked in, in a pod that is busy or dirty, or beyond the sessions allowed per visit. Each of these is refused, not just warned about.</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Shisha sessions</span>
            <h2>Light one up <em>from the pod.</em></h2>
            <p>Your guests’ pod and their hookah stay linked, so staff see both on the floor screen.</p>
          </div>
          <div className={styles.cols3}>
            <article className={styles.chan}>
              <h3>Add shisha</h3>
              <p>On an occupied pod, staff pick a free hookah and a flavour, then start it.</p>
            </article>
            <article className={styles.chan}>
              <h3>Timed in ZozoShisha</h3>
              <p>The hookah is a normal Shisha session with its own timer, and the pod shows which hookahs belong to it.</p>
            </article>
            <article className={styles.chan}>
              <h3>Paid your way</h3>
              <p>Take payment upfront or when the hookah ends. It’s charged in Shisha, separately from the pod bill.</p>
            </article>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.cols2}>
            <article className={styles.panel}>
              <span className={styles.kicker}>After the session</span>
              <h3>Clean, then ready</h3>
              <p>Ending a session puts the pod in <b style={{ color: "var(--ink)" }}>Needs cleaning</b>. It can’t take a new guest until staff tick the cleaning checklist and mark it sanitised. A pod that is broken or being repaired can be taken out of service with a note, and put back when it is fixed.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>At closing time</span>
              <h3>Close the night on record</h3>
              <p>The closing screen lists everyone still inside, sessions still running, pods waiting to be cleaned and unpaid bills. Running sessions must be ended and people checked out. Unpaid bills and dirty pods don’t block you, but they are written on the night’s closing record.</p>
            </article>
          </div>
          <div className={styles.cols2} style={{ marginTop: 16 }}>
            <article className={styles.panel}>
              <span className={styles.kicker}>On WhatsApp</span>
              <h3>What members can do</h3>
              <p>See their Member ID, renew their membership, and leave. You choose which of these appear. Members get your own wording for the welcome, approval, renewal and expiry messages.</p>
            </article>
            <article className={styles.panel}>
              <span className={styles.kicker}>Coming soon</span>
              <h3>Paying from a wallet<Soon /></h3>
              <p>Members paying from a balance is planned but not live. Today staff mark the bill paid at the counter. Pod-time pricing, “time nearly up” reminders, guest passes, reports and the closing report are live.</p>
            </article>
          </div>
          <div className={styles.btnRow} style={{ justifyContent: "center", marginTop: 36 }}>
            <Link className={styles.btnPrimary} href="/lounge/guide">Read the set-up guide <ArrowRight size={16} /></Link>
            <Link className={styles.btnGhost} href="/shisha/pricing">See pricing <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </>
  )
}
