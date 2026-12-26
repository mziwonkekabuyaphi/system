"use client"

// app/display/[slug]/lounge/LoungeFloorView.tsx
/**
 * The Floor board: every pod as a card with a countdown ring, grouped by zone. Pure drawing: the parent
 * (LoungeDisplayScreen) owns polling, the clock and the theme and passes ready-made values and CSS variables.
 * Everything is sized in design pixels through U(), and the card size is searched so all pods fit one screen.
 */

import { useMemo } from "react"

import { TICKER_DEFAULT } from "@/app/admin/lounge/lounge-display-types"
import type { LoungeDisplayData } from "./actions"
import {
  STATE_LABEL,
  STATE_ORDER,
  STAGE_W,
  U,
  cardText,
  clockText,
  groupByZone,
  pickPodLayout,
  podView,
  type PodState,
} from "./lounge-display-shared"

const RING_R = 58
const RING_C = 2 * Math.PI * RING_R

export function LoungeFloorView({
  data,
  nowMs,
  mounted,
  online,
  brandName,
}: {
  data: LoungeDisplayData
  nowMs: number
  mounted: boolean
  online: boolean
  brandName: string
}) {
  const { settings } = data
  const views = useMemo(() => data.pods.map((p) => podView(p, nowMs, data.warnMinutes)), [data.pods, data.warnMinutes, nowMs])
  const groups = useMemo(() => groupByZone(views, data.zones, data.labels.pod), [views, data.zones, data.labels.pod])

  const counts = useMemo(() => {
    const c: Record<PodState, number> = { active: 0, warn: 0, over: 0, free: 0, cleaning: 0, off: 0 }
    for (const v of views) c[v.state] += 1
    return c
  }, [views])
  const chips = STATE_ORDER.filter((k) => (k === "free" ? settings.showFreePods : counts[k] > 0 || k === "active"))

  // Stage height left for the zones: 1080 less padding, header, stats strip, footer and the gaps between them.
  const availH = 732 + (settings.showTicker ? 0 : 70)
  const layout = pickPodLayout(groups.map((g) => g.views.length), availH)
  const k = layout.scale
  const compact = k < 0.72

  return (
    <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: `${U(36)} ${U(64)}`, display: "flex", flexDirection: "column", gap: U(22), overflow: "hidden" }}>
      {/* header */}
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: U(80), flex: "none" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: U(2), minWidth: 0 }}>
          <h1 style={{ margin: 0, fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: U(44), lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{brandName}</h1>
          <span style={{ fontSize: U(15), letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--fg-55)" }}>Floor status</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: U(32) }}>
          {data.inside && (
            <div style={{ display: "flex", flexDirection: "column", gap: U(8), width: U(230) }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: U(15), color: "var(--fg-55)" }}>Inside now</span>
                <span style={{ fontSize: U(22), fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {data.inside.count}
                  {data.inside.capacity !== null && <span style={{ fontSize: U(15), color: "var(--fg-55)", fontWeight: 400 }}> of {data.inside.capacity}</span>}
                </span>
              </div>
              {data.inside.capacity !== null && (
                <div style={{ height: U(8), borderRadius: U(4), background: "var(--track)", overflow: "hidden" }}>
                  <div style={{ width: `${Math.min(100, (data.inside.count / data.inside.capacity) * 100)}%`, height: "100%", background: "var(--accent)", borderRadius: U(4) }} />
                </div>
              )}
            </div>
          )}
          {settings.showClock && (
            <div suppressHydrationWarning style={{ fontSize: U(52), fontWeight: 600, letterSpacing: "0.02em", fontVariantNumeric: "tabular-nums" }}>
              {mounted ? clockText(nowMs, data.timezone) : ""}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: U(10), padding: `${U(10)} ${U(18)}`, borderRadius: 999, background: online ? "var(--c-free-bg)" : "var(--c-warn-bg)", color: online ? "var(--c-free)" : "var(--c-warn)", fontSize: U(18), fontWeight: 600 }}>
            <span style={{ width: U(10), height: U(10), borderRadius: "50%", background: "currentColor" }} />
            {online ? "Live" : "Reconnecting\u2026"}
          </div>
        </div>
      </header>

      {/* stats */}
      <section style={{ display: "flex", gap: U(16), height: U(60), flex: "none" }}>
        {chips.map((key) => (
          <div key={key} style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: U(14), padding: `0 ${U(20)}`, borderRadius: U(14), background: "var(--card)", border: "1px solid var(--fg-10)" }}>
            <span style={{ width: U(14), height: U(14), borderRadius: "50%", background: `var(--c-${key})`, flex: "none" }} />
            <span style={{ fontSize: U(30), fontWeight: 700, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{counts[key]}</span>
            <span style={{ fontSize: U(17), color: "var(--fg-70)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{STATE_LABEL[key]}</span>
          </div>
        ))}
      </section>

      {/* zones */}
      <section style={{ display: "flex", flexWrap: "wrap", gap: `${U(20)} ${U(20)}`, alignItems: "flex-start", alignContent: "flex-start", width: U(STAGE_W + 4), flex: "none" }}>
        {groups.length === 0 && (
          <p style={{ margin: 0, fontSize: U(26), color: "var(--fg-70)" }}>No {data.labels.pod.toLowerCase()}s set up yet.</p>
        )}
        {groups.map((g) => {
          const cols = Math.max(1, Math.floor((STAGE_W + 20) / (layout.cardW + 20)))
          const across = Math.min(cols, g.views.length)
          return (
            <div key={g.key} style={{ display: "flex", flexDirection: "column", gap: U(10), width: U(across * (layout.cardW + 20) - 20) }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: U(12), height: U(26), overflow: "hidden" }}>
                <h2 style={{ margin: 0, fontSize: U(22), fontWeight: 600, whiteSpace: "nowrap" }}>{g.title}</h2>
                <span style={{ fontSize: U(15), color: "var(--fg-55)", whiteSpace: "nowrap" }}>{g.note}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${across}, ${U(layout.cardW)})`, gap: U(20) }}>
                {g.views.map((v) => {
                  const t = cardText(v)
                  const hot = v.state === "warn" || v.state === "over"
                  const pulse = hot && settings.flashWhenNearlyUp
                  const ring = 132 * k
                  return (
                    <div
                      key={v.pod.id}
                      className={pulse ? "lt-pulse" : undefined}
                      style={{
                        boxSizing: "border-box", height: U(layout.cardH), borderRadius: U(22 * k), background: "var(--card)",
                        border: `2px solid ${hot ? `var(--c-${v.state})` : v.state === "cleaning" ? "var(--c-cleaning-45)" : "var(--fg-10)"}`,
                        padding: U(18 * k), display: "flex", flexDirection: "column", justifyContent: "space-between", minWidth: 0,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: U(8 * k) }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: U(8 * k), minWidth: 0 }}>
                          <span style={{ fontSize: U(28 * k), fontWeight: 700, lineHeight: 1 }}>{v.pod.code}</span>
                          {!compact && <span style={{ fontSize: U(14 * k), color: "var(--fg-55)", whiteSpace: "nowrap" }}>{v.pod.seats} seats</span>}
                        </div>
                        <span style={{ fontSize: U(13 * Math.max(k, 0.8)), fontWeight: 600, padding: `${U(5 * k)} ${U(10 * k)}`, borderRadius: 999, color: `var(--c-${v.state})`, background: `var(--c-${v.state}-bg)`, whiteSpace: "nowrap" }}>
                          {STATE_LABEL[v.state]}
                        </span>
                      </div>
                      <div style={{ position: "relative", width: U(ring), height: U(ring), alignSelf: "center" }}>
                        <svg viewBox="0 0 132 132" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden="true">
                          <circle cx="66" cy="66" r={RING_R} fill="none" stroke="var(--track)" strokeWidth="10" />
                          {v.frac > 0 && (
                            <circle
                              cx="66" cy="66" r={RING_R} fill="none" stroke={`var(--c-${v.state})`} strokeWidth="10" strokeLinecap="round"
                              strokeDasharray={`${(v.frac * RING_C).toFixed(1)} ${RING_C.toFixed(1)}`}
                              opacity={v.state === "free" || v.state === "cleaning" ? 0.35 : 1}
                              transform="rotate(-90 66 66)"
                            />
                          )}
                        </svg>
                        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: U(2 * k) }}>
                          <span style={{ fontSize: U((t.big.length > 5 ? 23 : 28) * k), fontWeight: 700, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: v.state === "over" ? "var(--c-over-text)" : "var(--fg)" }}>{t.big}</span>
                          <span style={{ fontSize: U(14 * k), color: "var(--fg-55)" }}>{t.small}</span>
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: U(3 * k), textAlign: "center", minWidth: 0 }}>
                        <span style={{ fontSize: U(20 * k), fontWeight: 600, lineHeight: 1.2, maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.line1}</span>
                        {!compact && <span style={{ fontSize: U(15 * k), color: "var(--fg-55)", minHeight: U(18 * k) }}>{t.line2}</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </section>

      {/* ticker */}
      {settings.showTicker && (
        <footer style={{ marginTop: "auto", height: U(48), flex: "none", display: "flex", alignItems: "center", gap: U(14), padding: `0 ${U(24)}`, borderRadius: U(14), background: "var(--accent-10)", border: "1px solid var(--accent-28)", fontSize: U(19), overflow: "hidden", whiteSpace: "nowrap" }}>
          <span style={{ width: U(10), height: U(10), borderRadius: "50%", background: "var(--accent)", flex: "none" }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{settings.tickerText ?? TICKER_DEFAULT}</span>
        </footer>
      )}
    </div>
  )
}
