// app/track/[token]/QueueTrack.tsx
//
// The queue version of the tracking page: your ticket, how many people are ahead, the estimated turn and the
// steps from "in the queue" to "done". Rendered by page.tsx when the token belongs to a queue entry. Shares the
// order tracker's look (brand-coloured hero, steps) through the same CSS module.

import type { QueueTrackingModel } from "@/lib/services/queue-tracking-model"
import type { TrackingShop } from "./data"
import { AutoRefresh, LiveEta } from "./LiveStatus"
import styles from "./track.module.css"

// The line moves slower than a kitchen: 30 s is plenty, and kinder to the database on a busy night.
const QUEUE_REFRESH_MS = 30_000

export function QueueTrack({ model: m, shop, serverNow }: { model: QueueTrackingModel; shop: TrackingShop; serverNow: string }) {
  const accentStyle = { ...(shop.accent ? { "--accent": shop.accent } : {}), "--on-accent": shop.onAccent } as React.CSSProperties
  const showHero = m.phase !== "cancelled"

  return (
    <main className={styles.page} style={accentStyle}>
      <AutoRefresh active={!m.terminal} everyMs={QUEUE_REFRESH_MS} />

      <header className={styles.shop}>
        {shop.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shop.logoUrl} alt="" className={styles.logo} />
        ) : null}
        <span className={styles.shopName}>{shop.name}</span>
      </header>

      <section className={showHero ? styles.hero : styles.card} aria-live="polite">
        <p className={styles.orderNo}>
          Your place in line
          {m.greetingName ? <span> · {m.greetingName}</span> : null}
        </p>
        <h1 className={`${styles.headline} ${m.phase === "cancelled" ? styles.bad : ""}`}>{m.headline}</h1>
        {m.subline ? <p className={styles.sub}>{m.subline}</p> : null}

        {m.etaIso && m.etaLabel ? (
          <LiveEta etaIso={m.etaIso} label={m.etaLabel} timezone={shop.timezone} serverNow={serverNow} />
        ) : null}

        {m.ticketLabel && m.phase !== "cancelled" ? (
          <div className={styles.ticket}>
            <span className={styles.ticketKey}>Your ticket</span>
            <span className={styles.ticketNo}>{m.ticketLabel}</span>
          </div>
        ) : null}
      </section>

      {m.phase !== "cancelled" ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Progress</h2>
          <ol className={styles.steps}>
            {m.steps.map((s) => (
              <li key={s.key} className={`${styles.step} ${styles[s.state]}`} aria-current={s.state === "current" ? "step" : undefined}>
                <span className={styles.dot} aria-hidden="true">{s.state === "done" ? "✓" : ""}</span>
                <span className={styles.stepText}>
                  <span className={styles.stepLabel}>{s.label}</span>
                  {s.time ? <span className={styles.stepTime}>{s.time}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {m.services.length > 0 ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Your visit</h2>
          <ul className={styles.items}>
            {m.services.map((name, i) => (
              <li key={`${name}-${i}`}>
                <span>{name}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className={styles.foot}>
        {m.terminal ? "This page won’t change any more." : "This page updates by itself. No need to refresh."}
        {shop.showPoweredBy ? <><br />Powered by ZozoApp</> : null}
        {shop.contactPhone ? (
          <>
            <br />
            Need help?{" "}
            <a className={styles.link} href={`https://wa.me/${shop.contactPhone}`} target="_blank" rel="noreferrer noopener">Message {shop.name}</a>
          </>
        ) : null}
      </p>
    </main>
  )
}
