// lib/site/schedule.ts
//
// "Show this only from Friday to Sunday" / "only in December". A schedule is an optional start date, an optional end date
// and an optional set of weekdays, all in the SHOP's own time zone. Empty = always shows. Pure functions (no clock of their
// own) so the server, the browser and the tests agree. The landing page is cached for a few minutes, so the browser asks
// again after it loads (components/site/Scheduled.tsx), exactly like the announcement bar.

import { todayIn } from "./announcement"

export interface SiteSchedule {
  /** YYYY-MM-DD, inclusive. "" = no start. */
  startsOn: string
  /** YYYY-MM-DD, inclusive. "" = no end. */
  endsOn: string
  /** Days it shows on: 0 = Sunday ... 6 = Saturday. Empty = every day. */
  days: number[]
}

export const emptySchedule = (): SiteSchedule => ({ startsOn: "", endsOn: "", days: [] })

export const WEEKDAYS = [
  { id: 0, short: "Sun", long: "Sunday" },
  { id: 1, short: "Mon", long: "Monday" },
  { id: 2, short: "Tue", long: "Tuesday" },
  { id: 3, short: "Wed", long: "Wednesday" },
  { id: 4, short: "Thu", long: "Thursday" },
  { id: 5, short: "Fri", long: "Friday" },
  { id: 6, short: "Sat", long: "Saturday" },
] as const

/** True when nothing limits it, so callers can skip the scheduling wrapper entirely (and pages without one render as before). */
export const isAlways = (s: SiteSchedule): boolean => !s.startsOn && !s.endsOn && s.days.length === 0

/** Day of the week (0 = Sunday) in `timeZone`; UTC if the zone name isn't valid. */
export function weekdayIn(timeZone: string, now: Date = new Date()): number {
  try {
    const w = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now)
    const i = WEEKDAYS.findIndex((d) => d.short === w)
    return i >= 0 ? i : now.getUTCDay()
  } catch {
    return now.getUTCDay()
  }
}

export type ScheduleState = "live" | "scheduled" | "ended" | "not-today"

export function scheduleState(s: SiteSchedule, timeZone: string, now: Date = new Date()): ScheduleState {
  if (isAlways(s)) return "live"
  const today = todayIn(timeZone, now)
  if (s.startsOn && today < s.startsOn) return "scheduled"
  if (s.endsOn && today > s.endsOn) return "ended"
  if (s.days.length > 0 && !s.days.includes(weekdayIn(timeZone, now))) return "not-today"
  return "live"
}

/** Plain-English summary for the owner's preview note, e.g. "Fri, Sat, Sun, from 2026-12-05 to 2026-12-07". */
export function describeSchedule(s: SiteSchedule): string {
  const parts: string[] = []
  if (s.days.length > 0) parts.push(WEEKDAYS.filter((d) => s.days.includes(d.id)).map((d) => d.short).join(", "))
  if (s.startsOn && s.endsOn) parts.push(`${s.startsOn} to ${s.endsOn}`)
  else if (s.startsOn) parts.push(`from ${s.startsOn}`)
  else if (s.endsOn) parts.push(`until ${s.endsOn}`)
  return parts.join(", ")
}
