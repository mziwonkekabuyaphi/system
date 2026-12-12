// lib/site/schedule-slots.ts
//
// "Order for later today": the times a customer can ask for, worked out with EXACTLY the rules the WhatsApp ordering assistant
// applies when someone schedules an order (lib/services/orders/orders.helpers.ts parseScheduleTime + orders.flow-selection.ts
// nextScheduleSlots): today only, in the shop's time zone; every 30 minutes; at least the shop's minimum lead time from now; and
// only while today's opening hours allow it (closed all day = none; at or after closing = none; before opening = none).
// tools/site-render-check/test-orders.tsx checks this against the assistant's own validator, so the two can't drift apart.

import type { HourRow } from "./open-now"

export interface Slot { /** Minutes after local midnight. */ minutes: number; /** "6:30 pm" */ label: string }

const toMinutes = (v: string | null): number | null => {
  if (!v) return null
  const [h, m] = v.split(":").map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}

function localParts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute), second: Number(p.second), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(String(p.weekday)) }
}

/** The UTC instant for a wall-clock time in `timeZone` (handles zones with daylight saving). */
function zonedToUtcMs(y: number, mo: number, d: number, h: number, mi: number, timeZone: string): number {
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  let guess = asUtc
  for (let i = 0; i < 2; i++) {
    const lp = localParts(new Date(guess), timeZone)
    guess += asUtc - Date.UTC(lp.year, lp.month - 1, lp.day, lp.hour, lp.minute)
  }
  return guess
}

export function formatSlot(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`
}

export function scheduleSlots(args: { rows: readonly HourRow[]; timeZone: string; now: Date; leadMinutes: number; count?: number }): Slot[] {
  const { rows, timeZone, now, leadMinutes } = args
  const count = args.count ?? 8
  const local = localParts(now, timeZone)
  const today = rows.find((r) => r.day_of_week === local.weekday)
  if (today?.is_closed) return []
  const open = today ? toMinutes(today.open_time) : null
  const close = today ? toMinutes(today.close_time) : null
  const out: Slot[] = []
  const first = Math.ceil((local.hour * 60 + local.minute + leadMinutes) / 30) * 30
  for (let minutes = first; minutes < 24 * 60 && out.length < count; minutes += 30) {
    const at = zonedToUtcMs(local.year, local.month, local.day, Math.floor(minutes / 60), minutes % 60, timeZone)
    if (at <= now.getTime()) continue
    if ((at - now.getTime()) / 60000 < leadMinutes) continue
    if (close !== null && minutes >= close) continue
    if (open !== null && minutes < open) continue
    out.push({ minutes, label: formatSlot(minutes) })
  }
  return out
}
