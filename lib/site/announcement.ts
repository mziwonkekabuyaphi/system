// lib/site/announcement.ts
//
// "Is this announcement showing today?" Pure functions (no clock of their own, no database) so the server render,
// the browser and the tests all agree. Dates are calendar days in the SHOP's time zone, inclusive at both ends.
// The landing page is cached for a few minutes, so the browser asks again after it loads (AnnouncementBar).

import type { SiteAnnouncement } from "./types"

/** Today's date as YYYY-MM-DD in `timeZone` (UTC if the zone name is not valid). */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

export type AnnouncementState = "empty" | "scheduled" | "live" | "ended"

export function announcementState(a: SiteAnnouncement, timeZone: string, now: Date = new Date()): AnnouncementState {
  if (!a.text) return "empty"
  const today = todayIn(timeZone, now)
  if (a.startsOn && today < a.startsOn) return "scheduled"
  if (a.endsOn && today > a.endsOn) return "ended"
  return "live"
}

/** Small stable key for "the visitor closed this one", so a NEW announcement shows again. */
export function announcementKey(a: SiteAnnouncement): string {
  let h = 5381
  const s = `${a.text}|${a.linkUrl}|${a.startsOn}|${a.endsOn}`
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return `zw_ann_${h.toString(36)}`
}
