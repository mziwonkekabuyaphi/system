// app/admin/lounge/lounge-display-types.ts
//
// Types, defaults and pure helpers for the Lounge TV display settings. Shared by the admin drawer, the admin
// server actions and the public display loader. No "use server" and no server-only imports, so client
// components can use it.
//
// Stored as one jsonb document (lounge_display_settings.settings) merged over DEFAULT_LOUNGE_DISPLAY on read,
// so a new setting never needs a migration and an old row keeps working.
//
// PRIVACY: the TV is a public address in a members-only venue. The defaults are the safe choices: the screen
// is OFF until the owner switches it on, names show as initials, member numbers are hidden.

import type { LoungeTvScreen } from "@/lib/services/lounge-tv"

export type LoungeTvTheme = "dark" | "light"
export type LoungeTvNames = "initials" | "first" | "hidden"

export const LOUNGE_TV_NAME_MODES: ReadonlyArray<{ value: LoungeTvNames; label: string }> = [
  { value: "initials", label: "Initials" },
  { value: "first", label: "First name" },
  { value: "hidden", label: "Hidden" },
]

export interface LoungeDisplaySettings {
  /** Owner's on/off switch for the TV address. Off by default. */
  isEnabled: boolean
  showFloorScreen: boolean
  /** Seconds the Floor board stays up when more than one screen is on. 5-300. */
  floorSeconds: number
  showDoorScreen: boolean
  doorSeconds: number
  /** What identifies the guest in a pod. The Floor's own "show names" rule can only make this stricter. */
  names: LoungeTvNames
  showMemberNo: boolean
  showGuests: boolean
  showFreePods: boolean
  /** "14 of 30 inside". */
  showInside: boolean
  showClock: boolean
  showTicker: boolean
  /** null = TICKER_DEFAULT. */
  tickerText: string | null
  theme: LoungeTvTheme
  /** Pods flash when time is nearly up or over. */
  flashWhenNearlyUp: boolean
}

export const TICKER_DEFAULT = "Your host will let you know when your session is nearly up."
export const TICKER_MAX = 140
export const SECONDS_MIN = 5
export const SECONDS_MAX = 300

export const DEFAULT_LOUNGE_DISPLAY: LoungeDisplaySettings = {
  isEnabled: false,
  showFloorScreen: true,
  floorSeconds: 20,
  showDoorScreen: true,
  doorSeconds: 15,
  names: "initials",
  showMemberNo: false,
  showGuests: true,
  showFreePods: true,
  showInside: true,
  showClock: true,
  showTicker: true,
  tickerText: null,
  theme: "dark",
  flashWhenNearlyUp: true,
}

type Json = Record<string, unknown>
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d)
const secs = (v: unknown, d: number): number => (typeof v === "number" && Number.isInteger(v) && v >= SECONDS_MIN && v <= SECONDS_MAX ? v : d)

/** Reads a stored (or browser-sent) document into settings, falling back to the default for anything missing or odd. */
export function readLoungeDisplay(raw: unknown): LoungeDisplaySettings {
  const d = DEFAULT_LOUNGE_DISPLAY
  const r: Json = raw && typeof raw === "object" ? (raw as Json) : {}
  const ticker = typeof r.tickerText === "string" ? r.tickerText.trim().slice(0, TICKER_MAX) : ""
  return {
    isEnabled: bool(r.isEnabled, d.isEnabled),
    showFloorScreen: bool(r.showFloorScreen, d.showFloorScreen),
    floorSeconds: secs(r.floorSeconds, d.floorSeconds),
    showDoorScreen: bool(r.showDoorScreen, d.showDoorScreen),
    doorSeconds: secs(r.doorSeconds, d.doorSeconds),
    names: r.names === "first" || r.names === "hidden" || r.names === "initials" ? r.names : d.names,
    showMemberNo: bool(r.showMemberNo, d.showMemberNo),
    showGuests: bool(r.showGuests, d.showGuests),
    showFreePods: bool(r.showFreePods, d.showFreePods),
    showInside: bool(r.showInside, d.showInside),
    showClock: bool(r.showClock, d.showClock),
    showTicker: bool(r.showTicker, d.showTicker),
    tickerText: ticker === "" ? null : ticker,
    theme: r.theme === "light" ? "light" : "dark",
    flashWhenNearlyUp: bool(r.flashWhenNearlyUp, d.flashWhenNearlyUp),
  }
}

/** Server-side check of what the browser sends. Returns the first problem, or null. */
export function validateLoungeDisplay(input: unknown, allowed: readonly LoungeTvScreen[]): string | null {
  if (!input || typeof input !== "object") return "Invalid settings."
  const r = input as Json
  for (const key of ["isEnabled", "showFloorScreen", "showDoorScreen", "showMemberNo", "showGuests", "showFreePods", "showInside", "showClock", "showTicker", "flashWhenNearlyUp"]) {
    if (typeof r[key] !== "boolean") return "Invalid settings."
  }
  if (r.names !== "initials" && r.names !== "first" && r.names !== "hidden") return "Pick how guests are shown."
  if (r.theme !== "dark" && r.theme !== "light") return "Pick a colour theme."
  if (r.tickerText !== null && typeof r.tickerText !== "string") return "Invalid settings."
  if (typeof r.tickerText === "string" && r.tickerText.trim().length > TICKER_MAX) return `The scrolling message is too long (${TICKER_MAX} characters max).`
  // A switched-off screen's time is never shown, so a stray value there is not an error.
  if (r.showFloorScreen === true && allowed.includes("floor") && secs(r.floorSeconds, -1) === -1) return `Floor board time must be a whole number of seconds, ${SECONDS_MIN} to ${SECONDS_MAX}.`
  if (r.showDoorScreen === true && allowed.includes("door") && secs(r.doorSeconds, -1) === -1) return `Door welcome time must be a whole number of seconds, ${SECONDS_MIN} to ${SECONDS_MAX}.`
  if (r.isEnabled === true && !(r.showFloorScreen === true && allowed.includes("floor")) && !(r.showDoorScreen === true && allowed.includes("door"))) {
    return "Switch on at least one screen your plan includes."
  }
  return null
}

export interface TvSlide { key: LoungeTvScreen; seconds: number }

/** The screens that take turns on the TV: switched on by the owner AND included in the plan, in display order.
 *  If that leaves nothing but the plan has a screen, the first one the plan has is shown, so the TV is never blank. */
export function enabledLoungeScreens(s: LoungeDisplaySettings, allowed: readonly LoungeTvScreen[]): TvSlide[] {
  const list: TvSlide[] = []
  if (s.showFloorScreen && allowed.includes("floor")) list.push({ key: "floor", seconds: s.floorSeconds })
  if (s.showDoorScreen && allowed.includes("door")) list.push({ key: "door", seconds: s.doorSeconds })
  if (list.length === 0 && allowed.length > 0) list.push({ key: allowed[0], seconds: allowed[0] === "floor" ? s.floorSeconds : s.doorSeconds })
  return list
}

// ---- names: decided on the server so a hidden name never reaches the network -------------------

/** "Ayanda Khumalo" -> "A. K."; one word -> "A."; empty -> null. */
export function initialsOf(full: string | null | undefined): string | null {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return null
  return parts.slice(0, 2).map((p) => `${Array.from(p)[0].toUpperCase()}.`).join(" ")
}

export function firstNameOf(full: string | null | undefined): string | null {
  return (full ?? "").trim().split(/\s+/)[0] || null
}

/** The mode actually used: the Floor's "show names = off" rule caps it at initials (hidden stays hidden). */
export function effectiveNames(mode: LoungeTvNames, floorShowNames: boolean): LoungeTvNames {
  return mode === "first" && !floorShowNames ? "initials" : mode
}

export function displayName(full: string | null | undefined, mode: LoungeTvNames): string | null {
  if (mode === "hidden") return null
  return mode === "first" ? firstNameOf(full) : initialsOf(full)
}

/** House rules for the Door screen: up to 4 short lines from the owner's rules text. */
export function ruleLines(rulesText: string): string[] {
  return rulesText
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((l) => (l.length > 90 ? `${l.slice(0, 89).trimEnd()}\u2026` : l))
}
