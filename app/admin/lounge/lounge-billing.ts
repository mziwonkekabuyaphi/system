// app/admin/lounge/lounge-billing.ts
//
// Pod-time pricing, as pure functions (no database, no clock): the server uses them to price a session and
// the screens use them to show an estimate, so both always agree.
//
// The model, in plain words:
//   - A pod has an hourly rate, or inherits its zone's. No rate anywhere = pod time is free (hire items still bill).
//   - The rate is fixed when the session STARTS: the peak multiplier (e.g. Fri/Sat evenings) is applied then and
//     copied onto the session, so later price edits never change a bill in progress.
//   - Time is charged for the booked minutes (planned + extensions), rounded UP to the billing block.
//   - Staying past the booked end by more than the grace period charges the time actually used instead.
//   - Leaving early still pays the booked time, unless the lounge picked "charge time used".

import type { LoungeFloor, Weekday } from "./lounge-types"
import { WEEKDAYS } from "./lounge-types"

export const round2 = (n: number): number => Math.round(n * 100) / 100

export const BILLING_BLOCKS = [1, 5, 10, 15, 30, 60] as const

/** A pod's own rate wins, then its zone's. null = no charge for pod time. */
export function baseRate(podRate: number | null | undefined, zoneRate: number | null | undefined): number | null {
  if (typeof podRate === "number" && Number.isFinite(podRate)) return podRate
  if (typeof zoneRate === "number" && Number.isFinite(zoneRate)) return zoneRate
  return null
}

/** Local weekday and "HH:MM" in the lounge's timezone. */
export function localClock(now: Date, tz: string): { day: Weekday; hhmm: string } {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now)
    const get = (t: string) => f.find((p) => p.type === t)?.value ?? ""
    const day = get("weekday").toLowerCase().slice(0, 3) as Weekday
    const hh = get("hour") === "24" ? "00" : get("hour")
    return { day: (WEEKDAYS as readonly string[]).includes(day) ? day : "mon", hhmm: `${hh}:${get("minute")}` }
  } catch {
    return { day: "mon", hhmm: "12:00" }
  }
}

/** True when hhmm is inside [from, to). A window that ends before it starts runs past midnight (20:00 to 02:00). */
export function inWindow(from: string, to: string, hhmm: string): boolean {
  if (from === to) return false
  return to > from ? hhmm >= from && hhmm < to : hhmm >= from || hhmm < to
}

/** The multiplier in force at this moment: the peak multiplier inside the peak window on a peak day, otherwise 1. */
export function peakFactor(floor: LoungeFloor, clock: { day: Weekday; hhmm: string }): number {
  if (!floor.peakEnabled) return 1
  if (!floor.peakDays.includes(clock.day)) return 1
  return inWindow(floor.peakFrom, floor.peakTo, clock.hhmm) ? floor.peakMultiplier : 1
}

/** The hourly rate a session starting now would be charged, or null when pod time isn't billed. */
export function rateAt(base: number | null, floor: LoungeFloor, clock: { day: Weekday; hhmm: string }): number | null {
  if (!floor.billPodTime || base === null) return null
  return round2(base * peakFactor(floor, clock))
}

const ceilTo = (n: number, block: number): number => (n <= 0 ? 0 : Math.ceil(n / block) * block)

/** Minutes to charge. `endedAt` null = still running, so the booked time is the estimate. */
export function billableMinutes(input: {
  plannedMinutes: number
  extendedMinutes: number
  startedAt: string | number | Date
  endsAt: string | number | Date
  endedAt: string | number | Date | null
  floor: Pick<LoungeFloor, "billingIncrementMinutes" | "overtimeGraceMinutes" | "billEarlyEnd">
}): number {
  const booked = Math.max(0, input.plannedMinutes + input.extendedMinutes)
  const block = Math.max(1, input.floor.billingIncrementMinutes)
  if (input.endedAt === null) return ceilTo(booked, block)
  const started = new Date(input.startedAt).getTime()
  const endsAt = new Date(input.endsAt).getTime()
  const ended = new Date(input.endedAt).getTime()
  const used = Math.max(0, Math.ceil((ended - started) / 60_000))
  const overMs = ended - endsAt
  if (overMs > input.floor.overtimeGraceMinutes * 60_000) return ceilTo(Math.max(used, booked), block)
  if (used < booked && input.floor.billEarlyEnd === "used") return ceilTo(used, block)
  return ceilTo(booked, block)
}

/** Money for `minutes` at `ratePerHour`. */
export function timeCharge(ratePerHour: number | null | undefined, minutes: number): number {
  if (typeof ratePerHour !== "number" || !Number.isFinite(ratePerHour) || ratePerHour <= 0 || minutes <= 0) return 0
  return round2((ratePerHour * minutes) / 60)
}
