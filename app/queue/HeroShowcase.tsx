// app/queue/HeroShowcase.tsx
//
// The product showcase for the landing page: a tablet with the live queue dashboard, a phone with a WhatsApp
// booking, and floating cards around them. It is pure HTML/CSS (no images), so it stays sharp and loads fast.
// The whole picture is drawn in "em" units and scales down with the page width; on phones it switches to a
// simple stacked version (see heroShowcase.module.css).
//
// Use it anywhere with:   <HeroShowcase />
// All text below is sample data (names, times). Change it freely.

import { Bell, Check, CalendarDays, ChevronDown, Clock3, MessageCircle, Plus, Settings, TrendingUp, Users, Zap } from "lucide-react"
import styles from "./heroShowcase.module.css"

type Chip = { label: string; kind?: "whatsapp" | "ok" | "plain" | "person" }

function Chips({ items }: { items: Chip[] }) {
  return (
    <div className={styles.chips}>
      {items.map((c) => (
        <span key={c.label} className={`${styles.chip} ${c.kind === "whatsapp" ? styles.chipWa : c.kind === "ok" ? styles.chipOk : ""}`}>
          {c.kind === "person" && <i className={styles.chipAvatar}>{c.label[0]}</i>}
          {c.kind === "whatsapp" && <MessageCircle size={10} />}
          {c.label}
        </span>
      ))}
    </div>
  )
}

function Card({ name, line, chips, done = true }: { name: string; line: string; chips: Chip[]; done?: boolean }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardTop}>
        <strong>{name}</strong>
        <span className={styles.cardActions}>
          <Bell size={13} />
          {done && (
            <span className={styles.okBtn}>
              <Check size={13} strokeWidth={3} />
            </span>
          )}
        </span>
      </div>
      <p>{line}</p>
      <Chips items={chips} />
    </div>
  )
}

export function HeroShowcase() {
  return (
    <section className={styles.section} aria-labelledby="showcase-title">
      <div className={styles.intro}>
        <span className={styles.kicker}>The whole front desk, in sync</span>
        <h2 id="showcase-title">
          WhatsApp bookings in. <em>One live queue out.</em>
        </h2>
        <p>Customers book on WhatsApp or check in at the door. Your team sees every booking and walk-in on one calm board.</p>
      </div>

      <div className={styles.wrap}>
        <div className={styles.stage} role="img" aria-label="ZozoQueue dashboard showing today's bookings, the live queue and a WhatsApp booking conversation">
          <span className={`${styles.blob} ${styles.blobA}`} />
          <span className={`${styles.blob} ${styles.blobB}`} />
          <span className={`${styles.blob} ${styles.blobC}`} />

          <span className={`${styles.orb} ${styles.orbTrend}`}><TrendingUp size="55%" /></span>
          <span className={`${styles.orb} ${styles.orbClock}`}><Clock3 size="55%" /></span>
          <span className={`${styles.orb} ${styles.orbUsers}`}><Users size="52%" /></span>
          <span className={`${styles.orb} ${styles.orbZap}`}><Zap size="52%" /></span>

          {/* ---------- floating cards, left ---------- */}
          <div className={`${styles.float} ${styles.donutCard}`}>
            <p className={styles.floatTitle}>Bookings by channel</p>
            <div className={styles.donutRow}>
              <span className={styles.donut}><span /></span>
              <ul>
                <li><i style={{ background: "#126849" }} />WhatsApp <b>62%</b></li>
                <li><i style={{ background: "#8fd36b" }} />Kiosk <b>24%</b></li>
                <li><i style={{ background: "#d5e6cf" }} />Walk-in <b>14%</b></li>
              </ul>
            </div>
          </div>

          <div className={`${styles.float} ${styles.statCard}`}>
            <span className={styles.statLabel}>Avg. wait time</span>
            <span className={styles.statValue}>9 min <em>↘ 12%</em></span>
            <span className={styles.statBar}><i /></span>
          </div>

          <div className={`${styles.float} ${styles.rateCard}`}>
            <p className={styles.rateTitle}>How was your visit today?</p>
            <div className={styles.rateRow}>
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={n === 5 ? styles.rateOn : ""}>{n}</span>
              ))}
            </div>
          </div>

          {/* ---------- tablet: the dashboard ---------- */}
          <div className={styles.tablet}>
            <div className={styles.screen}>
              <aside className={styles.side}>
                <span className={styles.sideOn}><CalendarDays size={15} /></span>
                <MessageCircle size={15} />
                <Users size={15} />
                <Clock3 size={15} />
                <Settings size={15} />
              </aside>
              <div className={styles.main}>
                <div className={styles.topbar}>
                  <span className={styles.shop}>
                    <b>M</b>Mzido&apos;s Barber &amp; Salon <ChevronDown size={12} />
                  </span>
                  <span className={styles.avatars}><i>N</i><i>S</i><i>T</i></span>
                </div>
                <div className={styles.titleRow}>
                  <h3>Today <ChevronDown size={15} /></h3>
                  <span className={styles.actions}>
                    <span className={styles.ghostBtn}>Add walk-in</span>
                    <span className={styles.plusBtn}><Plus size={15} /></span>
                  </span>
                </div>

                <div className={styles.cols}>
                  <div className={styles.col}>
                    <div className={styles.colHead}>
                      <div><strong>Bookings</strong><small>3 bookings left today</small></div>
                      <Plus size={16} />
                    </div>
                    <Card name="Naledi P." line="Today, 10:30 – 11:00 · Haircut" chips={[{ label: "Sipho", kind: "person" }, { label: "WhatsApp", kind: "whatsapp" }, { label: "Confirmed", kind: "ok" }]} />
                    <Card name="Thabo M." line="Today, 11:15 – 11:45 · Beard trim" chips={[{ label: "Sipho", kind: "person" }, { label: "WhatsApp", kind: "whatsapp" }, { label: "Deposit paid", kind: "ok" }]} />
                    <Card name="Zinhle D." line="Today, 12:00 – 13:00 · Braids" chips={[{ label: "Lindiwe", kind: "person" }, { label: "Kiosk" }]} />
                  </div>

                  <div className={styles.col}>
                    <div className={styles.colHead}>
                      <div><strong>Live queue</strong><small><span className={styles.open}>Open</span> · 12 min wait · 2 customers</small></div>
                      <Plus size={16} />
                    </div>
                    <Card name="1. Lerato K." line="Waited 6 minutes · Walk-in · Fade" chips={[{ label: "Kiosk" }, { label: "Next up", kind: "ok" }]} />
                    <Card name="2. Ayesha M." line="Waited 2 minutes · Gel nails" chips={[{ label: "WhatsApp", kind: "whatsapp" }, { label: "First available" }]} />
                  </div>

                  <div className={styles.col}>
                    <div className={styles.colHead}>
                      <div><strong>Serving</strong><small>1 customer</small></div>
                    </div>
                    <Card name="Sizwe N." line="Started 8 min ago · Haircut" chips={[{ label: "Sipho", kind: "person" }, { label: "In the chair", kind: "ok" }]} done={false} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ---------- phone: a WhatsApp booking ---------- */}
          <div className={styles.phone}>
            <div className={styles.phoneScreen}>
              <div className={styles.status}><span>9:41</span><span className={styles.statusDots}><i /><i /><i /></span></div>
              <div className={styles.waHead}>
                <span className={styles.waAvatar}>M</span>
                <span><strong>Mzido&apos;s Barber &amp; Salon</strong><small>Business account · online</small></span>
              </div>
              <div className={styles.chat}>
                <div className={`${styles.bubble} ${styles.bubbleIn}`}>Hi! Can I book a haircut for Saturday?<small>9:42 pm</small></div>
                <div className={`${styles.bubble} ${styles.bubbleOut}`}>
                  Of course. I have 10:30 or 11:15 free. Which works for you?
                  <small>9:42 pm</small>
                </div>
                <div className={styles.quick}><span>10:30</span><span className={styles.quickOn}>11:15</span></div>
                <div className={`${styles.bubble} ${styles.bubbleIn}`}>11:15 please<small>9:43 pm</small></div>
                <div className={`${styles.bubble} ${styles.bubbleOut} ${styles.bubbleDone}`}>
                  <span className={styles.doneRow}><Check size={13} strokeWidth={3} /> Booked</span>
                  Saturday · 11:15 · Haircut with Sipho. We&apos;ll remind you the day before.
                  <small>9:43 pm</small>
                </div>
              </div>
              <div className={styles.compose}><span>Message</span><i /></div>
            </div>
          </div>

          <div className={`${styles.float} ${styles.nextCard}`}>
            <span className={styles.nextMark} aria-hidden="true"><i /><i /><i /></span>
            <span className={styles.nextText}>
              <strong>You&apos;re next in line!</strong>
              <small>Estimated wait · 4 min</small>
              <span className={styles.nextBar}><i /></span>
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
