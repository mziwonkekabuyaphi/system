// lib/site/countdown.ts
//
// The "starts in 3d 04h 12m" timer on the Events page. Pure: the caller supplies the time.

export type CountdownState = "before" | "now" | "over"
export interface CountdownParts { state: CountdownState; days: number; hours: number; minutes: number; seconds: number }

/** `end` null = the shop didn't set one: the event counts as "happening now" for 6 hours, the same window the page uses to keep it listed. */
export function countdownParts(nowMs: number, startMs: number, endMs: number | null): CountdownParts {
  const end = endMs ?? startMs + 6 * 3_600_000
  if (nowMs >= end) return { state: "over", days: 0, hours: 0, minutes: 0, seconds: 0 }
  if (nowMs >= startMs) return { state: "now", days: 0, hours: 0, minutes: 0, seconds: 0 }
  const total = Math.floor((startMs - nowMs) / 1000)
  return { state: "before", days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 }
}
