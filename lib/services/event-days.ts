// lib/services/event-days.ts
// Multi-day events. An event with no rows in event_days is single-day and nothing here applies.
// These mirror the database rules so screens don't offer what the database will refuse.
import type { SupabaseClient } from "@supabase/supabase-js"

export interface EventDay {
  id: string
  startsAt: string
  endsAt: string
  label: string | null
  capacity: number
  sold: number
}

export interface TierCoverage {
  allDays: boolean
  dayIds: string[]
}

export const DAY_COLUMNS = "id,event_id,starts_at,ends_at,label,capacity,sold"

export function mapDay(r: Record<string, unknown>): EventDay {
  return {
    id: String(r.id),
    startsAt: String(r.starts_at),
    endsAt: String(r.ends_at),
    label: (r.label as string | null) ?? null,
    capacity: Number(r.capacity) || 0,
    sold: Number(r.sold) || 0,
  }
}

export const sortDays = (days: EventDay[]) => [...days].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))

export function coveredDays(days: EventDay[], c: TierCoverage): EventDay[] {
  return sortDays(c.allDays ? days : days.filter((d) => c.dayIds.includes(d.id)))
}

/** Passes of a tier still available: the tier's own stock, and room on every day still to come. */
export function passesLeft(days: EventDay[], c: TierCoverage, tierLeft: number, now = Date.now()): number {
  const ahead = coveredDays(days, c).filter((d) => Date.parse(d.endsAt) > now)
  if (ahead.length === 0) return 0
  return Math.max(0, Math.min(tierLeft, ...ahead.map((d) => d.capacity - d.sold)))
}

/** Online sales close N minutes before the pass's first day. The box office (online = false) only stops once its days are over. */
export function passOpen(days: EventDay[], c: TierCoverage, online: boolean, stopMinutes: number, now = Date.now()): boolean {
  const mine = coveredDays(days, c)
  if (!mine.some((d) => Date.parse(d.endsAt) > now)) return false
  return !online || stopMinutes <= 0 || now < Date.parse(mine[0].startsAt) - stopMinutes * 60_000
}

const fmt = (iso: string, timeZone: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-ZA", { ...o, timeZone }).format(new Date(iso))
const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }

export const dayLine = (d: EventDay, timeZone: string) =>
  `${fmt(d.startsAt, timeZone, DATE)} ${fmt(d.startsAt, timeZone, TIME)}–${fmt(d.endsAt, timeZone, TIME)}${d.label ? ` · ${d.label}` : ""}`

export const daysText = (days: EventDay[], timeZone: string) => sortDays(days).map((d) => dayLine(d, timeZone)).join("\n")

/** "8 Jan, 10 Jan, 12 Jan", for tight spaces. */
export const daysShort = (days: EventDay[], timeZone: string) =>
  sortDays(days).map((d) => fmt(d.startsAt, timeZone, { day: "numeric", month: "short" })).join(", ")

export function daysWindow(days: Array<{ startsAt: string; endsAt: string }>, now: number, opensBeforeMs: number): "upcoming" | "live" | "past" {
  if (days.some((d) => now >= Date.parse(d.startsAt) - opensBeforeMs && now <= Date.parse(d.endsAt) + 2 * 3_600_000)) return "live"
  return days.some((d) => now < Date.parse(d.startsAt)) ? "upcoming" : "past"
}

/** Days per event id. Events without days are absent. */
export async function loadEventDays(supabase: SupabaseClient, tenantId: string, eventIds: string[]): Promise<Map<string, EventDay[]>> {
  const out = new Map<string, EventDay[]>()
  if (eventIds.length === 0) return out
  const { data, error } = await supabase.from("event_days").select(DAY_COLUMNS).eq("tenant_id", tenantId).in("event_id", eventIds).order("starts_at")
  if (error) throw new Error(`Failed to read event days: ${error.message}`)
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const id = String(r.event_id)
    out.set(id, [...(out.get(id) ?? []), mapDay(r)])
  }
  return out
}

interface TierStock {
  id: string
  event_id: string
  capacity: number
  sold: number
}

/** Coverage per tier id, for the tiers given. */
export async function loadCoverage(supabase: SupabaseClient, tenantId: string, tierIds: string[]): Promise<Map<string, TierCoverage>> {
  const out = new Map<string, TierCoverage>()
  if (tierIds.length === 0) return out
  const { data, error } = await supabase.from("event_ticket_types").select("id,all_days,event_ticket_type_days(day_id)").eq("tenant_id", tenantId).in("id", tierIds)
  if (error) throw new Error(`Failed to read tier days: ${error.message}`)
  for (const r of (data ?? []) as Array<{ id: string; all_days: boolean; event_ticket_type_days: Array<{ day_id: string }> | null }>) {
    out.set(r.id, { allDays: r.all_days, dayIds: (r.event_ticket_type_days ?? []).map((x) => x.day_id) })
  }
  return out
}

/** Online tiers: drops closed ones and lowers capacity so that capacity - sold is what can really be bought. */
export async function applyDayRules<T extends TierStock>(supabase: SupabaseClient, tenantId: string, tiers: T[], stopMinutes: number): Promise<T[]> {
  const days = await loadEventDays(supabase, tenantId, [...new Set(tiers.map((t) => t.event_id))])
  if (days.size === 0) return tiers
  const cover = await loadCoverage(supabase, tenantId, tiers.filter((t) => days.has(t.event_id)).map((t) => t.id))
  return tiers.flatMap((t) => {
    const d = days.get(t.event_id)
    if (!d) return [t]
    const c = cover.get(t.id)
    if (!c || !passOpen(d, c, true, stopMinutes)) return []
    return [{ ...t, capacity: t.sold + passesLeft(d, c, t.capacity - t.sold) }]
  })
}
