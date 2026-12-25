"use client"

// app/display/[slug]/shisha/ShishaLiveOrdersView.tsx
/**
 * "Live orders + Featured blend" screen for the Shisha TV (Settings > Shisha settings > TV display >
 * Screens > Live orders + featured blend).
 *
 *   left   the Featured blend: one flavour the owner wants to promote tonight (name, note, price).
 *          With none picked, the lounge name takes the space instead.
 *   right  Live orders: orders waiting for staff, orders being set up, and hookahs started in the
 *          last few minutes, each with a status label and how long ago it was placed.
 *   bottom the same scrolling message as the other screens, when the owner has it on.
 *
 * ShishaDisplayScreen owns data, polling, theme tokens and the rotation timer; this file only draws.
 * Status is always a WORD plus a coloured dot (never colour alone), and a TV can't scroll: the loader
 * caps the list, and rows share the available height.
 */

import type { CSSProperties } from "react"

import type { ShishaDisplayLabelKey } from "@/app/admin/shisha/shisha-display-types"
import type { ShishaDisplayData, ShishaDisplayFailure, ShishaDisplayOrder, ShishaDisplayOrderStatus } from "./actions"
import { formatPrice } from "./shisha-display-shared"

const STATUS_LABEL: Record<ShishaDisplayOrderStatus, ShishaDisplayLabelKey> = {
  queued: "orderQueued",
  preparing: "orderPreparing",
  served: "orderServed",
}
const STATUS_COLOR: Record<ShishaDisplayOrderStatus, string> = {
  queued: "var(--fg-70)",
  preparing: "var(--c-refill)",
  served: "var(--c-available)",
}

function minutesSince(iso: string, nowMs: number): number {
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? Math.max(0, Math.floor((nowMs - t) / 60_000)) : 0
}

export function ShishaLiveOrdersView({
  data,
  online,
  blocked,
  label,
  stage,
  brandName,
  nowMs,
  mounted,
  tickerItems,
}: {
  data: ShishaDisplayData
  online: boolean
  blocked: ShishaDisplayFailure | null
  label: (key: ShishaDisplayLabelKey) => string
  stage: CSSProperties
  brandName: string
  nowMs: number
  mounted: boolean
  tickerItems: string[]
}) {
  const { settings, featured, orders, currency } = data
  const clock = mounted ? new Date(nowMs) : null
  const heading = settings.title?.trim() || brandName

  return (
    <div className="stage" style={stage}>
      {blocked ? (
        <p className="blocked">This screen is no longer available.</p>
      ) : (
        <>
          <div className="split">
            {/* ---------- Featured blend ---------- */}
            <section className="hero" aria-label={label("featured")}>
              <svg className="rings" viewBox="0 0 620 620" aria-hidden="true">
                <g fill="none" stroke="var(--accent-35)" strokeWidth="3">
                  <circle cx="310" cy="310" r="110" />
                  <circle cx="310" cy="310" r="180" opacity="0.75" />
                  <circle cx="310" cy="310" r="250" opacity="0.5" />
                  <circle cx="310" cy="310" r="310" opacity="0.3" />
                </g>
              </svg>
              <div className="hero-top">
                <span className="eyebrow">{featured ? label("featured") : heading}</span>
                <span className={`pill ${online ? "on" : "off"}`}>
                  <span className="pill-dot" aria-hidden="true" />
                  {online ? label("live") : label("offline")}
                </span>
              </div>

              <div className="hero-main">
                <h1 className="hero-name">{featured ? featured.name : brandName}</h1>
                {featured?.note && <p className="hero-note">{featured.note}</p>}
              </div>

              <div className="hero-bottom">
                {featured && settings.showFlavourPrices && <span className="hero-price">{featured.listPrice !== null && <s style={{ opacity: 0.55, marginRight: "0.4em", fontSize: "0.7em" }}>{formatPrice(featured.listPrice, currency)}</s>}{formatPrice(featured.price, currency)}</span>}
                <span className="hero-cta">{label("flavoursSubtitle")}</span>
              </div>
            </section>

            {/* ---------- Live orders ---------- */}
            <section className="orders" aria-label={label("liveOrdersTitle")}>
              <header className="orders-head">
                <h2>{label("liveOrdersTitle")}</h2>
                {settings.showClock && (
                  <span className="clock">
                    {clock ? clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--"}
                  </span>
                )}
              </header>

              {orders.length === 0 ? (
                <p className="empty">{label("ordersEmpty")}</p>
              ) : (
                <ul className="list">
                  {orders.map((o: ShishaDisplayOrder, i) => {
                    const mins = minutesSince(o.since, nowMs)
                    const title = o.table ?? `#${i + 1}`
                    const detail = [o.flavour, o.firstName].filter(Boolean).join(" · ")
                    return (
                      <li key={o.id} className="row">
                        <div className="row-text">
                          <span className="row-title">{title}</span>
                          {detail && <span className="row-detail">{detail}</span>}
                        </div>
                        <div className="row-status" style={{ "--sc": STATUS_COLOR[o.status] } as CSSProperties}>
                          <span className="status">
                            <span className="status-dot" aria-hidden="true" />
                            {label(STATUS_LABEL[o.status])}
                          </span>
                          {mounted && <span className="since">{mins < 1 ? "just now" : `${mins} min${o.status === "served" ? " ago" : ""}`}</span>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          {settings.showTicker && (
            <div className="ticker" aria-hidden="true">
              <div className="ticker-track">
                {[0, 1].map((copy) => (
                  <div className="ticker-set" key={copy}>
                    {tickerItems.map((item, i) => (
                      <span className="ticker-item" key={`${copy}-${i}`}>
                        {item}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <style jsx>{`
        .stage {
          position: fixed;
          inset: 0;
          display: flex;
          flex-direction: column;
          background: var(--bg);
          color: var(--fg);
          font-family: Inter, -apple-system, sans-serif;
          overflow: hidden;
        }
        .split {
          flex: 1;
          min-height: 0;
          display: flex;
        }
        .hero {
          position: relative;
          flex: 1.45;
          min-width: 0;
          box-sizing: border-box;
          padding: 5vh 4vw;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: var(--card);
          overflow: hidden;
        }
        .rings {
          position: absolute;
          right: -9vw;
          top: 14vh;
          width: 34vw;
          height: 34vw;
          max-height: 80vh;
          pointer-events: none;
        }
        .hero-top {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2vw;
        }
        .eyebrow {
          font-size: clamp(0.9rem, 1.35vw, 1.4rem);
          font-weight: 600;
          letter-spacing: 0.32em;
          text-transform: uppercase;
          color: var(--accent);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .pill {
          flex: none;
          display: inline-flex;
          align-items: center;
          gap: 0.6vw;
          padding: 0.7vh 1.2vw;
          border-radius: 999px;
          border: 1px solid var(--fg-28);
          font-size: clamp(0.8rem, 1.2vw, 1.1rem);
          font-weight: 500;
          color: var(--fg-70);
        }
        .pill-dot {
          width: 0.9vh;
          height: 0.9vh;
          border-radius: 50%;
          background: var(--c-available);
        }
        .pill.off .pill-dot {
          background: var(--c-refill);
        }
        .hero-main {
          position: relative;
        }
        .hero-name {
          margin: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(3rem, 9.6vw, 11rem);
          font-weight: 700;
          line-height: 0.95;
          letter-spacing: -0.01em;
          overflow-wrap: anywhere;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .hero-note {
          margin: 3vh 0 0;
          max-width: 34ch;
          font-size: clamp(1.1rem, 2vw, 2.2rem);
          line-height: 1.35;
          color: var(--fg-70);
        }
        .hero-bottom {
          position: relative;
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 2vh 2.4vw;
        }
        .hero-price {
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(2.4rem, 5vw, 5.4rem);
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          color: var(--accent);
          line-height: 1;
        }
        .hero-cta {
          padding: 1.2vh 1.6vw;
          border-radius: 999px;
          border: 2px solid var(--accent-35);
          font-size: clamp(0.95rem, 1.5vw, 1.6rem);
          color: var(--fg);
        }
        .orders {
          flex: 1;
          min-width: 0;
          box-sizing: border-box;
          padding: 5vh 3.2vw;
          display: flex;
          flex-direction: column;
          gap: 2.4vh;
        }
        .orders-head {
          flex: none;
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 1.5vw;
        }
        .orders-head h2 {
          margin: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(1.8rem, 3.6vw, 4rem);
          font-weight: 700;
        }
        .clock {
          font-size: clamp(1.4rem, 2.8vw, 3rem);
          font-weight: 300;
          font-variant-numeric: tabular-nums;
          color: var(--fg-70);
        }
        .list {
          flex: 1;
          min-height: 0;
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 1.4vh;
        }
        .row {
          flex: 1 1 0;
          min-height: 0;
          max-height: 12vh;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1.5vw;
          padding: 0 1.6vw;
          border-radius: 1.6vh;
          background: var(--card);
          border: 1px solid var(--fg-28);
        }
        .row-text {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 0.4vh;
        }
        .row-title {
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(1.2rem, 2.2vw, 2.4rem);
          font-weight: 700;
          line-height: 1.05;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .row-detail {
          font-size: clamp(0.85rem, 1.35vw, 1.4rem);
          color: var(--fg-70);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .row-status {
          flex: none;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 0.4vh;
        }
        .status {
          display: inline-flex;
          align-items: center;
          gap: 0.6vw;
          padding: 0.7vh 1.2vw;
          border-radius: 999px;
          border: 2px solid var(--sc);
          font-size: clamp(0.85rem, 1.3vw, 1.35rem);
          font-weight: 600;
          white-space: nowrap;
        }
        .status-dot {
          width: 1.1vh;
          height: 1.1vh;
          border-radius: 50%;
          background: var(--sc);
        }
        .since {
          font-size: clamp(0.75rem, 1.05vw, 1.1rem);
          color: var(--fg-55);
          font-variant-numeric: tabular-nums;
        }
        .empty {
          margin: auto 0;
          font-size: clamp(1.1rem, 2vw, 2rem);
          color: var(--fg-70);
        }
        .ticker {
          flex: none;
          overflow: hidden;
          background: var(--card);
          border-top: 2px solid var(--accent-35);
          padding: 2.2vh 0;
        }
        .ticker-track {
          display: flex;
          width: max-content;
          animation: ticker var(--ticker-s, 30s) linear infinite;
        }
        .ticker-set {
          display: flex;
          flex: none;
        }
        .ticker-item {
          flex: none;
          padding: 0 3vw;
          font-size: clamp(1rem, 1.7vw, 1.8rem);
          font-weight: 600;
          white-space: nowrap;
        }
        .ticker-item::after {
          content: "•";
          margin-left: 3vw;
          color: var(--accent);
        }
        @keyframes ticker {
          from {
            transform: translateX(0);
          }
          to {
            transform: translateX(-50%);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .ticker-track {
            animation: none;
          }
        }
        .blocked {
          margin: auto;
          font-size: clamp(1.2rem, 2.4vw, 2.2rem);
          color: var(--fg-70);
        }
      `}</style>
    </div>
  )
}
