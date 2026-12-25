// app/admin/lounge/lounge-report.ts
//
// The numbers behind the Reports page and the closing-night summary, as pure functions: rows in, figures out.
// No database and no clock in here (the caller passes `now`), so the same rows always give the same report.
//
// "Business day": a night out belongs to the day it started. Anything before BUSINESS_DAY_STARTS_AT (local time)
// counts towards the previous day, so a session at 01:00 on Saturday is part of Friday's takings.

import { round2 } from "./lounge-billing"
import type { LoungeHours, Weekday } from "./lounge-types"

export const BUSINESS_DAY_STARTS_AT = 6
export const MAX_REPORT_DAYS = 92

// ---- rows the server hands in -------------------------------------------------------------------

export interface RawSession {
  id: string
  podId: string
  memberId: string | null
  startedAt: string
  endedAt: string | null
  status: string
  plannedMinutes: number
  extendedMinutes: number
  /** Stored when the session ends; 0 for older sessions and for pods with no rate. */
  timeCharge: number
  settledAt: string | null
  partySize: number
}
export interface RawItem { sessionId: string; name: string; unitPrice: number; qty: number }
export interface RawCheckin { checkedInAt: string; result: string; refusalReason: string | null; partySize: number }
export interface RawPod { id: string; code: string; zoneName: string | null }

// ---- output shapes ---------------------------------------------------------------------------------

export interface MoneySplit { podTime: number; hire: number; total: number; paid: number; unpaid: number; unpaidCount: number }

export interface NightSummary extends MoneySplit {
  windowStart: string
  windowEnd: string
  sessions: number
  avgSessionMinutes: number
  admitted: number
  refused: number
  guests: number
  /** Busiest hour for starting a session, e.g. "21:00", or null when there were none. */
  busiestHour: string | null
  topItems: Array<{ name: string; qty: number; revenue: number }>
}

export interface ReportDay { date: string; revenue: number; sessions: number; admitted: number }
export interface ReportPod { podId: string; code: string; zone: string | null; sessions: number; minutes: number; revenue: number; utilisation: number | null }
export interface ReportUnpaid { sessionId: string; pod: string; endedAt: string; amount: number }

export interface LoungeReport extends MoneySplit {
  from: string
  to: string
  days: number
  sessions: number
  runningSessions: number
  avgSessionMinutes: number
  avgBill: number
  admitted: number
  refused: number
  guests: number
  /** Share of open pod-hours that were in use, 0 to 100. null when opening hours or pods are not set. */
  utilisation: number | null
  daily: ReportDay[]
  /** Sessions started in each hour of the day, index 0 to 23. */
  byHour: number[]
  byPod: ReportPod[]
  items: Array<{ name: string; qty: number; revenue: number }>
  refusals: Array<{ reason: string; count: number }>
  unpaidBills: ReportUnpaid[]
}

// ---- time helpers ----------------------------------------------------------------------------------

const WEEKDAY_BY_INDEX: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

function parts(ms: number, tz: string): { date: string; hour: number } {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date(ms))
    const get = (t: string) => f.find((p) => p.type === t)?.value ?? ""
    const hour = Number(get("hour") === "24" ? "0" : get("hour"))
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number.isFinite(hour) ? hour : 0 }
  } catch {
    const d = new Date(ms)
    return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() }
  }
}

/** The business day an instant belongs to, as "YYYY-MM-DD" in the lounge's timezone. */
export function businessDate(iso: string | number, tz: string): string {
  return parts(new Date(iso).getTime() - BUSINESS_DAY_STARTS_AT * 3_600_000, tz).date
}

/** Local hour (0 to 23) of an instant. */
export function localHour(iso: string | number, tz: string): number {
  return parts(new Date(iso).getTime(), tz).hour
}

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = []
  const end = Date.parse(`${to}T00:00:00Z`)
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end && out.length <= MAX_REPORT_DAYS; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

export const isDateString = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))

const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** Minutes the lounge is open on one weekday (a close at or before the open time runs past midnight). */
export function openMinutesOn(hours: LoungeHours, day: Weekday): number {
  const h = hours[day]
  if (!h) return 0
  const open = toMinutes(h.open)
  const close = toMinutes(h.close)
  return close > open ? close - open : close + 1440 - open
}

export function openMinutesInRange(hours: LoungeHours, dates: string[]): number {
  return dates.reduce((n, d) => n + openMinutesOn(hours, WEEKDAY_BY_INDEX[new Date(`${d}T12:00:00Z`).getUTCDay()]), 0)
}

// ---- money -----------------------------------------------------------------------------------------

function hireByHost(items: RawItem[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const i of items) m.set(i.sessionId, (m.get(i.sessionId) ?? 0) + i.unitPrice * i.qty)
  return m
}

export function emptyMoney(): MoneySplit { return { podTime: 0, hire: 0, total: 0, paid: 0, unpaid: 0, unpaidCount: 0 } }

/** Takings from ENDED sessions only: a running session has no final bill yet. */
export function moneyFor(sessions: RawSession[], items: RawItem[]): MoneySplit {
  const hire = hireByHost(items)
  const m = emptyMoney()
  for (const s of sessions) {
    if (s.status !== "ended") continue
    const h = hire.get(s.id) ?? 0
    const total = s.timeCharge + h
    m.podTime += s.timeCharge
    m.hire += h
    m.total += total
    if (s.settledAt) m.paid += total
    else {
      m.unpaid += total
      m.unpaidCount += 1
    }
  }
  return { podTime: round2(m.podTime), hire: round2(m.hire), total: round2(m.total), paid: round2(m.paid), unpaid: round2(m.unpaid), unpaidCount: m.unpaidCount }
}

/** Minutes a session actually ran. A running one counts up to `nowMs`. */
export function ranMinutes(s: RawSession, nowMs: number): number {
  const end = s.endedAt ? Date.parse(s.endedAt) : nowMs
  return Math.max(0, Math.round((end - Date.parse(s.startedAt)) / 60_000))
}

function topItems(items: RawItem[], limit: number): Array<{ name: string; qty: number; revenue: number }> {
  const m = new Map<string, { name: string; qty: number; revenue: number }>()
  for (const i of items) {
    const row = m.get(i.name) ?? { name: i.name, qty: 0, revenue: 0 }
    row.qty += i.qty
    row.revenue += i.unitPrice * i.qty
    m.set(i.name, row)
  }
  return [...m.values()].map((r) => ({ ...r, revenue: round2(r.revenue) })).sort((a, b) => b.revenue - a.revenue || b.qty - a.qty).slice(0, limit)
}

function busiest(hours: number[]): string | null {
  const max = Math.max(...hours)
  if (max <= 0) return null
  return `${String(hours.indexOf(max)).padStart(2, "0")}:00`
}

function hourCounts(sessions: RawSession[], tz: string): number[] {
  const out = Array.from({ length: 24 }, () => 0)
  for (const s of sessions) out[localHour(s.startedAt, tz)] += 1
  return out
}

// ---- the closing-night summary -------------------------------------------------------------------

export function buildNightSummary(input: {
  windowStart: string
  windowEnd: string
  sessions: RawSession[]
  items: RawItem[]
  checkins: RawCheckin[]
  guestsAdded: number
  tz: string
  nowMs: number
}): NightSummary {
  const ended = input.sessions.filter((s) => s.status === "ended")
  const money = moneyFor(input.sessions, input.items)
  const minutes = ended.reduce((n, s) => n + ranMinutes(s, input.nowMs), 0)
  return {
    ...money,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    sessions: input.sessions.length,
    avgSessionMinutes: ended.length ? Math.round(minutes / ended.length) : 0,
    admitted: input.checkins.filter((c) => c.result === "admitted").length,
    refused: input.checkins.filter((c) => c.result === "refused").length,
    guests: input.guestsAdded,
    busiestHour: busiest(hourCounts(input.sessions, input.tz)),
    topItems: topItems(input.items, 3),
  }
}

// ---- the range report -----------------------------------------------------------------------------

export function buildReport(input: {
  from: string
  to: string
  tz: string
  hours: LoungeHours
  pods: RawPod[]
  sessions: RawSession[]
  items: RawItem[]
  checkins: RawCheckin[]
  guestCheckIns: string[]
  nowMs: number
}): LoungeReport {
  const dates = datesBetween(input.from, input.to)
  const inRange = (iso: string) => {
    const d = businessDate(iso, input.tz)
    return d >= input.from && d <= input.to
  }
  const sessions = input.sessions.filter((s) => inRange(s.startedAt))
  const sessionIds = new Set(sessions.map((s) => s.id))
  const items = input.items.filter((i) => sessionIds.has(i.sessionId))
  const checkins = input.checkins.filter((c) => inRange(c.checkedInAt))
  const money = moneyFor(sessions, items)
  const ended = sessions.filter((s) => s.status === "ended")
  const hire = hireByHost(items)
  const billOf = (s: RawSession) => s.timeCharge + (hire.get(s.id) ?? 0)

  const day = new Map<string, ReportDay>(dates.map((d) => [d, { date: d, revenue: 0, sessions: 0, admitted: 0 }]))
  for (const s of sessions) {
    const row = day.get(businessDate(s.startedAt, input.tz))
    if (!row) continue
    row.sessions += 1
    if (s.status === "ended") row.revenue = round2(row.revenue + billOf(s))
  }
  for (const c of checkins) if (c.result === "admitted") {
    const row = day.get(businessDate(c.checkedInAt, input.tz))
    if (row) row.admitted += 1
  }

  const openMinutes = openMinutesInRange(input.hours, dates)
  const byPod: ReportPod[] = input.pods.map((p) => {
    const mine = sessions.filter((s) => s.podId === p.id)
    const minutes = mine.reduce((n, s) => n + ranMinutes(s, input.nowMs), 0)
    return {
      podId: p.id, code: p.code, zone: p.zoneName, sessions: mine.length, minutes,
      revenue: round2(mine.filter((s) => s.status === "ended").reduce((n, s) => n + billOf(s), 0)),
      utilisation: openMinutes > 0 ? Math.min(100, Math.round((minutes / openMinutes) * 100)) : null,
    }
  }).sort((a, b) => b.revenue - a.revenue || a.code.localeCompare(b.code, undefined, { numeric: true }))

  const allMinutes = byPod.reduce((n, p) => n + p.minutes, 0)
  const refusals = new Map<string, number>()
  for (const c of checkins) if (c.result === "refused") refusals.set(c.refusalReason?.trim() || "No reason given", (refusals.get(c.refusalReason?.trim() || "No reason given") ?? 0) + 1)

  const podCode = new Map(input.pods.map((p) => [p.id, p.code]))
  const unpaidBills: ReportUnpaid[] = ended
    .filter((s) => !s.settledAt && billOf(s) > 0)
    .map((s) => ({ sessionId: s.id, pod: podCode.get(s.podId) ?? "?", endedAt: s.endedAt ?? s.startedAt, amount: round2(billOf(s)) }))
    .sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt))

  return {
    ...money,
    from: input.from,
    to: input.to,
    days: dates.length,
    sessions: sessions.length,
    runningSessions: sessions.filter((s) => s.status === "active").length,
    avgSessionMinutes: ended.length ? Math.round(ended.reduce((n, s) => n + ranMinutes(s, input.nowMs), 0) / ended.length) : 0,
    avgBill: ended.length ? round2(money.total / ended.length) : 0,
    admitted: checkins.filter((c) => c.result === "admitted").length,
    refused: checkins.filter((c) => c.result === "refused").length,
    guests: input.guestCheckIns.filter(inRange).length,
    utilisation: openMinutes > 0 && input.pods.length > 0 ? Math.min(100, Math.round((allMinutes / (openMinutes * input.pods.length)) * 100)) : null,
    daily: [...day.values()],
    byHour: hourCounts(sessions, input.tz),
    byPod,
    items: topItems(items, 50),
    refusals: [...refusals.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    unpaidBills,
  }
}

// ---- CSV (opens in Excel / Sheets) ----------------------------------------------------------------

const cell = (v: string | number): string => {
  const t = String(v)
  // A leading = + - @ would be run as a formula by a spreadsheet; the apostrophe keeps it text.
  const safe = /^[=+\-@]/.test(t) && Number.isNaN(Number(t)) ? `'${t}` : t
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function reportToCsv(r: LoungeReport): string {
  const rows: Array<Array<string | number>> = [
    ["Lounge report", `${r.from} to ${r.to}`],
    [],
    ["Takings"],
    ["Pod time", r.podTime], ["Hire items", r.hire], ["Total", r.total], ["Paid", r.paid], ["Unpaid", r.unpaid], ["Unpaid bills", r.unpaidCount],
    [],
    ["Activity"],
    ["Sessions", r.sessions], ["Average session (min)", r.avgSessionMinutes], ["Average bill", r.avgBill], ["People let in", r.admitted], ["Refused", r.refused], ["Guests", r.guests],
    ["Pod utilisation %", r.utilisation ?? ""],
    [],
    ["Date", "Takings", "Sessions", "People let in"],
    ...r.daily.map((d) => [d.date, d.revenue, d.sessions, d.admitted]),
    [],
    ["Pod", "Zone", "Sessions", "Minutes", "Takings", "Utilisation %"],
    ...r.byPod.map((p) => [p.code, p.zone ?? "", p.sessions, p.minutes, p.revenue, p.utilisation ?? ""]),
    [],
    ["Hire item", "Quantity", "Takings"],
    ...r.items.map((i) => [i.name, i.qty, i.revenue]),
    [],
    ["Refusal reason", "Count"],
    ...r.refusals.map((x) => [x.reason, x.count]),
  ]
  return rows.map((row) => row.map(cell).join(",")).join("\r\n")
}

// ---- the page's other panels ----------------------------------------------------------------------

export interface ReportMembers { active: number; pending: number; expiringSoon: number; expired: number; newInRange: number; leftInRange: number }
export interface ClosingRow { id: string; closedAt: string; note: string | null; unpaidSessions: number; total: number | null; sessions: number | null; reportSentTo: number }
export interface LoungeReportPage {
  report: LoungeReport
  members: ReportMembers
  closings: ClosingRow[]
  currency: string
  timezone: string
  /** True when a very busy range hit the row limit, so the figures may be short. Pick a shorter range. */
  truncated: boolean
}

// ---- the closing report as words ---------------------------------------------------------------------

/** "R 1 234,50" style money. WhatsApp and PDFs choke on the non-breaking spaces Intl uses, so they become plain spaces. */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount).replace(/[\u00a0\u202f]/g, " ")
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

export function durationText(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`
}

/** The message the owner gets on WhatsApp when the lounge closes (inside the 24-hour window; the template carries the headline figures). */
export function closingReportText(input: { business: string; summary: NightSummary; currency: string; note: string | null; uncleanPods: number }): string {
  const { summary: n, currency: c } = input
  const lines = [
    `${input.business} has closed for the night.`,
    "",
    `Takings: ${formatMoney(n.total, c)} (pod time ${formatMoney(n.podTime, c)}, hire ${formatMoney(n.hire, c)})`,
    `Paid: ${formatMoney(n.paid, c)} · Unpaid: ${formatMoney(n.unpaid, c)}${n.unpaidCount > 0 ? ` (${n.unpaidCount} ${n.unpaidCount === 1 ? "bill" : "bills"})` : ""}`,
    `Sessions: ${n.sessions}${n.sessions > 0 ? `, average ${durationText(n.avgSessionMinutes)}` : ""}`,
    `People let in: ${n.admitted} · Refused: ${n.refused} · Guests: ${n.guests}`,
  ]
  if (n.busiestHour) lines.push(`Busiest hour: ${n.busiestHour}`)
  if (n.topItems.length > 0) lines.push(`Top hire: ${n.topItems.map((i) => `${i.name} ×${i.qty}`).join(", ")}`)
  if (input.uncleanPods > 0) lines.push(`Left un-sanitised: ${input.uncleanPods} ${input.uncleanPods === 1 ? "pod" : "pods"}`)
  if (input.note) lines.push("", `Note from staff: ${input.note}`)
  return lines.join("\n")
}
