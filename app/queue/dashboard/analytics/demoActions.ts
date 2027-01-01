// Stand-in for app/admin/analytics/actions.ts. Figures are made up (the same every time for a given date);
// today's row follows the demo's own appointments and live queue.
import { addDaysKey, dateKeyInTz } from "../../../admin/tz"
import { previousRange, resolveRange, dayCount, type AnalyticsResult, type DailyRow, type Ops, type Preset, type Range } from "../../../admin/analytics/model"
import { TZ, getDemoBookings } from "../appointments/demoActions"
import { getDemoQueue } from "../queue/demoActions"

const STAFF = ["Sipho", "Thandi", "Lwazi"]
const SERVICES = [
  { id: "cut", name: "Haircut", price: 120, minutes: 30, share: 0.46 },
  { id: "beard", name: "Beard trim", price: 70, minutes: 15, share: 0.28 },
  { id: "braids", name: "Braids", price: 350, minutes: 120, share: 0.1 },
  { id: "gel", name: "Gel set", price: 220, minutes: 60, share: 0.16 },
]

const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0)
const part = (n: number, share: number) => Math.round(n * share)
/** A steady pseudo-random 0..1 from text, so figures don't jump between refreshes. */
const noise = (text: string) => {
  const x = Math.sin([...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)) * 43758.5453
  return x - Math.floor(x)
}

function dayRow(date: string): DailyRow {
  const today = dateKeyInTz(new Date(), TZ)
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
  const busy = dow === 6 ? 1.6 : dow === 5 ? 1.3 : dow === 0 ? 0.4 : 1
  // A gently growing shop: older days are a little quieter.
  const growth = Math.max(0.6, 1 - (Date.parse(today) - Date.parse(date)) / 86_400_000 * 0.002)
  const of = (name: string, base: number) => Math.round(base * busy * growth * (0.75 + noise(name + date) * 0.5))
  const appointments = of("a", 7)
  const walkIns = of("w", 9)
  const row = {
    date,
    bookings_created: of("c", 7),
    appointments_scheduled: appointments,
    walk_ins: walkIns,
    completed_visits: part(appointments + walkIns, 0.86),
    messages_in: of("i", 24),
    messages_out: of("o", 31),
    new_customers: of("n", 2),
  }
  if (date !== today) return row
  const bookings = getDemoBookings().filter((b) => dateKeyInTz(b.startTime, TZ) === today && b.status !== "cancelled")
  const queue = getDemoQueue()
  return {
    ...row,
    appointments_scheduled: bookings.length,
    walk_ins: queue.filter((e) => e.source !== "booking").length,
    completed_visits: bookings.filter((b) => b.status === "completed").length + queue.filter((e) => e.status === "done").length,
  }
}

const peaks = (total: number) =>
  [0.05, 0.08, 0.1, 0.12, 0.11, 0.09, 0.1, 0.13, 0.14, 0.08].map((share, i) => ({ hour: 9 + i, count: part(total, share) }))

function ops(range: Range): Ops {
  const daily = Array.from({ length: dayCount(range) }, (_, i) => dayRow(addDaysKey(range.start, i)))
  const created = sum(daily, (d) => d.bookings_created)
  const scheduled = sum(daily, (d) => d.appointments_scheduled)
  const walkIns = sum(daily, (d) => d.walk_ins)
  const visits = sum(daily, (d) => d.completed_visits)
  const incoming = sum(daily, (d) => d.messages_in)
  const outgoing = sum(daily, (d) => d.messages_out)
  const newCustomers = sum(daily, (d) => d.new_customers)
  const fromBooking = part(scheduled, 0.6)
  const entries = walkIns + fromBooking
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
    dow,
    rows: daily.filter((d) => new Date(`${d.date}T12:00:00Z`).getUTCDay() === dow),
  }))
  const queueNow = getDemoQueue()
  const shifts = daily.length * STAFF.length - part(daily.length, 0.4)
  const hours = shifts * 8.5

  return {
    meta: { start: range.start, end_exclusive: range.end, timezone: TZ },
    bookings: {
      created,
      created_confirmed: part(created, 0.24),
      created_completed: part(created, 0.68),
      created_cancelled: part(created, 0.08),
      scheduled,
      scheduled_completed: part(scheduled, 0.84),
      scheduled_cancelled: part(scheduled, 0.08),
      avg_lead_hours: 31,
      by_hour: peaks(scheduled),
      by_weekday: weekdays.map((w) => ({ dow: w.dow, count: sum(w.rows, (d) => d.appointments_scheduled) })),
      by_staff: STAFF.map((name, i) => {
        const n = part(scheduled, [0.4, 0.35, 0.25][i])
        return { staff_id: `staff-${i}`, name, active: true, scheduled: n, completed: part(n, 0.84) }
      }),
    },
    queue: {
      entries,
      waiting: queueNow.filter((e) => e.status === "waiting").length,
      called: queueNow.filter((e) => e.status === "called").length,
      done: part(entries, 0.9),
      cancelled: part(entries, 0.05),
      walk_in: walkIns,
      from_booking: fromBooking,
      avg_wait_seconds: 14 * 60,
      wait_sample: part(entries, 0.9),
      avg_service_seconds: 34 * 60,
      service_sample: part(entries, 0.9),
      current_waiting: queueNow.filter((e) => e.status === "waiting").length,
      current_called: queueNow.filter((e) => e.status === "called").length,
      by_hour: peaks(entries),
      by_weekday: weekdays.map((w) => ({ dow: w.dow, count: sum(w.rows, (d) => d.walk_ins) })),
    },
    customers: {
      total_registered: 412 + newCustomers,
      registered_before_window: 412,
      new_registrations: newCustomers,
      completed_visits: visits,
      served: part(visits, 0.7),
      first_time: part(visits, 0.18),
      returning: part(visits, 0.52),
      repeat_in_period: part(visits, 0.21),
    },
    services: {
      active_count: SERVICES.length,
      inactive_count: 0,
      no_service: { bookings: 0, walk_ins: part(walkIns, 0.06) },
      items: SERVICES.map((s) => ({
        service_id: s.id, name: s.name, active: true, configured_price: s.price, duration_minutes: s.minutes,
        bookings: part(scheduled, s.share), walk_ins: part(walkIns, s.share * 0.94), queue_entries: part(entries, s.share * 0.94),
      })),
    },
    staff: {
      active_count: STAFF.length,
      clocked_in_now: 2,
      completed_shifts: shifts,
      shift_hours: hours,
      avg_shift_hours: 8.5,
      shifts_using_fallback_hours: 0,
      hours_by_staff: STAFF.map((name, i) => {
        const n = part(shifts, [0.36, 0.34, 0.3][i])
        return { staff_id: `staff-${i}`, name, shifts: n, hours: n * 8.5 }
      }),
      activity_by_category: [
        { category: "queue", count: part(entries, 1.8) },
        { category: "booking", count: part(scheduled, 1.2) },
        { category: "till", count: visits },
      ],
      recent_activity: ["Called next customer", "Completed appointment", "Recorded a sale", "Added a walk-in"].map((action, i) => ({
        at: new Date(Date.now() - (i + 1) * 17 * 60_000).toISOString(),
        category: ["queue", "booking", "till", "queue"][i],
        action,
        staff_name: STAFF[i % STAFF.length],
      })),
    },
    messaging: {
      conversations_created: part(newCustomers, 1.4),
      conversations_total: 436,
      conversations_active_in_period: part(incoming, 0.22),
      last_activity: new Date(Date.now() - 6 * 60_000).toISOString(),
      by_status: [{ status: "open", count: 14 }, { status: "resolved", count: 422 }],
      by_handling: { active: 11, handoff: 2, paused: 1, resolved: 422 },
      ai_enabled: 431,
      ai_disabled: 5,
      incoming,
      outgoing,
      by_type: [{ type: "text", count: part(incoming + outgoing, 0.72) }, { type: "interactive", count: part(incoming + outgoing, 0.28) }],
      integrations: [{ provider: "whatsapp", status: "connected" }],
    },
    daily,
  }
}

const PRICE_CENTS = 34900 // Growth plan

export async function getAnalytics(input: { preset: Preset; from?: string; to?: string; compare: boolean }): Promise<AnalyticsResult> {
  const range = resolveRange(input.preset, TZ, input)
  if ("error" in range) return { ok: false, error: range.error }
  const prevRange = input.compare ? previousRange(range) : null
  const current = ops(range)

  // The last three monthly invoices that start inside the chosen period.
  const today = dateKeyInTz(new Date(), TZ)
  const trend = [2, 1, 0]
    .map((back) => {
      const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`)
      d.setUTCMonth(d.getUTCMonth() - back)
      const start = d.toISOString().slice(0, 10)
      d.setUTCMonth(d.getUTCMonth() + 1, 0)
      return {
        invoice_id: `inv-${start}`, period_start: start, period_end: d.toISOString().slice(0, 10), plan_key: "growth",
        currency: "ZAR", status: back ? "paid" : "open", amount_cents: PRICE_CENTS, base_fee_cents: PRICE_CENTS,
        extra_staff_fee_cents: 0, visit_count: back ? 420 : current.daily.at(-1)?.completed_visits ?? 0,
        overage_visits: 0, paid_at: back ? start : null,
      }
    })
    .filter((t) => t.period_start >= range.start && t.period_start < range.end)
  const statuses = ["paid", "open"]
    .map((status) => ({ currency: "ZAR", status, count: trend.filter((t) => t.status === status).length }))
    .filter((s) => s.count)
    .map((s) => ({ ...s, amount_cents: s.count * PRICE_CENTS }))

  return {
    ok: true,
    timezone: TZ,
    currency: "ZAR",
    range,
    prevRange,
    products: { booking: true, queue: true, shisha: false, shifts: true, payroll: false },
    current,
    previous: prevRange ? ops(prevRange) : null,
    shisha: null,
    shishaPrevious: null,
    payroll: null,
    billing: {
      plan: {
        key: "growth", name: "Growth", price_cents: PRICE_CENTS, currency: "ZAR", visit_limit: null,
        visit_limit_period: "monthly", staff_limit: 5, included_staff: 5, price_per_visit_cents: null,
      },
      by_status: statuses,
      outstanding_all_time: [{ currency: "ZAR", count: 1, amount_cents: PRICE_CENTS, overdue_count: 0, overdue_amount_cents: 0 }],
      trend,
      plan_distribution: [],
      visits: { total: current.customers.completed_visits, by_source: [] },
    },
    warnings: [],
  }
}
