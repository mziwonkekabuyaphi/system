// app/track/[token]/page.tsx
//
// Public, login-free live tracking: /track/<token>. The link goes out in the WhatsApp confirmation.
// One route, three kinds of token: an ORDER (status steps, estimated time, driver), a QUEUE entry (your ticket,
// people ahead, estimated turn: see QueueTrack.tsx) or a BOOKING (appointment time, status, change/cancel: see
// BookingTrack.tsx). Orders are looked up first, then the queue, then bookings.
// Never indexed, never cached, and the token never leaves in a Referer header.

import type { Metadata, Viewport } from "next"
import { notFound } from "next/navigation"
import { loadTracking } from "./data"
import { loadQueueTracking } from "./queue-data"
import { QueueTrack } from "./QueueTrack"
import { loadBookingTracking } from "./booking-data"
import { BookingTrack } from "./BookingTrack"
import { AutoRefresh, LiveEta } from "./LiveStatus"
import styles from "./track.module.css"

export const dynamic = "force-dynamic"

const baseMetadata: Metadata = {
  title: "Track your order",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

// Same lookups as the page (both are cached per request), so the tab title fits what the token really is.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  if ((await loadTracking(token)).status !== "ok") {
    if ((await loadQueueTracking(token)).status === "ok") return { ...baseMetadata, title: "Your place in the queue" }
    if ((await loadBookingTracking(token)).status === "ok") return { ...baseMetadata, title: "Your booking" }
  }
  return baseMetadata
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const found = await loadTracking(token)

  if (found.status !== "ok") {
    // Not an order (or the order lookup failed): it may be a queue entry.
    const queue = await loadQueueTracking(token)
    if (queue.status === "ok") return <QueueTrack model={queue.model} shop={queue.shop} serverNow={queue.serverNow} />
    // Not a queue entry either: it may be a booking.
    const booking = await loadBookingTracking(token)
    if (booking.status === "ok") return <BookingTrack model={booking.model} shop={booking.shop} calendarUrl={booking.calendarUrl} token={token} askEmail={booking.askEmail} />
    if (found.status === "not_found" && queue.status === "not_found" && booking.status === "not_found") notFound()
    return (
      <main className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.headline}>We couldn&rsquo;t load this page</h1>
          <p className={styles.sub}>Please try again in a moment.</p>
        </div>
      </main>
    )
  }

  const { model: m, shop, serverNow } = found
  const accentStyle = { ...(shop.accent ? { "--accent": shop.accent } : {}), "--on-accent": shop.onAccent } as React.CSSProperties
  const showHero = m.phase !== "cancelled"
  const driverInitial = m.driverName ? m.driverName.charAt(0).toUpperCase() : ""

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
          Order #{m.orderNumber}
          {m.greetingName ? <span> · {m.greetingName}</span> : null}
        </p>
        <h1 className={`${styles.headline} ${m.phase === "cancelled" ? styles.bad : ""}`}>{m.headline}</h1>
        {m.subline ? <p className={styles.sub}>{m.subline}</p> : null}

        {m.etaIso && m.etaLabel ? (
          <LiveEta etaIso={m.etaIso} label={m.etaLabel} timezone={shop.timezone} serverNow={serverNow} />
        ) : null}

        {m.pickedUpLabel ? <p className={styles.pickedUp}>Picked up at {m.pickedUpLabel}</p> : null}

        {m.updatedLabel && !m.terminal ? <p className={styles.updated}>Updated {m.updatedLabel}. This page refreshes by itself.</p> : null}
      </section>

      {m.phase !== "cancelled" ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Order status</h2>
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

      {m.driverName ? (
        <section className={`${styles.card} ${styles.driver}`}>
          <span className={styles.avatar} aria-hidden="true">{driverInitial}</span>
          <div className={styles.driverText}>
            <span className={styles.rowKey}>Your driver</span>
            <span className={styles.driverName}>{m.driverName}</span>
          </div>
          {m.driverPhone ? (
            <div className={styles.actions}>
              <a className={styles.action} href={`tel:+${m.driverPhone}`} aria-label={`Call ${m.driverName}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
              </a>
              <a className={styles.action} href={`https://wa.me/${m.driverPhone}`} target="_blank" rel="noreferrer noopener" aria-label={`WhatsApp ${m.driverName}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.7-5.4A8.4 8.4 0 1 1 21 11.5z" /></svg>
              </a>
            </div>
          ) : null}
        </section>
      ) : null}

      {m.items.length > 0 ? (
        <section className={styles.card}>
          <h2 className={styles.h2}>Your order</h2>
          <ul className={styles.items}>
            {m.items.map((i, idx) => (
              <li key={`${i.name}-${idx}`}>
                <span>{i.quantity} × {i.name}</span>
                {i.priceLabel ? <span className={styles.price}>{i.priceLabel}</span> : null}
              </li>
            ))}
          </ul>
          {m.deliveryFeeLabel ? (
            <div className={styles.row}>
              <span className={styles.rowKey}>Delivery fee</span>
              <span className={styles.rowVal}>{m.deliveryFeeLabel}</span>
            </div>
          ) : null}
          <div className={styles.row}>
            <span className={styles.rowKey}>Total</span>
            <span className={styles.rowVal}>{m.totalLabel}</span>
          </div>
          {m.place ? (
            <div className={styles.row}>
              <span className={styles.rowKey}>{m.fulfilment === "delivery" ? "Delivering to" : "Serving at"}</span>
              <span className={styles.rowVal}>{m.address ?? m.place}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      <p className={styles.foot}>
        {m.terminal ? "This page won’t change any more." : "This page updates by itself. No need to refresh."}
        {shop.contactPhone ? (
          <>
            <br />
            Problem with your order?{" "}
            <a className={styles.link} href={`https://wa.me/${shop.contactPhone}`} target="_blank" rel="noreferrer noopener">Message {shop.name}</a>
          </>
        ) : null}
        {shop.showPoweredBy ? <><br />Powered by ZozoApp</> : null}
      </p>
    </main>
  )
}
