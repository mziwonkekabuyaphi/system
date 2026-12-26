"use client"

// app/display/[slug]/lounge/LoungeDoorView.tsx
/**
 * The Door welcome: greeting, how full the lounge is, tonight's hours and the house rules. Pure drawing, like
 * the Floor view. The headcount, hours and rules only exist in the data when the owner shows them, so there
 * is nothing to hide here: a missing piece simply doesn't draw.
 */

import type { LoungeDisplayData } from "./actions"
import { U, clockText, dateText } from "./lounge-display-shared"

const R = 130
const C = 2 * Math.PI * R

export function LoungeDoorView({ data, nowMs, mounted, brandName }: { data: LoungeDisplayData; nowMs: number; mounted: boolean; brandName: string }) {
  const door = data.door
  const inside = data.inside
  const full = inside?.capacity != null && inside.count >= inside.capacity
  const left = inside?.capacity != null ? Math.max(inside.capacity - inside.count, 0) : null
  const frac = inside?.capacity ? Math.min(1, inside.count / inside.capacity) : 0
  const card = { boxSizing: "border-box" as const, padding: `${U(28)} ${U(32)}`, borderRadius: U(24), background: "var(--card)", border: "1px solid var(--fg-10)", display: "flex", flexDirection: "column" as const, gap: U(18) }
  const eyebrow = { margin: 0, fontSize: U(20), letterSpacing: "0.14em", textTransform: "uppercase" as const, color: "var(--fg-55)", fontWeight: 600 }

  return (
    <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: `${U(72)} ${U(96)}`, display: "flex", gap: U(96), overflow: "hidden" }}>
      {/* left: welcome + headcount */}
      <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: U(24) }}>
          <span style={{ fontSize: U(20), letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--accent)", fontWeight: 600 }}>Members only {"\u00b7"} {door?.minAge ?? 18}+</span>
          <h1 style={{ margin: 0, fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: U(104), lineHeight: 1.04 }}>
            Welcome to<br />{brandName}
          </h1>
          <p style={{ margin: 0, fontSize: U(30), lineHeight: 1.4, color: "var(--fg-70)", maxWidth: U(760) }}>
            Have your Member ID ready. Our host will scan it at the door and show you to your {data.labels.pod.toLowerCase()}.
          </p>
        </div>

        {inside && (
          <div style={{ display: "flex", alignItems: "center", gap: U(56) }}>
            <div style={{ position: "relative", width: U(300), height: U(300), flex: "none" }}>
              <svg viewBox="0 0 300 300" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden="true">
                <circle cx="150" cy="150" r={R} fill="none" stroke="var(--track)" strokeWidth="18" />
                {frac > 0 && (
                  <circle cx="150" cy="150" r={R} fill="none" stroke={full ? "var(--c-over)" : "var(--accent)"} strokeWidth="18" strokeLinecap="round" strokeDasharray={`${(frac * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 150 150)" />
                )}
              </svg>
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: U(104), fontWeight: 700, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{inside.count}</span>
                <span style={{ fontSize: U(22), color: "var(--fg-55)" }}>{inside.capacity !== null ? `of ${inside.capacity} inside` : "inside"}</span>
              </div>
            </div>
            {inside.capacity !== null && (
              <div style={{ display: "flex", flexDirection: "column", gap: U(16) }}>
                <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: U(12), padding: `${U(12)} ${U(22)}`, borderRadius: 999, background: full ? "var(--c-over-bg)" : "var(--c-free-bg)", color: full ? "var(--c-over)" : "var(--c-free)", fontSize: U(24), fontWeight: 600 }}>
                  <span style={{ width: U(12), height: U(12), borderRadius: "50%", background: "currentColor" }} />
                  {full ? "We're full" : "Space available"}
                </div>
                {!full && left !== null && <span style={{ fontSize: U(26), color: "var(--fg-70)" }}>{left} {left === 1 ? "place" : "places"} left</span>}
              </div>
            )}
          </div>
        )}
      </div>

      {/* right: info cards */}
      <div style={{ flex: "none", width: U(640), display: "flex", flexDirection: "column", gap: U(28) }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span suppressHydrationWarning style={{ fontSize: U(20), color: "var(--fg-55)" }}>{mounted ? dateText(nowMs, data.timezone) : ""}</span>
          {data.settings.showClock && (
            <span suppressHydrationWarning style={{ fontSize: U(56), fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{mounted ? clockText(nowMs, data.timezone) : ""}</span>
          )}
        </div>

        {door && (
          <section style={card}>
            <h2 style={eyebrow}>Tonight</h2>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: U(28) }}>
              <span style={{ color: "var(--fg-70)" }}>{door.openToday ? "Open" : "Today"}</span>
              <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{door.openToday ?? "Closed"}</span>
            </div>
            {door.lastCall && (
              <>
                <div style={{ height: 1, background: "var(--fg-10)" }} />
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: U(28) }}>
                  <span style={{ color: "var(--fg-70)" }}>Last call</span>
                  <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{door.lastCall}</span>
                </div>
              </>
            )}
          </section>
        )}

        {door && door.rules.length > 0 && (
          <section style={card}>
            <h2 style={eyebrow}>House rules</h2>
            {door.rules.map((r) => (
              <div key={r} style={{ display: "flex", gap: U(16), alignItems: "flex-start", fontSize: U(24), lineHeight: 1.35 }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: U(26), height: U(26), flex: "none", marginTop: U(4) }}>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                <span>{r}</span>
              </div>
            ))}
          </section>
        )}

        <section style={{ ...card, flexDirection: "row", alignItems: "center", gap: U(24), padding: `${U(24)} ${U(32)}`, background: "var(--accent-10)", border: "1px solid var(--accent-28)" }}>
          <svg viewBox="0 0 72 72" fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: U(72), height: U(72), flex: "none" }}>
            <path d="M8 24V12a4 4 0 0 1 4-4h12M48 8h12a4 4 0 0 1 4 4v12M64 48v12a4 4 0 0 1-4 4H48M24 64H12a4 4 0 0 1-4-4V48" />
            <path d="M22 36h28" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column", gap: U(4) }}>
            <span style={{ fontSize: U(26), fontWeight: 600 }}>Show your Member ID</span>
            <span style={{ fontSize: U(20), color: "var(--fg-70)" }}>The QR code in your WhatsApp ticket</span>
          </div>
        </section>
      </div>
    </div>
  )
}
