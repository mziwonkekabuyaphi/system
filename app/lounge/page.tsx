// app/lounge/page.tsx: ZozoLounge overview (the front page of the Lounge site).
// A server component. The prices come from the same table the invoices use (lib/services/lounge-pricing.ts), so
// they can't drift from what is billed. Every feature below was checked against app/admin/lounge and LOUNGE-README.md.
// Not live yet and therefore not claimed as live: wallet payment, guest passes, WhatsApp "time nearly up" reminders.

import Link from "next/link"
import {
  ArrowRight, ArrowUpRight, BadgeCheck, Bell, Check, ClipboardCheck, Clock3, DoorOpen, Gamepad2, KeyRound, Lock,
  MessageCircle, Moon, Package, Palette, QrCode, ShieldCheck, Sparkles, Users, Armchair, Crown,
} from "lucide-react"

import { BetterTogether } from "@/components/marketing/BetterTogether"
import { getLoungePublicPlans, randsFromCents } from "@/lib/services/lounge-pricing"
import { Faq, type FaqItem } from "./Faq"
import { LiveFloorDemo } from "./LiveFloorDemo"
import { GET_LOUNGE_MAILTO, SIGN_IN_URL } from "./LoungeNav"
import { PlanCards } from "./PlanCards"
import { Soon } from "./Soon"
import styles from "./lounge.module.css"

export const revalidate = 3600

const WHO: ReadonlyArray<readonly [React.ComponentType<{ size?: number }>, string, string]> = [
  [Crown, "Members’ clubs", "Member IDs, plans with an end date, renewal reminders and a door that checks the house rules were signed."],
  [Armchair, "Relaxation and wellness pods", "Timed pod sessions, a warning before time runs out, and a cleaning gate between every guest."],
  [Gamepad2, "Gaming and VR rooms", "Time a pod, extend it on request, and charge for hired controllers, headsets and snacks as extras."],
  [Moon, "Private, adults-only lounges", "An age and ID check at the door, a capacity limit, a last-call time and a record of who came in."],
] as const

const STEPS = [
  ["01", "They join on WhatsApp", "A new member sends a message, gives their name, confirms their age and agrees to your house rules. They get a Member ID with a QR code, and the membership waits for an ID check."],
  ["02", "You check them in", "At the door, staff scan the QR or look the person up. The screen shows every check. Let them in, or refuse with a reason."],
  ["03", "They take a pod", "Staff start a timed session in a free, clean pod. Only people who are inside can be seated. Extend it, or add hire items to the bill."],
  ["04", "Clean, get paid, close", "Ending a session sends the pod to Needs cleaning until staff tick the checklist. Mark the bill paid at the counter, and close the night with a checklist."],
] as const

const FEATURES: ReadonlyArray<readonly [React.ComponentType<{ size?: number }>, string, string]> = [
  [QrCode, "A Member ID on WhatsApp", "Members get their ID as an image with a QR code, and can ask for it again, renew or leave in chat. No app to install."],
  [BadgeCheck, "Membership plans", "Name a plan, set its price and period, and every member gets an end date. A “renew soon” flag shows before it expires."],
  [Clock3, "Timed pod sessions", "Default 120 minutes, extended in steps you choose, with limits on extensions and on sessions per visit."],
  [Sparkles, "A cleaning gate", "A pod can’t take the next guest until staff tick your cleaning checklist. Take a pod out of service and back in with a note."],
  [Package, "Hire items and extras", "Price the things you hire out or sell on the floor. Staff add them to a session and mark the bill paid at the counter."],
  [Bell, "Warnings on the floor", "The pod flashes when time is nearly up, and staff are prompted to check on the guests every few hours."],
  [ClipboardCheck, "A closing checklist", "See what is still open: people inside, running sessions, pods to clean, unpaid bills. Tick the list and close the night on record."],
  [Palette, "Your words and your look", "Rename Member, Pod and Zone to suit you. Set opening hours, write your house rules, and colour the Member ID to match your brand."],
  [KeyRound, "Three access levels", "View the floor, run the door and floor, or manage plans, pods and settings. Everyone sees only what their job needs."],
] as const

const FAQS: readonly FaqItem[] = [
  ["Do my members need an app?", "No. Members join, get their Member ID, renew and leave in WhatsApp. Staff scan the QR on the ID at the door, or look the person up by phone number, member number or name."],
  ["Do I need ZozoShisha to use ZozoLounge?", "No. ZozoLounge is its own product and works on its own. If you also serve shisha, ZozoShisha plugs into the same account, but neither needs the other."],
  ["Who checks IDs, and what do you keep?", "Your staff look at the ID in person and press Verify. We keep the result only: who checked, when, and what kind of ID. No photo and no ID number is stored."],
  ["What does it cost?", "There are three plans, starting at R0 a month. Each includes a number of staff and active members, and extra ones are billed at a small rate. The prices on this page are read from our billing tables, so they are always current."],
  ["Is there anything I can’t use it for?", "ZozoLounge is for adults-only venues. You agree that you run the venue lawfully and that you are responsible for who may enter. You can’t use it to sell or advertise cannabis, or to take payments for it."],
  ["Can I rename things to suit my venue?", "Yes. Member, Members, Pod and Zone are all renameable, and so are the wording on the check-in button, your refusal reasons and the messages members get on WhatsApp."],
  ["What do I need at the venue?", "A PC or tablet at the door and one for the floor. The door screen can use a camera to scan Member IDs. Members need only WhatsApp."],
  ["Who can see what?", "Every staff member gets one of three access levels: view the floor, run the door and floor, or manage plans, pods and settings."],
]

export default async function LoungeOverview() {
  const plans = await getLoungePublicPlans()
  const from = plans[0] ? randsFromCents(plans[0].priceCents, plans[0].currency) : "R0"

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> MEMBERS’ VENUE MANAGEMENT</div>
              <h1>Know who’s inside. <em>Know how long they’ve been.</em></h1>
              <p className={styles.lead}>
                ZozoLounge runs the door and the floor for adults-only members’ venues. Members hold a Member ID on WhatsApp,
                your team checks them in, and every pod session is timed, cleaned and closed out properly.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href={GET_LOUNGE_MAILTO}>Get ZozoLounge for your venue <ArrowUpRight size={17} /></a>
                <Link className={styles.btnGhost} href="/lounge/how-it-works">See how it works <ArrowRight size={16} /></Link>
              </div>
              <div className={styles.proof}>
                <div><b>From {from} a month</b>Free to start</div>
                <div><b>Member ID on WhatsApp</b>No app for members</div>
                <div><b>Door, floor &amp; closing</b>One screen for staff</div>
              </div>
            </div>
            <LiveFloorDemo />
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why venues use it">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}><ShieldCheck /><span><strong>The server has the last word</strong><small>Every check is run again on our server when staff press the button, so a stale or edited screen can’t let anyone in.</small></span></div>
            <div className={styles.trustItem}><Clock3 /><span><strong>Timers that stay true</strong><small>Counted from a stored start time, so a refresh or a second screen never changes them.</small></span></div>
            <div className={styles.trustItem}><Lock /><span><strong>IDs checked, never stored</strong><small>We keep who checked an ID and when. No photo and no ID number.</small></span></div>
            <div className={styles.trustItem}><Users /><span><strong>No double-seating</strong><small>One running session per pod and per member, enforced by the database, even if two staff tap at once.</small></span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="who">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Who it’s for</span>
            <h2>Built for venues that <em>let people in by name.</em></h2>
            <p>If you check who walks in and you time how long they stay, ZozoLounge is for you.</p>
          </div>
          <div className={styles.who}>
            {WHO.map(([Icon, title, body]) => (
              <article key={title} className={styles.whoCard}>
                <span className={styles.featIcon}><Icon size={20} /></span>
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
              <span className={styles.kicker}>A visit, start to finish</span>
              <h2>From “I’d like to join” <em>to a closed night.</em></h2>
            </div>
            <p>Members arrive with an ID in their phone. Your team sees every check, every running session and every pod that needs cleaning, and nothing falls between the cracks.</p>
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

      <section className={styles.section} id="door">
        <div className={styles.wrap}>
          <div className={styles.split}>
            <div className={styles.checks} role="img" aria-label="Illustration of the door screen: membership, house rules, ban list and capacity checks all pass">
              <div className={styles.checkRow}><span><BadgeCheck size={17} /> Membership active</span><span className={styles.pass}>Pass</span></div>
              <div className={styles.checkRow}><span><ClipboardCheck size={17} /> House rules signed</span><span className={styles.pass}>Pass</span></div>
              <div className={styles.checkRow}><span><ShieldCheck size={17} /> Not on the ban list</span><span className={styles.pass}>Pass</span></div>
              <div className={styles.checkRow}><span><Users size={17} /> Room for one more</span><span className={`${styles.pass} ${styles.warnTone}`}>Nearly full</span></div>
              <div className={styles.checkOutcome}><b className={styles.yes}>Check in</b><b className={styles.no}>Refuse entry</b></div>
            </div>
            <div>
              <span className={styles.kicker}>The door</span>
              <h2>Let the right people in, <em>and write it down.</em></h2>
              <ul className={styles.ticks}>
                <li><Check /><span><b>Every check on one screen.</b> Membership, house rules, the ban list and capacity, with a clear result for each.</span></li>
                <li><Check /><span><b>You decide how strict.</b> Set membership and rules to required, warn only or off. The ban list is always on.</span></li>
                <li><Check /><span><b>Quick to find.</b> Scan the Member ID, or search by phone, member number or name. Register a walk-in on the spot.</span></li>
                <li><Check /><span><b>Refuse with a reason.</b> Pick from your own list. If staff let someone in anyway, they must give a reason, and it is logged.</span></li>
                <li><Check /><span><b>Capacity and last call.</b> Set the number of people allowed in, block entry when you’re full, and set a last-call time.</span></li>
                <li><Check /><span><b>Stepped out for a minute?</b> Members can come back within the minutes you set (30 by default) without a new check-in.</span></li>
              </ul>
              <p className={styles.fine}>You also set the minimum age (18 by default). IDs are checked in person by your staff.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="features">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Everything the venue runs on</span>
            <h2>The details that make a <em>full house</em> calm.</h2>
            <p>Built around how members’ venues actually work: IDs, plans, pods, cleaning and the people carrying it all.</p>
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

      <section className={styles.section} id="soon">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>On the way</span>
            <h2>Not live yet, <em>and we’ll say so.</em></h2>
            <p>These are planned, not working today, so please don’t count on them.</p>
          </div>
          <div className={styles.cols3}>
            <article className={styles.chan}><span className={styles.featIcon}><MessageCircle size={20} /></span><h3>Time nearly up on WhatsApp</h3><p>A message to the member shortly before their session ends, in your own wording, even if they haven’t messaged you today. The pod also flashes on the floor screen and staff can extend it.</p></article>
            <article className={styles.chan}><span className={styles.featIcon}><Users size={20} /></span><h3>Guest passes</h3><p>Members bringing a guest: the guest’s ID is checked at the door, their plan decides how many guests they can bring, and guests count towards capacity.</p></article>
            <article className={styles.chan}><span className={styles.featIcon}><DoorOpen size={20} /></span><h3>Wallet payment<Soon /></h3><p>Members paying from a balance. For now, staff mark the bill paid at the counter.</p></article>
          </div>
        </div>
      </section>

      <BetterTogether from="lounge" />

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Simple pricing</span>
            <h2>Start free. <em>Grow into a plan.</em></h2>
            <p>A flat monthly fee with staff and active members included, billed in rands. Active members are counted on the last day of the month.</p>
          </div>
          <PlanCards plans={plans} />
          <div className={styles.btnRow} style={{ justifyContent: "center" }}>
            <Link className={styles.btnPrimary} href="/lounge/pricing">Estimate your monthly bill <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="faq">
        <div className={styles.wrap}>
          <div className={styles.faqWrap}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2>Good to know <em>before you start.</em></h2>
              <p>Want the full walkthrough? The <Link href="/lounge/guide" style={{ color: "var(--accent)", fontWeight: 700 }}>guide</Link> covers set-up and day-to-day use step by step.</p>
            </div>
            <Faq items={FAQS} />
          </div>
        </div>
      </section>

      <section className={styles.ctaBand}>
        <span className={styles.kicker}>Ready when you are</span>
        <h2>Open the door to a <em>calmer night.</em></h2>
        <p>Tell us about your venue and we’ll switch ZozoLounge on for your business and help you set up your first plan, pods and house rules.</p>
        <div className={styles.btnRow}>
          <a className={styles.btnPrimary} href={GET_LOUNGE_MAILTO}>Ask us to switch it on <ArrowUpRight size={17} /></a>
          <a className={styles.btnGhost} href={SIGN_IN_URL}>Already a customer? Sign in <ArrowRight size={16} /></a>
        </div>
      </section>
    </>
  )
}
