// app/scan/[slug]/shared.ts
//
// Small pieces the Express scanner needs. They mirror the helpers at the top of ScannerApp.tsx
// (the Classic scanner keeps its own copies so it is untouched by this file).

import type { ScanEvent, ScanResult } from "./types"

export const TITLES: Record<ScanResult, string> = {
  valid: "ACCESS GRANTED",
  duplicate: "ALREADY CHECKED IN",
  invalid: "INVALID TICKET",
  wrong_event: "WRONG EVENT",
  cancelled: "TICKET CANCELLED",
  event_closed: "GATE CLOSED",
}

// ---- event window ----------------------------------------------------------------------------

export type EventWindow = "live" | "upcoming" | "past"

export function windowOf(ev: ScanEvent, now: number, opensBeforeMs: number): EventWindow {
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

// ---- sound + vibration (the audio context is created on the first tap so phones allow it) ----------

let audio: AudioContext | null = null
export function audioContext(): AudioContext | null {
  try {
    if (!audio) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      audio = new Ctor()
    }
    return audio
  } catch {
    return null
  }
}

export function unlockAudio() {
  void audioContext()?.resume?.()
}

export function tick(vibrate: boolean) {
  if (!vibrate) return
  try {
    navigator.vibrate?.(12)
  } catch {
    /* not supported */
  }
}

export function feedback(success: boolean, sound: boolean, vibrate: boolean) {
  if (vibrate) {
    try {
      navigator.vibrate?.(success ? [70] : [120, 60, 120])
    } catch {
      /* not supported */
    }
  }
  if (!sound) return
  try {
    const ctx = audioContext()
    if (!ctx) return
    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    if (success) {
      ;[523, 659, 783].forEach((freq, i) => {
        const osc = ctx.createOscillator()
        osc.type = "sine"
        osc.frequency.value = freq
        osc.connect(gain)
        gain.gain.setValueAtTime(0.13, ctx.currentTime + i * 0.07)
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.07 + 0.22)
        osc.start(ctx.currentTime + i * 0.07)
        osc.stop(ctx.currentTime + i * 0.07 + 0.24)
      })
    } else {
      const osc = ctx.createOscillator()
      osc.type = "sawtooth"
      osc.frequency.setValueAtTime(300, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.3)
      osc.connect(gain)
      gain.gain.setValueAtTime(0.14, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35)
      osc.start()
      osc.stop(ctx.currentTime + 0.38)
    }
  } catch {
    /* sound is a nicety, never a failure */
  }
}
