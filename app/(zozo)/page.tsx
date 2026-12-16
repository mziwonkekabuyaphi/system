// app/(zozo)/page.tsx: the ZozoApp home page ("/"), the front door of the whole platform.
// A server component. It sells every module; each module's own website (/queue, /shisha, /lounge, ...) does the detailed selling.
// The module list lives in modules.ts, so launching another module's site only needs a change there.

import Link from "next/link"
import { ArrowRight, ArrowUpRight, Check, Contact, LayoutDashboard, SlidersHorizontal, Users } from "lucide-react"

import { ModuleIcon } from "./ModuleIcon"
import { LIVE_MODULES, MODULES, SIGN_UP_URL, SOON_MODULES, mailto, type ZozoModule } from "./modules"
import styles from "./zozo.module.css"

const accentOf = (key: string) => MODULES.find((m) => m.key === key)?.accent ?? "#0f172a"
const nameOf = (key: string) => MODULES.find((m) => m.key === key)?.name ?? key

const STEPS = [
  ["01", "Create your account", "Sign up and tell us what your business does and which modules you need. Your account starts as pending while we look at it."],
  ["02", "We switch on your modules", "We approve your account and switch on the modules you asked for. Nothing is turned on that you didn’t ask for."],
  ["03", "Run everything from one admin", "One sign-in, one staff list and one customer list. Add another module later and it appears as a new tab."],
] as const

const TOGETHER = [
  [LayoutDashboard, "One admin", "Every module is a tab in the same admin. Switch between them without signing in again."],
  [Users, "One staff list", "Add your team once. Each module has its own access levels, and staff are billed once, not once per module."],
  [Contact, "One customer record", "A customer who uses two modules is still one person in your list, matched by phone number."],
  [SlidersHorizontal, "Only what you need", "Modules are switched on one by one, and each is billed on its own terms. A module you don’t use costs nothing."],
] as const

const COMBOS: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["Salons, barbershops and clinics", "Take bookings on WhatsApp, run the walk-in queue, and roster the team.", ["queue", "staff", "web"]],
  ["Shisha and members’ lounges", "Time every hookah, check members in at the door and run the floor.", ["shisha", "lounge", "tables"]],
  ["Clubs, venues and events", "Sell tickets, scan them at the gate, take table bookings and keep a customer wallet.", ["events", "tables", "passport"]],
]

const FAQS: ReadonlyArray<readonly [string, string]> = [
  ["Do I have to buy every module?", "No. Each module stands on its own and is billed on its own terms. You only switch on what your business uses."],
  ["How do I get a module switched on?", "Create an account and tell us what you need. We approve the account and switch on the modules you asked for. To add one later, just ask us."],
  ["Do the modules work together?", "Yes. They share one sign-in, one staff list and one customer record. They also work alone: for example, ZozoShisha and ZozoLounge each run fine without the other."],
  ["Why do some modules say “site coming soon”?", "The module itself is part of the platform. Its own website, with the full tour and pricing, is still being built. Ask us and we’ll tell you where it stands for your business."],
  ["Do my customers need to install an app?", "No. Customers use WhatsApp, a kiosk, a counter or a link. Nothing to install and no account to create."],
  ["Can I get my own website?", "Yes. ZozoWeb builds a branded page from your live menu, prices and hours, published on a free address or your own domain."],
]

function ModuleCard({ m, small = false }: { m: ZozoModule; small?: boolean }) {
  const live = m.status === "live"
  return (
    <article className={`${styles.card} ${small ? styles.cardSmall : ""}`} style={{ ["--a" as string]: m.accent }}>
      <div className={styles.cardTop}>
        <span className={styles.cardIcon}><ModuleIcon name={m.icon} size={small ? 19 : 21} /></span>
        <span className={`${styles.chip} ${live ? styles.chipLive : styles.chipSoon}`}>{live ? "Live" : "Site coming soon"}</span>
      </div>
      <h3>{m.name}</h3>
      <p className={styles.cardTag}>{m.tagline}</p>
      <p className={styles.blurb}>{m.blurb}</p>
      <ul className={styles.points}>
        {m.points.map((p) => (
          <li key={p}><Check size={14} aria-hidden="true" /><span>{p}</span></li>
        ))}
      </ul>
      <div className={styles.cardActions}>
        {live && m.href ? (
          <>
            <Link href={m.href}>Visit {m.name} <ArrowRight size={15} /></Link>
            {m.pricingHref && <Link className={styles.sub} href={m.pricingHref}>Pricing</Link>}
          </>
        ) : (
          <>
            <a href={mailto(`Ask about ${m.name}`)}>Ask about {m.name} <ArrowUpRight size={15} /></a>
            <span className={styles.sub}>{m.billing}</span>
          </>
        )}
      </div>
    </article>
  )
}

export default function ZozoHome() {
  const sample = [
    ["queue", "Bookings and queue", "Live", true],
    ["shisha", "Shisha sessions", "Live", true],
    ["lounge", "Members’ lounge", "Off", false],
    ["staff", "Staff and payroll", "Live", true],
    ["events", "Events and tickets", "Off", false],
  ] as const

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.heroGrid}>
            <div>
              <div className={styles.eyebrow}><span className={styles.dot} /> ZOZOAPP BY NDITHINI</div>
              <h1>One platform. <em>Every module</em> your business runs on.</h1>
              <p className={styles.lead}>
                Bookings and queues, shisha lounges, members’ venues, events, ordering, tables, staff and payroll. Pick the modules you need, switch them on, and run them all from one admin.
              </p>
              <div className={styles.btnRow}>
                <a className={styles.btnPrimary} href={SIGN_UP_URL}>Get started <ArrowUpRight size={17} /></a>
                <a className={styles.btnGhost} href="#modules">Explore the modules <ArrowRight size={16} /></a>
              </div>
              <div className={styles.proof}>
                <div><b>{MODULES.length} modules</b>Pick only what you need</div>
                <div><b>{LIVE_MODULES.length} full sites live</b>With more on the way</div>
                <div><b>One sign-in</b>One staff and customer list</div>
              </div>
            </div>

            <div className={styles.space} aria-label="Example of switching modules on">
              <div className={`${styles.float} ${styles.float1}`}><Check size={16} /><span><b>Module switched on</b><small>Appears in your admin</small></span></div>
              <div className={styles.spaceTop}>
                <span><strong>Your workspace</strong><small>Sample business</small></span>
                <span className={styles.spaceTag}><i /> ONE ADMIN</span>
              </div>
              <div className={styles.spaceList}>
                {sample.map(([key, label, state, on]) => (
                  <div key={key} className={`${styles.spaceRow} ${on ? styles.on : ""}`} style={{ ["--a" as string]: accentOf(key) }}>
                    <span className={styles.ico}><ModuleIcon name={MODULES.find((m) => m.key === key)!.icon} size={17} /></span>
                    <span><b>{label}</b><small>{nameOf(key)} · {state === "Live" ? "switched on" : "switched off"}</small></span>
                    <span className={styles.sw} aria-hidden="true" />
                  </div>
                ))}
              </div>
              <div className={styles.spaceFoot}><span>Switch modules on as you grow</span><span>Billed per module</span></div>
              <div className={`${styles.float} ${styles.float2}`}><Users size={16} /><span><b>One staff list</b><small>Added once, used everywhere</small></span></div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.trust} aria-label="Why one platform">
        <div className={styles.wrap}>
          <div className={styles.trustGrid}>
            {TOGETHER.map(([Icon, title, body]) => (
              <div key={title} className={styles.trustItem}><Icon /><span><strong>{title}</strong><small>{body}</small></span></div>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} id="modules">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>The modules</span>
            <h2>Choose the pieces. <em>Skip the rest.</em></h2>
            <p>Each module has its own website with a full tour and pricing. The ones marked “site coming soon” are part of the platform too; ask us about them today.</p>
          </div>

          <div className={styles.group}>
            <div className={styles.groupHead}><h3>Live now</h3><span>Full website, guide and pricing</span></div>
            <div className={styles.cards3}>
              {LIVE_MODULES.map((m) => <ModuleCard key={m.key} m={m} />)}
            </div>
          </div>

          <div className={`${styles.group} ${styles.cardsSoon}`}>
            <div className={styles.groupHead}><h3>Site coming soon</h3><span>Available on the platform, ask us</span></div>
            <div className={styles.cards3}>
              {SOON_MODULES.map((m) => <ModuleCard key={m.key} m={m} small />)}
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} id="how">
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>How it works</span>
            <h2>From sign-up to <em>running</em> in three steps.</h2>
          </div>
          <div className={styles.steps}>
            {STEPS.map(([n, title, body]) => (
              <article key={n} className={styles.step}><span className={styles.n}>{n}</span><h3>{title}</h3><p>{body}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>Mix and match</span>
            <h2>Combinations that <em>fit your business.</em></h2>
            <p>Some ideas to start from. Your own mix can be anything.</p>
          </div>
          <div className={styles.combos}>
            {COMBOS.map(([title, body, keys]) => (
              <article key={title} className={styles.combo}>
                <h3>{title}</h3>
                <p>{body}</p>
                <div className={styles.pills}>
                  {keys.map((k) => (
                    <span key={k} className={styles.pill} style={{ ["--a" as string]: accentOf(k) }}><i />{nameOf(k)}</span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.priceIntro}>
            <span className={styles.kicker}>Pricing</span>
            <h2 style={{ marginTop: 14 }}>Pay for the modules <em>you use.</em></h2>
            <p className={styles.lead}>Every module is billed on its own terms: monthly plans, or pay per use. See how each one works, or ask us for a quote on a mix.</p>
            <div className={styles.btnRow}>
              <Link className={styles.btnPrimary} href="/pricing">See pricing <ArrowRight size={16} /></Link>
              <a className={styles.btnGhost} href={mailto("ZozoApp quote")}>Ask for a quote <ArrowUpRight size={16} /></a>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="faq">
        <div className={styles.wrap}>
          <div className={styles.faqGrid}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2 style={{ marginTop: 14 }}>Good to know.</h2>
              <p className={styles.lead} style={{ fontSize: 15 }}>Can’t find your answer? Write to us and a person will reply.</p>
              <div className={styles.btnRow}><a className={styles.btnGhost} href={mailto("ZozoApp question")}>Email us <ArrowUpRight size={16} /></a></div>
            </div>
            <div className={styles.faqList}>
              {FAQS.map(([q, a]) => (
                <details key={q} className={styles.faqItem}><summary>{q}<span>+</span></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.wrap}>
          <h2>Start with one module. <em>Grow into the rest.</em></h2>
          <p>Create an account, tell us what you need, and we’ll switch on your first modules.</p>
          <div className={styles.btnRow}>
            <a className={styles.btnPrimary} href={SIGN_UP_URL}>Get started <ArrowUpRight size={17} /></a>
            <Link className={styles.btnGhost} href="/pricing">See pricing <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </>
  )
}
