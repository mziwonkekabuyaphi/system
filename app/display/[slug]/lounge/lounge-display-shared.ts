// app/display/[slug]/lounge/lounge-display-shared.ts
//
// Pure helpers shared by the Lounge TV views: pod status from the stored session times, the words and
// numbers on each card, and the layout search that fits every pod on one screen (a TV can't scroll).

import type { LoungeDisplayPod, LoungeDisplayZone } from "./actions"

export type PodState = "active" | "warn" | "over" | "free" | "cleaning" | "off"

/** Status colours are fixed on purpose: they carry meaning at a glance, so the brand never recolours them. */
export const STATUS_BASE: Record<PodState, string> = {
  active: "#6BB3FF",
  warn: "#F2B84B",
  over: "#FF7A6B",
  free: "#5FD79B",
  cleaning: "#BFA3FF",
  off: "#9A9186",
}

export const STATE_LABEL: Record<PodState, string> = {
  active: "In session",
  warn: "Nearly up",
  over: "Over time",
  free: "Free",
  cleaning: "Cleaning",
  off: "Out of service",
}

export const STATE_ORDER: PodState[] = ["active", "warn", "over", "free", "cleaning", "off"]

export interface PodView {
  pod: LoungeDisplayPod
  state: PodState
  /** Milliseconds left (negative = over). null when there is no session. */
  msLeft: number | null
  /** 0-1 of the ring that is still full. */
  frac: number
}

export function podView(pod: LoungeDisplayPod, nowMs: number, warnMinutes: number): PodView {
  const s = pod.session
  if (!s) {
    const state: PodState = pod.status === "cleaning" ? "cleaning" : pod.status === "out_of_service" ? "off" : "free"
    return { pod, state, msLeft: null, frac: state === "off" ? 0 : 1 }
  }
  const end = Date.parse(s.endsAt)
  const total = Math.max(end - Date.parse(s.startedAt), 60_000)
  const msLeft = end - nowMs
  const state: PodState = msLeft < 0 ? "over" : warnMinutes > 0 && msLeft <= warnMinutes * 60_000 ? "warn" : "active"
  return { pod, state, msLeft, frac: state === "over" ? 1 : Math.min(1, Math.max(0, msLeft / total)) }
}

/** "1h 12m" / "48m" / "<1m". */
export function leftText(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return "<1m"
  const h = Math.floor(m / 60)
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`
}

export interface CardText { big: string; small: string; line1: string; line2: string }

export function cardText(v: PodView): CardText {
  const s = v.pod.session
  switch (v.state) {
    case "free": return { big: "Free", small: "ready", line1: "Ready for guests", line2: `${v.pod.seats} seats` }
    case "cleaning": return { big: "Clean", small: "needed", line1: "Needs sanitising", line2: `${v.pod.seats} seats` }
    case "off": return { big: "Off", small: "service", line1: "Out of service", line2: `${v.pod.seats} seats` }
    default: {
      const over = v.state === "over"
      const ms = v.msLeft ?? 0
      const guests = s?.partySize ? `${s.partySize} ${s.partySize === 1 ? "guest" : "guests"}` : ""
      return {
        big: over ? `+${Math.max(1, Math.floor(-ms / 60_000))}m` : leftText(ms),
        small: over ? "over" : "left",
        line1: s?.name ?? s?.memberNo ?? STATE_LABEL[v.state],
        line2: [s?.name ? s.memberNo : null, guests].filter(Boolean).join(" \u00b7 "),
      }
    }
  }
}

export interface ZoneGroup { key: string; title: string; note: string; views: PodView[] }

/** Zones with at least one pod, then any pod that has no zone. */
export function groupByZone(views: PodView[], zones: LoungeDisplayZone[], podLabel: string): ZoneGroup[] {
  const groups: ZoneGroup[] = []
  for (const z of zones) {
    const zv = views.filter((v) => v.pod.zoneId === z.id)
    if (zv.length === 0) continue
    const running = zv.filter((v) => v.pod.session).length
    groups.push({ key: z.id, title: z.name, note: `${z.smoking ? "Smoking" : "Non-smoking"}${z.sessionLimit ? ` \u00b7 ${running} of ${z.sessionLimit} sessions` : ""}`, views: zv })
  }
  const loose = views.filter((v) => !v.pod.zoneId || !zones.some((z) => z.id === v.pod.zoneId))
  if (loose.length > 0) groups.push({ key: "none", title: zones.length ? "Other" : `${podLabel}s`, note: "", views: loose })
  return groups
}

// ---- layout ----------------------------------------------------------------------------------
// All sizes are "design pixels" on a 1920 x 1080 stage. The screen turns them into min(vw, vh) units, so the
// same layout fits any TV.

export const STAGE_W = 1792 // 1920 less the side padding
const GAP = 20
const ZONE_HEAD = 36
const CARD_BASE_W = 282
const CARD_RATIO = 300 / 282

export interface PodLayout { cardW: number; cardH: number; scale: number }

/** Largest card width at which every zone fits in `availH`. Zones sit side by side when they fit, else wrap. */
export function pickPodLayout(counts: number[], availH: number): PodLayout {
  for (let c = CARD_BASE_W; c >= 120; c -= 6) {
    const cols = Math.max(1, Math.floor((STAGE_W + GAP) / (c + GAP)))
    const h = Math.round(c * CARD_RATIO)
    let lineW = 0, lineH = 0, total = 0, lines = 0
    for (const n of counts) {
      const w = Math.min(cols, n) * (c + GAP) - GAP
      const sh = ZONE_HEAD + Math.ceil(n / cols) * (h + GAP) - GAP
      if (lineW > 0 && lineW + GAP + w > STAGE_W) {
        total += lineH
        lines++
        lineW = w
        lineH = sh
      } else {
        lineW = lineW === 0 ? w : lineW + GAP + w
        lineH = Math.max(lineH, sh)
      }
    }
    total += lineH + Math.max(lines, 0) * GAP
    if (counts.length === 0 || total <= availH) return { cardW: c, cardH: h, scale: c / CARD_BASE_W }
  }
  return { cardW: 120, cardH: Math.round(120 * CARD_RATIO), scale: 120 / CARD_BASE_W }
}

/** Where the TV's clock reads, in the lounge's timezone. */
export function clockText(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms))
  } catch {
    return new Date(ms).toISOString().slice(11, 16)
  }
}

export function dateText(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(ms))
  } catch {
    return ""
  }
}

/** A design pixel (1920 x 1080 stage) as a CSS length that scales with the screen: --u is min(1vw, 1.7778vh). */
export const U = (px: number): string => `calc(var(--u) * ${(px / 19.2).toFixed(4)})`
