"use client"

// app/display/[slug]/shisha/ShishaFlavoursView.tsx
/**
 * "Available flavours" screen for the Shisha TV. Same idea as the Menu slide
 * on the queue display: a full screen that joins the rotation when the owner
 * switches it on (Shisha > TV display > Available Flavours screen).
 *
 * ShishaDisplayScreen owns data, polling, theme and the rotation timer; this
 * file only draws. A TV can't be scrolled, so a long list is split into pages
 * that share the screen's time evenly. Heading and sub-heading are the
 * owner's wording (labels.flavoursTitle / flavoursSubtitle).
 */

import { useEffect, useState } from "react"
import type { CSSProperties } from "react"

import type { ShishaDisplayLabelKey } from "@/app/admin/shisha/shisha-display-types"
import type { ShishaDisplayData, ShishaDisplayFailure } from "./actions"
import { formatPrice } from "./shisha-display-shared"

const PER_PAGE = 18
const MIN_PAGE_SECONDS = 4

export function ShishaFlavoursView({
  data,
  online,
  blocked,
  label,
  stage,
  seconds,
  brandName,
}: {
  data: ShishaDisplayData
  online: boolean
  blocked: ShishaDisplayFailure | null
  label: (key: ShishaDisplayLabelKey) => string
  stage: CSSProperties
  /** How long this screen stays up; pages split it evenly. */
  seconds: number
  brandName: string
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
  const cols = shown.length <= 4 ? 2 : shown.length <= 12 ? 3 : 4
  const rows = Math.ceil(shown.length / cols)
  const showPrices = settings.showFlavourPrices

  return (
    <div className="stage" style={{ ...stage, "--fcols": cols, "--frows": rows } as CSSProperties}>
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
        <span className={`pill ${online ? "on" : "off"}`}>
          <span className="pill-dot" aria-hidden="true" />
          {online ? label("live") : label("offline")}
        </span>
      </header>

      {blocked ? (
        <p className="blocked">This screen is no longer available.</p>
      ) : (
        <main className="body">
          <div className="titles">
            <h2>{label("flavoursTitle")}</h2>
            <p>{label("flavoursSubtitle")}</p>
          </div>
          <ul className="grid">
            {shown.map((m) => (
              <li key={m.id} className="item">
                <span className="name">{m.name}</span>
                {showPrices && <span className="price">{formatPrice(m.price, currency)}</span>}
              </li>
            ))}
          </ul>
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
          padding: 4vh 4vw;
          gap: 3vh;
          background: var(--bg);
          color: var(--fg);
          font-family: Inter, -apple-system, sans-serif;
          overflow: hidden;
        }
        .head {
          display: flex;
          align-items: center;
          justify-content: space-between;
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
          gap: 3vh;
        }
        .titles {
          text-align: center;
          flex: none;
        }
        .titles h2 {
          margin: 0;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(2.2rem, 5vw, 4.6rem);
          font-weight: 700;
          color: var(--accent);
        }
        .titles p {
          margin: 0.8vh 0 0;
          font-size: clamp(1rem, 1.8vw, 1.7rem);
          color: var(--fg-70);
        }
        .grid {
          flex: 1;
          min-height: 0;
          list-style: none;
          margin: 0;
          padding: 0;
          display: grid;
          grid-template-columns: repeat(var(--fcols), 1fr);
          grid-template-rows: repeat(var(--frows), 1fr);
          gap: 1.6vh 1.6vw;
          max-height: 68vh;
        }
        .item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 0.6vh;
          padding: 1vh 1vw;
          border-radius: 1.6vh;
          background: var(--card);
          border: 1px solid var(--fg-28);
          text-align: center;
          min-width: 0;
        }
        .name {
          max-width: 100%;
          font-family: "Bricolage Grotesque", sans-serif;
          font-size: clamp(1.1rem, 2.4vw, 2.4rem);
          font-weight: 600;
          overflow-wrap: anywhere;
        }
        .price {
          font-size: clamp(0.9rem, 1.6vw, 1.6rem);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: var(--secondary);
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
