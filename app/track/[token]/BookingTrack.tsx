// app/track/[token]/BookingTrack.tsx
//
// The BOOKING view of the public tracking page (/track/<token>): appointment time, status steps, services,
// where to go, and (while the shop's rules allow it) cancel / reschedule buttons that open the shop's WhatsApp
// with the request already typed. Rendered by page.tsx when the token belongs to a booking.

import type { BookingTrackingModel } from "@/lib/services/booking.tracking-model"
import type { TrackingShop } from "./data"
import { AutoRefresh } from "./LiveStatus"
import { EmailUpdates } from "./EmailUpdates"
import styles from "./booking.module.css"

export function BookingTrack({ model: m, shop, calendarUrl, token, askEmail }: { model: BookingTrackingModel; shop: TrackingShop; calendarUrl: string | null; token: string; askEmail: boolean }) {
  const accentStyle = { ...(shop.accent ? { "--accent": shop.accent } : {}), "--on-accent": shop.onAccent } as React.CSSProperties
  const showHero = m.phase !== "cancelled"
  const wa = (msg: string) => (shop.contactPhone ? `https://wa.me/${shop.contactPhone}?text=${encodeURIComponent(msg)}` : null)
  const cancelHref = m.canCancel ? wa("Cancel now") : null
  const moveHref = m.canReschedule ? wa("Reschedule my booking") : null
  const showActions = !m.terminal && (calendarUrl || m.location?.mapsUrl)

  return (
    <main className={styles.page} style={accentStyle}>
      <AutoRefresh active={!m.terminal} />

      <header className={styles.shop}>
        {shop.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shop.logoUrl} alt="" className={styles.logo} />
        ) : null}
        <span className={styles.shopName}>{shop.name}</span>
      </header>

      <section className={showHero ? styles.hero : styles.card} aria-live="polite">
        <p className={styles.orderNo}>
          {m.reference ? <>Booking {m.reference}</> : "Your booking"}
          {m.greetingName ? <span> · {m.greetingName}</span> : null}
        </p>
        <h1 className={`${styles.headline} ${m.phase === "cancelled" ? styles.bad : ""}`}>{m.headline}</h1>
        {m.subline ? <p className={styles.sub}>{m.subline}</p> : null}

        {m.phase !== "cancelled" ? (
          <div className={styles.when}>
            <span className={styles.whenLabel}>Your appointment</span>
            <span className={styles.whenTime}>{m.whenLabel}</span>
            {m.relLabel ? <span className={styles.whenRel}>{m.relLabel}</span> : null}
          </div>
        ) : null}
        {!m.terminal ? <p className={styles.updated}>This page refreshes by itself.</p> : null}
      </section>

      {showActions ? (
        <div className={styles.btnRow}>
          {calendarUrl ? <a className={`${styles.btn} ${styles.btnPrimary}`} href={calendarUrl} target="_blank" rel="noreferrer noopener">Add to calendar</a> : null}
          {m.location?.mapsUrl ? <a className={styles.btn} href={m.location.mapsUrl} target="_blank" rel="noreferrer noopener">Directions</a> : null}
        </div>
      ) : null}

      {m.steps.length > 0 ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Booking status</h2>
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

      <section className={styles.card}>
        <h2 className={styles.h2}>Your visit</h2>
        {m.services.length > 0 ? (
          <ul className={styles.items}>
            {m.services.map((s, i) => (
              <li key={`${s.name}-${i}`}>
                <span>{s.name}</span>
                {s.priceLabel ? <span className={styles.price}>{s.priceLabel}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {m.totalLabel && m.services.length > 1 ? (
          <div className={styles.row}><span className={styles.rowKey}>Total</span><span className={styles.rowVal}>{m.totalLabel}</span></div>
        ) : null}
        {m.staffFirstName ? <div className={styles.row}><span className={styles.rowKey}>With</span><span className={styles.rowVal}>{m.staffFirstName}</span></div> : null}
        {m.location ? (
          <div className={styles.row}>
            <span className={styles.rowKey}>Where</span>
            <span className={styles.rowVal}>{[m.location.name, m.location.address].filter(Boolean).join(", ")}</span>
          </div>
        ) : null}
        {m.ticketLabel ? <div className={styles.row}><span className={styles.rowKey}>Ticket</span><span className={styles.rowVal}>{m.ticketLabel}</span></div> : null}
      </section>

      {askEmail ? <EmailUpdates token={token} /> : null}

      {m.changeNote ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Need to change it?</h2>
          <p className={styles.sub} style={{ marginTop: 0 }}>{m.changeNote}</p>
          {moveHref || cancelHref ? (
            <div className={styles.btnRow} style={{ marginTop: 14 }}>
              {moveHref ? <a className={styles.btn} href={moveHref} target="_blank" rel="noreferrer noopener">Reschedule</a> : null}
              {cancelHref ? <a className={styles.btn} href={cancelHref} target="_blank" rel="noreferrer noopener">Cancel booking</a> : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <p className={styles.foot}>
        {shop.contactPhone ? (
          <>
            Problem with your booking?{" "}
            <a className={styles.link} href={`https://wa.me/${shop.contactPhone}`} target="_blank" rel="noreferrer noopener">Message {shop.name}</a>
            <br />
          </>
        ) : null}
        {shop.showPoweredBy ? "Powered by ZozoApp" : null}
      </p>
    </main>
  )
}
