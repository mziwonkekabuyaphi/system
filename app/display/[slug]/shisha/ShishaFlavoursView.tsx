"use client"

// app/display/[slug]/shisha/ShishaFlavoursView.tsx
/**
 * "Menu board" screen for the Shisha TV (Settings > Shisha settings > TV display > Screens > Menu board).
 * Your available flavours and prices set out like a printed menu: columns with a rule on top,
 * each line a flavour name and its price. It is the same screen that used to be called
 * "Available flavours": the switch, the price toggle, the timing and the heading/sub-heading
 * wording (labels.flavoursTitle / flavoursSubtitle) all carry over.
 *
 * ShishaDisplayScreen owns data, polling, theme and the rotation timer; this file only draws.
 * A TV can't be scrolled, so a long list is split into pages that share the screen's time evenly.
 */

import { useEffect, useState } from "react"
import type { CSSProperties } from "react"

import type { ShishaDisplayLabelKey } from "@/app/admin/shisha/shisha-display-types"
import type { ShishaDisplayData, ShishaDisplayFailure } from "./actions"
import { formatPrice } from "./shisha-display-shared"

/** 3 columns x 6 lines. */
const PER_PAGE = 18
const MIN_PAGE_SECONDS = 4

/** Columns for one page: few flavours read best in one column, many in three. */
const columnCount = (n: number) => (n <= 5 ? 1 : n <= 12 ? 2 : 3)

export function ShishaFlavoursView({
  data,
  online,
  blocked,
  label,
  stage,
  seconds,
  brandName,
  nowMs,
  mounted,
}: {
  data: ShishaDisplayData
  online: boolean
  blocked: ShishaDisplayFailure | null
  label: (key: ShishaDisplayLabelKey) => string
  stage: CSSProperties
  /** How long this screen stays up; pages split it evenly. */
  seconds: number
  brandName: string
  nowMs: number
  mounted: boolean
}) {
  const { menu, currency, settings, branding } = data
  const pageCount = Math.max(1, Math.min(Math.ceil(menu.length / PER_PAGE), Math.floor(seconds / MIN_PAGE_SECONDS) || 1))
  const perPage = Math.ceil(menu.length / pageCount)
  const [page, setPage] = useState(0)

  useEffect(() => {
    if (pageCount < 2) return
    const id = setInterval(() => setPage((p) => (p + 1) % pageCount), (seconds * 1000) / pageCount)
    return () => clearInterval(id)
  }, [pageCount, seconds])

  const shown = menu.slice((page % pageCount) * perPage, (page % pageCount) * perPage + perPage)
  const cols = columnCount(shown.length)
  const rows = Math.ceil(shown.length / cols)
  // Flavours run down each column in turn (A-Z reads top to bottom, like a printed menu).
  const columns = Array.from({ length: cols }, (_, c) => shown.slice(c * rows, c * rows + rows)).filter((c) => c.length > 0)
  const showPrices = settings.showFlavourPrices
  const clock = mounted ? new Date(nowMs) : null

  return (
    <div className="stage" style={{ ...stage, "--fcols": columns.length, "--frows": rows } as CSSProperties}>
      <header className="head">
        <div className="brand">
          {branding.logoUrl ? (
            <span className="logo">
              {/* eslint-disable-next-line @next/next/no-img-element -- external Storage URL */}
              <img src={branding.logoUrl} alt="" />
            </span>
          ) : (
            <span className="monogram" aria-hidden="true">
              {brandName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="brand-text">
            <h1>{brandName}</h1>
          </div>
        </div>
        <div className="head-right">
          {settings.showClock && (
            <span className="clock">{clock ? clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--"}</span>
          )}
          <span className={`pill ${online ? "on" : "off"}`}>
            <span className="pill-dot" aria-hidden="true" />
            {online ? label("live") : label("offline")}
          </span>
        </div>
      </header>

      {blocked ? (
        <p className="blocked">This screen is no longer available.</p>
      ) : (
        <main className="body">
          <div className="titles">
            <h2>{label("flavoursTitle")}</h2>
            <p>{label("flavoursSubtitle")}</p>
          </div>
          <div className="cols">
            {columns.map((col, ci) => (
              <ul key={ci} className="col">
                {col.map((m) => (
                  <li key={m.id} className="item">
                    <span className="name">{m.name}</span>
                    {showPrices && (
                      <span className="price">
                        {m.listPrice !== null && <s style={{ opacity: 0.55, marginRight: "0.4em", fontWeight: 400 }}>{formatPrice(m.listPrice, currency)}</s>}
                        {formatPrice(m.price, currency)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ))}
          </div>
          {pageCount > 1 && (
            <div className="dots" aria-hidden="true">
              {Array.from({ length: pageCount }, (_, i) => (
                <span key={i} className={i === page % pageCount ? "dot on" : "dot"} />
              ))}
            </div>
          )}
        </main>
      )}

      <style jsx>{`
        .stage {
          position: fixed;
          inset: 0;
          display: flex;
          flex-direction: column;
          padding: 4.5vh 5vw;
          gap: 3.5vh;
          background: var(--bg);
          color: var(--fg);
          font-family: Inter, -apple-system, sans-serif;
          overflow: hidden;
        }
        .head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2vw;
          flex: none;
        }
        .brand {
          display: flex;
          align-items: center;
          gap: 1.4vw;
          min-width: 0;
        }
        .logo,
        .monogram {
          flex: none;
          width: 8vh;
          height: 8vh;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 1.6vh;
          overflow: hidden;
        }
        .logo img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
        .monogram {
          background: var(--accent-14);
          color: var(--accent);
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: 4vh;
          font-weight: 700;
        }
        .brand-text h1 {
          margin: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(1.6rem, 3vw, 2.8rem);
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .head-right {
          flex: none;
          display: flex;
          align-items: center;
          gap: 2vw;
        }
        .clock {
          font-size: clamp(1.4rem, 3vw, 3.2rem);
          font-weight: 300;
          font-variant-numeric: tabular-nums;
          color: var(--fg-70);
        }
        .pill {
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
        .body {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          gap: 4vh;
        }
        .titles {
          flex: none;
        }
        .titles h2 {
          margin: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(2.4rem, 5.4vw, 5.6rem);
          font-weight: 700;
          line-height: 1;
          color: var(--accent);
        }
        .titles p {
          margin: 1.2vh 0 0;
          font-size: clamp(1rem, 1.8vw, 1.9rem);
          letter-spacing: 0.04em;
          color: var(--fg-70);
        }
        .cols {
          flex: 1;
          min-height: 0;
          display: grid;
          grid-template-columns: repeat(var(--fcols), minmax(0, 1fr));
          gap: 0 4.5vw;
          align-content: start;
          /* One column reads better narrow than stretched across a wide TV. */
          max-width: calc(var(--fcols) * 44vw + (var(--fcols) - 1) * 4.5vw);
          width: 100%;
        }
        .col {
          list-style: none;
          margin: 0;
          padding: 0;
          min-width: 0;
          border-top: 3px solid var(--accent);
          display: grid;
          grid-template-rows: repeat(var(--frows), minmax(0, min(12vh, calc(56vh / var(--frows)))));
        }
        .item {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 2vw;
          min-width: 0;
          align-self: center;
          height: 100%;
          border-bottom: 1px solid var(--fg-28);
          box-sizing: border-box;
        }
        .name {
          align-self: center;
          min-width: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(1.3rem, 2.7vw, 3rem);
          font-weight: 600;
          line-height: 1.1;
          overflow-wrap: anywhere;
        }
        .price {
          flex: none;
          align-self: center;
          font-size: clamp(1.1rem, 2.2vw, 2.4rem);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: var(--accent);
          white-space: nowrap;
        }
        .dots {
          display: flex;
          justify-content: center;
          gap: 0.8vw;
          flex: none;
        }
        .dot {
          width: 1.1vh;
          height: 1.1vh;
          border-radius: 50%;
          background: var(--fg-28);
        }
        .dot.on {
          background: var(--accent);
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
