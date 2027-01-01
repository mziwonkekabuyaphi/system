"use client"

// The real History & close-out screen, answering from the demo's closed sessions instead of the database.

import { useMemo, useRef } from "react"
import { HistoryApi, ShishaHistory } from "../../admin/shisha/ShishaHistory"
import type { DayClose, DayReport, HistoryFilters, HistoryRow } from "../../admin/shisha/shisha-history-types"
import { dateKeyInTz } from "../../admin/tz"
import type { ShishaDemo } from "./demoState"

const TZ = "Africa/Johannesburg"
const START = 6 // the lounge day starts at 06:00
const dayOf = (iso: string) => dateKeyInTz(new Date(new Date(iso).getTime() - START * 3_600_000), TZ)
const sum = <T,>(list: T[], pick: (x: T) => number) => list.reduce((t, x) => t + pick(x), 0)
const group = (list: HistoryRow[], key: (r: HistoryRow) => string) =>
  [...new Set(list.map(key))].map((name) => ({ name, rows: list.filter((r) => key(r) === name) }))

export function HistoryDemo({ demo }: { demo: ShishaDemo }) {
  const ref = useRef(demo)
  ref.current = demo
  const closes = useRef<Record<string, DayClose>>({})

  const api = useMemo(() => {
    const allRows = (): HistoryRow[] => [
      ...ref.current.snap.sessions.map((s) => ({
        id: s.id, startedAt: s.startTime, endedAt: null, status: "live", customerName: s.customerName,
        customerPhone: s.customerPhone, flavourName: s.flavourName, deviceCode: s.deviceCode, stationName: s.stationName,
        refillCount: s.refillCount, refillTotal: s.refillTotal, total: s.totalAmount, tip: 0, tipMethod: null,
        tipStaffName: null, paymentMethod: s.paymentMethod,
      })),
      ...ref.current.closed,
    ]

    function filtered(f: HistoryFilters) {
      const { flavours, stations } = ref.current.snap
      const flavour = flavours.find((x) => x.id === f.productId)?.name
      const station = stations.find((x) => x.id === f.stationId)?.name
      const q = f.search.trim().toLowerCase()
      return allRows().filter(
        (r) =>
          dayOf(r.startedAt) >= f.fromDay && dayOf(r.startedAt) <= f.toDay &&
          (!flavour || r.flavourName === flavour) && (!station || r.stationName === station) &&
          (!f.paymentMethod || (r.paymentMethod ?? "none") === f.paymentMethod) &&
          (f.status === "all" || r.status === f.status) &&
          (!q || `${r.customerName ?? ""} ${r.customerPhone ?? ""}`.toLowerCase().includes(q)),
      )
    }

    function report(day: string): DayReport {
      const started = allRows().filter((r) => dayOf(r.startedAt) === day)
      const done = started.filter((r) => r.status === "completed")
      const revenue = sum(done, (r) => r.total)
      const cash = sum(done.filter((r) => r.paymentMethod === "cash"), (r) => r.total)
      const cashTips = sum(done.filter((r) => r.tipMethod === "cash"), (r) => r.tip)
      const from = new Date(`${day}T0${START}:00:00+02:00`)
      return {
        day, windowStart: from.toISOString(), windowEnd: new Date(from.getTime() + 86_400_000).toISOString(),
        timezone: TZ, currency: "ZAR", startHour: START,
        sessionsStarted: started.length, sessionsCompleted: done.length, sessionsOpen: started.length - done.length,
        refills: sum(done, (r) => r.refillCount), revenue, refillRevenue: sum(done, (r) => r.refillTotal),
        avgSessionValue: done.length ? revenue / done.length : null, tips: sum(done, (r) => r.tip),
        byPayment: group(done, (r) => r.paymentMethod ?? "none").map((g) => ({
          method: g.name, sessions: g.rows.length, revenue: sum(g.rows, (r) => r.total), tips: sum(g.rows, (r) => r.tip),
        })),
        tipsByStaff: group(done.filter((r) => r.tip > 0), (r) => r.tipStaffName ?? "Unassigned").map((g) => ({
          staffId: g.name, name: g.name, tips: sum(g.rows, (r) => r.tip), sessions: g.rows.length,
        })),
        topFlavours: group(done, (r) => r.flavourName)
          .map((g) => ({ name: g.name, sessions: g.rows.length, revenue: sum(g.rows, (r) => r.total) }))
          .sort((a, b) => b.sessions - a.sessions),
        byHour: Array.from({ length: 24 }, (_, i) => {
          const hour = (START + i) % 24
          return { hour, sessions: started.filter((r) => (new Date(r.startedAt).getUTCHours() + 2) % 24 === hour).length }
        }),
        coalsUsed: null, expectedCash: cash + cashTips, unrecordedRevenue: 0, close: closes.current[day] ?? null,
      }
    }

    const value: React.ContextType<typeof HistoryApi> = {
      async loadShishaHistory(f, page) {
        const rows = filtered(f)
        const done = rows.filter((r) => r.status === "completed")
        return {
          ok: true,
          data: {
            rows: rows.slice((page - 1) * 50, page * 50), page, pageSize: 50, matching: rows.length,
            totals: { sessions: rows.length, completed: done.length, refills: sum(rows, (r) => r.refillCount), revenue: sum(done, (r) => r.total), tips: sum(done, (r) => r.tip) },
            totalsTruncated: false, timezone: TZ, currency: "ZAR",
          },
        }
      },
      async exportShishaHistoryCsv(f) {
        const rows = filtered(f)
        const csv = ["Started,Hookah,Station,Flavour,Total,Tip,Paid by", ...rows.map((r) => [r.startedAt, r.deviceCode, r.stationName ?? "", r.flavourName, r.total, r.tip, r.paymentMethod ?? ""].join(","))].join("\n")
        return { ok: true, csv, filename: "shisha-demo-history.csv", rows: rows.length, truncated: false }
      },
      async loadDayReport(day) {
        const today = dayOf(new Date().toISOString())
        return { ok: true, today, report: report(day ?? today) }
      },
      async saveDayClose({ day, countedCash, note }) {
        closes.current[day] = { countedCash, expectedCash: report(day).expectedCash, note: note ?? null, closedByName: "Demo manager", closedAt: new Date().toISOString() }
        return { ok: true, report: report(day) }
      },
      async loadFlavourProfit(fromDay, toDay) {
        const done = ref.current.closed.filter((r) => dayOf(r.startedAt) >= fromDay && dayOf(r.startedAt) <= toDay)
        // Sample cost: 20 g a session at R1,75 a gram.
        const lines = group(done, (r) => r.flavourName).map((g) => {
          const revenue = sum(g.rows, (r) => r.total)
          const tobaccoCost = g.rows.length * 35
          return {
            productId: g.name, name: g.name, sessions: g.rows.length, revenue, discounts: 0, gramsUsed: g.rows.length * 20,
            tobaccoCost, profit: revenue - tobaccoCost, marginPercent: ((revenue - tobaccoCost) / revenue) * 100,
          }
        })
        const total = sum(lines, (l) => l.revenue)
        return { ok: true, report: { fromDay, toDay, lines, totalRevenue: total, totalDiscounts: 0, knownProfit: sum(lines, (l) => l.profit), knownRevenue: total } }
      },
    }
    return value
  }, [])

  const { snap } = demo
  return (
    <HistoryApi.Provider value={api}>
      <ShishaHistory timezone={TZ} currency="ZAR" startHour={START} canOperate flavours={snap.flavours} stations={snap.stations} shopName={snap.shopName} />
    </HistoryApi.Provider>
  )
}
