// lib/site/open-now.ts
//
// "Are they open right now?" from the shop's business_hours rows, in the SHOP'S timezone (not the
// visitor's). Pure function: no database, no clock of its own, so it is easy to test. Handles shops that
// close after midnight (16:00 - 01:00): the late hours belong to the day they opened.
// A day with no row, a closed flag, or no times counts as closed (same rule as groupHours in load-site.ts).

export interface HourRow {
  day_of_week: number
  is_closed: boolean | null
  open_time: string | null
  close_time: string | null
}

export type OpenStatus =
  | { state: "open"; closesAt: string }
  | { state: "closed"; /** "17:00" or null if there is no opening in the next 7 days. */ opensAt: string | null; /** "today", "tomorrow" or a weekday name. */ opensOn: string | null }
  | { state: "unknown" }

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const toMinutes = (t: string | null): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "")
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
const hhmm = (mins: number) => {
  const m = ((mins % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

/** Weekday (0 = Sunday) and minutes since midnight, in `timeZone`. */
export function localClock(now: Date, timeZone: string): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  return { weekday: WEEKDAY_INDEX[get("weekday")] ?? 0, minutes: Number(get("hour")) * 60 + Number(get("minute")) }
}

export function openStatus(rows: HourRow[], timeZone: string, now: Date = new Date()): OpenStatus {
  if (rows.length === 0) return { state: "unknown" }

  // minutes [open, close) per weekday; close may exceed 1440 when the shop closes after midnight.
  const spans = new Map<number, { open: number; close: number }>()
  for (const r of rows) {
    const open = toMinutes(r.open_time)
    let close = toMinutes(r.close_time)
    if (r.is_closed || open === null || close === null || open === close) continue
    if (close < open) close += 1440
    spans.set(Number(r.day_of_week), { open, close })
  }

  let clock: { weekday: number; minutes: number }
  try {
    clock = localClock(now, timeZone)
  } catch {
    return { state: "unknown" }
  }
  const { weekday, minutes } = clock

  const today = spans.get(weekday)
  if (today && minutes >= today.open && minutes < today.close) return { state: "open", closesAt: hhmm(today.close) }
  const yesterday = spans.get((weekday + 6) % 7)
  if (yesterday && yesterday.close > 1440 && minutes < yesterday.close - 1440) return { state: "open", closesAt: hhmm(yesterday.close) }

  for (let offset = 0; offset <= 7; offset++) {
    const span = spans.get((weekday + offset) % 7)
    if (!span) continue
    if (offset === 0 && span.open <= minutes) continue
    return { state: "closed", opensAt: hhmm(span.open), opensOn: offset === 0 ? "today" : offset === 1 ? "tomorrow" : DAYS[(weekday + offset) % 7] }
  }
  return { state: "closed", opensAt: null, opensOn: null }
}
