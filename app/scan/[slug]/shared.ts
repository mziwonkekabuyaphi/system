// app/scan/[slug]/shared.ts
//
// Small pieces the Express scanner needs. They mirror the helpers at the top of ScannerApp.tsx
// (the Classic scanner keeps its own copies so it is untouched by this file).

import { daysWindow } from "@/lib/services/event-days"
import type { ScanEvent, ScanResult } from "./types"

export const TITLES: Record<ScanResult, string> = {
  valid: "ACCESS GRANTED",
  duplicate: "ALREADY CHECKED IN",
  invalid: "INVALID TICKET",
  wrong_event: "WRONG EVENT",
  wrong_day: "NOT VALID TODAY",
  cancelled: "TICKET CANCELLED",
  event_closed: "GATE CLOSED",
}

// ---- event window ----------------------------------------------------------------------------

export type EventWindow = "live" | "upcoming" | "past"

export function windowOf(ev: ScanEvent, now: number, opensBeforeMs: number): EventWindow {
  if (ev.days?.length) return daysWindow(ev.days, now, opensBeforeMs)
  const start = Date.parse(ev.startTime)
  const end = ev.endTime ? Date.parse(ev.endTime) : NaN
  if (Number.isFinite(start) && now < start - opensBeforeMs) return "upcoming"
  if (Number.isFinite(end) && now > end) return "past"
  return "live"
}

/** The event to start on: what's running now, else what's next, else the latest one. */
export function pickDefault(events: ScanEvent[], now: number, opensBeforeMs: number): string {
  const byStart = (a: ScanEvent, b: ScanEvent) => Date.parse(a.startTime) - Date.parse(b.startTime)
  const live = events.filter((e) => windowOf(e, now, opensBeforeMs) === "live").sort((a, b) => byStart(b, a))
  if (live[0]) return live[0].id
  const next = events.filter((e) => windowOf(e, now, opensBeforeMs) === "upcoming").sort(byStart)
  if (next[0]) return next[0].id
  return [...events].sort((a, b) => byStart(b, a))[0]?.id ?? ""
}

// ---- remembered choices (per tenant, per device) ----------------------------------------------

export const store = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      /* private mode: remembering is optional */
    }
  },
}

// ---- sound + vibration live in lib/scanner/feedback.ts --------------------------------------
export { audioContext, unlockAudio, tick, feedback } from "@/lib/scanner/feedback"
