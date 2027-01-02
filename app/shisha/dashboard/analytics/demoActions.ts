// Stand-in for app/admin/analytics/actions.ts for a shisha-only lounge. Past days are made up (the same
// every time for a date); today follows the sessions on the demo's own Counter.
import { addDaysKey, dateKeyInTz } from "../../../admin/tz"
import { dayCount, previousRange, resolveRange, type AnalyticsResult, type Preset, type Range, type ShishaStats } from "../../../admin/analytics/model"
import { getAnalytics as baseAnalytics } from "../../../queue/dashboard/analytics/demoActions"
import type { HistoryRow } from "../../../admin/shisha/shisha-history-types"

const TZ = "Africa/Johannesburg"
const FLAVOURS = [["Double apple", 180, 0.36], ["Mint", 160, 0.24], ["Blueberry", 170, 0.22], ["Watermelon mint", 190, 0.18]] as const

let today: HistoryRow[] = []
/** The Counter's live and closed sessions. */
export const setTodaysSessions = (rows: HistoryRow[]) => void (today = rows)

const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0)
const part = (n: number, share: number) => Math.round(n * share)
const noise = (text: string) => {
  const x = Math.sin([...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)) * 43758.5453
  return x - Math.floor(x)
}
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

function day(date: string) {
  if (date === dateKeyInTz(new Date(), TZ)) return { date, sessions: today.length, refills: sum(today, (r) => r.refillCount) }
  const busy = [1.1, 0.6, 0.6, 0.8, 1, 1.5, 1.7][weekday(date)]
  const sessions = Math.round(14 * busy * (0.8 + noise(date) * 0.4))
  return { date, sessions, refills: part(sessions, 0.5 + noise(`r${date}`) * 0.3) }
}

export function shishaStats(range: Range): ShishaStats {
  const byDay = Array.from({ length: dayCount(range) }, (_, i) => day(addDaysKey(range.start, i)))
  const started = sum(byDay, (d) => d.sessions)
  const refills = sum(byDay, (d) => d.refills)
  const includesToday = byDay.some((d) => d.date === dateKeyInTz(new Date(), TZ))
  const open = includesToday ? today.filter((r) => r.status === "live").length : 0
  const completed = Math.max(started - open, 0)
  const refillRevenue = refills * 40
  const products = FLAVOURS.map(([name, price, share]) => ({ name, sessions: part(completed, share), amount: part(completed, share) * price }))
  const revenue = sum(products, (p) => p.amount) + refillRevenue
  return {
    sessions_started: started,
    sessions_completed: completed,
    sessions_open: open,
    refills,
    revenue,
    refill_revenue: refillRevenue,
    avg_session_value: completed ? Math.round(revenue / completed) : null,
    by_day: byDay,
    by_hour: [0.04, 0.06, 0.09, 0.14, 0.2, 0.22, 0.17, 0.08].map((share, i) => ({ hour: 16 + i, count: part(started, share) })),
    by_weekday: [0, 1, 2, 3, 4, 5, 6].map((dow) => ({ dow, count: sum(byDay.filter((d) => weekday(d.date) === dow), (d) => d.sessions) })),
    by_payment: [["card", 0.58], ["cash", 0.3], ["eft", 0.12]].map(([method, share]) => ({
      method: method as string, count: part(completed, share as number), amount: part(revenue, share as number),
    })),
    by_product: products,
  }
}

export async function getAnalytics(input: { preset: Preset; from?: string; to?: string; compare: boolean }): Promise<AnalyticsResult> {
  const range = resolveRange(input.preset, TZ, input)
  if ("error" in range) return { ok: false, error: range.error }
  const base = await baseAnalytics(input)
  if (!base.ok) return base
  const shisha = shishaStats(range)
  const before = input.compare ? shishaStats(previousRange(range)) : null
  const ops = (o: typeof base.current, s: ShishaStats): typeof base.current => ({
    ...o,
    customers: { ...o.customers, completed_visits: s.sessions_completed, served: part(s.sessions_completed, 0.6), first_time: part(s.sessions_completed, 0.15), returning: part(s.sessions_completed, 0.45), repeat_in_period: part(s.sessions_completed, 0.2) },
    staff: {
      ...o.staff,
      activity_by_category: [{ category: "shisha", count: s.sessions_started * 3 }],
      recent_activity: o.staff.recent_activity.map((a, i) => ({ ...a, category: "shisha", action: ["Started a session", "Changed coals", "Closed a session", "Sent a floor order"][i % 4] })),
    },
    services: { active_count: 0, inactive_count: 0, no_service: { bookings: 0, walk_ins: 0 }, items: [] },
  })
  return {
    ...base,
    products: { booking: false, queue: false, shisha: true, shifts: true, payroll: false },
    current: ops(base.current, shisha),
    previous: base.previous && before ? ops(base.previous, before) : null,
    shisha,
    shishaPrevious: before,
    billing: null, // invoices are on Billing & Plans
  }
}
