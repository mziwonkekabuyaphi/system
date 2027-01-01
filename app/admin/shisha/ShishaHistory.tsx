// app/admin/shisha/ShishaHistory.tsx
//
// Shisha > History & close-out. Two views on one page:
//   * Sessions: every past session, filtered by date range / flavour / station / payment / status / customer,
//     with totals and a CSV export.
//   * End of day: the close-out report for one business day (money by payment method, tips per staff,
//     top flavours, busiest hours) plus the cash count (expected vs counted).
//
// It loads its own data through ./history-actions.ts (the server re-checks permission and module on every
// call), so ShishaManager only passes what it already has: timezone, currency, the flavour / station lists
// for the filters, and whether the person may save a cash count.
"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"

import { BRAND_BG, BRAND_ON } from "@/components/admin/brand"

import { addDaysKey, dateKeyInTz } from "../tz"
import { exportShishaHistoryCsv, loadDayReport, loadFlavourProfit, loadShishaHistory, saveDayClose } from "./history-actions"
import type { DayReport, FlavourProfitReport, HistoryFilters, HistoryPage, HistoryRow } from "./shisha-history-types"
import { PAYMENT_METHODS, paymentMethodLabel, type ShishaFlavour, type ShishaStation } from "./shisha-types"

const CARD = "rounded-lg border border-line bg-card"
const FIELD = "w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none focus:border-ink"
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `rounded-md ${BRAND_BG} ${BRAND_ON} px-3 py-1.5 text-sm font-medium hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const TAB_ON = "border-ink bg-ink text-card"
const TAB_OFF = "border-line-strong bg-card text-ink hover:bg-tint"
const LABEL = "text-xs font-semibold uppercase tracking-wider text-ink-muted"

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

/** "Not recorded" for the placeholder method the report uses. */
function methodLabel(method: string | null): string {
  if (!method || method === "none") return "Not recorded"
  return paymentMethodLabel(method) ?? method
}

/** The business day an instant belongs to (before the start hour it is still yesterday's). */
function businessToday(timezone: string, startHour: number): string {
  return dateKeyInTz(new Date(Date.now() - startHour * 3_600_000), timezone)
}

function prettyDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  return d.toLocaleDateString("en-ZA", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })
}

/** Where this screen gets its data. The public demo swaps in sample data. */
export const HistoryApi = createContext({ exportShishaHistoryCsv, loadDayReport, loadFlavourProfit, loadShishaHistory, saveDayClose })

export function ShishaHistory({
  timezone,
  currency,
  startHour,
  canOperate,
  flavours,
  stations,
  shopName,
}: {
  timezone: string
  currency: string
  /** shisha_settings.business_day_start_hour */
  startHour: number
  /** May save the cash count (shisha.operate). */
  canOperate: boolean
  flavours: ShishaFlavour[]
  stations: ShishaStation[]
  shopName: string
}) {
  const [view, setView] = useState<"sessions" | "day" | "profit">("sessions")
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="History views">
        <button
          type="button"
          role="tab"
          aria-selected={view === "sessions"}
          onClick={() => setView("sessions")}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium ${view === "sessions" ? TAB_ON : TAB_OFF}`}
        >
          Sessions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "day"}
          onClick={() => setView("day")}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium ${view === "day" ? TAB_ON : TAB_OFF}`}
        >
          End of day
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "profit"}
          onClick={() => setView("profit")}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium ${view === "profit" ? TAB_ON : TAB_OFF}`}
        >
          Flavour profit
        </button>
      </div>

      {view === "sessions" ? (
        <SessionsHistory timezone={timezone} currency={currency} startHour={startHour} flavours={flavours} stations={stations} />
      ) : view === "profit" ? (
        <FlavourProfit timezone={timezone} currency={currency} startHour={startHour} />
      ) : (
        <EndOfDay timezone={timezone} currency={currency} startHour={startHour} canOperate={canOperate} shopName={shopName} />
      )}
    </div>
  )
}

// ============================================================================
// Sessions history
// ============================================================================

function SessionsHistory({
  timezone,
  currency,
  startHour,
  flavours,
  stations,
}: {
  timezone: string
  currency: string
  startHour: number
  flavours: ShishaFlavour[]
  stations: ShishaStation[]
}) {
  const { loadShishaHistory, exportShishaHistoryCsv } = useContext(HistoryApi)
  const today = businessToday(timezone, startHour)
  const [filters, setFilters] = useState<HistoryFilters>({
    fromDay: addDaysKey(today, -6),
    toDay: today,
    productId: "",
    paymentMethod: "",
    stationId: "",
    status: "all",
    search: "",
  })
  const [searchInput, setSearchInput] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<HistoryPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // Only the newest request may update the screen (a slow older one is ignored).
  const requestId = useRef(0)

  // The search box waits for a pause in typing before it asks the server.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === searchInput.trim() ? f : { ...f, search: searchInput.trim() }))
      setPage(1)
    }, 350)
    return () => clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const result = await loadShishaHistory(filters, page)
      if (id !== requestId.current) return
      if (result.ok) setData(result.data)
      else setError(result.error)
    } catch {
      if (id === requestId.current) setError("Couldn't reach the server.")
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [filters, page])

  useEffect(() => {
    void load()
  }, [load])

  function change(patch: Partial<HistoryFilters>) {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(1)
  }

  function quick(from: string, to: string) {
    change({ fromDay: from, toDay: to })
  }

  async function exportCsv() {
    setExporting(true)
    setNote(null)
    try {
      const result = await exportShishaHistoryCsv(filters)
      if (!result.ok) {
        setNote(result.error)
        return
      }
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = result.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setNote(
        result.truncated
          ? `Exported the first ${result.rows.toLocaleString("en-ZA")} sessions. Pick a shorter date range to get the rest.`
          : `Exported ${result.rows.toLocaleString("en-ZA")} sessions.`,
      )
    } catch {
      setNote("Couldn't reach the server.")
    } finally {
      setExporting(false)
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.matching / data.pageSize)) : 1

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3 p-4`}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} onClick={() => quick(today, today)}>
            Today
          </button>
          <button type="button" className={BTN} onClick={() => quick(addDaysKey(today, -1), addDaysKey(today, -1))}>
            Yesterday
          </button>
          <button type="button" className={BTN} onClick={() => quick(addDaysKey(today, -6), today)}>
            Last 7 days
          </button>
          <button type="button" className={BTN} onClick={() => quick(`${today.slice(0, 8)}01`, today)}>
            This month
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">From</span>
            <input
              type="date"
              value={filters.fromDay}
              max={filters.toDay}
              onChange={(e) => e.target.value && change({ fromDay: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">To</span>
            <input
              type="date"
              value={filters.toDay}
              min={filters.fromDay}
              max={today}
              onChange={(e) => e.target.value && change({ toDay: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">Flavour</span>
            <select value={filters.productId} onChange={(e) => change({ productId: e.target.value })} className={FIELD}>
              <option value="">All flavours</option>
              {flavours.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">Station</span>
            <select value={filters.stationId} onChange={(e) => change({ stationId: e.target.value })} className={FIELD}>
              <option value="">All stations</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">Paid by</span>
            <select value={filters.paymentMethod} onChange={(e) => change({ paymentMethod: e.target.value })} className={FIELD}>
              <option value="">Any</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
              <option value="none">Not recorded</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-ink-muted">Status</span>
            <select
              value={filters.status}
              onChange={(e) => change({ status: e.target.value as HistoryFilters["status"] })}
              className={FIELD}
            >
              <option value="all">All</option>
              <option value="completed">Finished</option>
              <option value="live">Still running</option>
            </select>
          </label>
          <label className="space-y-1 text-sm sm:col-span-2">
            <span className="text-ink-muted">Customer name or phone</span>
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search…"
              className={FIELD}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={BTN} disabled={exporting || loading || !data || data.matching === 0} onClick={() => void exportCsv()}>
            {exporting ? "Preparing…" : "Download CSV"}
          </button>
          {note && <span className="text-sm text-ink-muted">{note}</span>}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-accent/10 px-3 py-2 text-sm text-accent">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Sessions" value={String(data.totals.sessions)} />
            <Stat label="Finished" value={String(data.totals.completed)} />
            <Stat label="Revenue" value={formatMoney(data.totals.revenue, currency)} hint="finished sessions" />
            <Stat label="Tips" value={formatMoney(data.totals.tips, currency)} />
            <Stat label="Refills" value={String(data.totals.refills)} />
          </div>
          {data.totalsTruncated && (
            <p className="text-xs text-warn">
              More than 10 000 sessions match, so the totals cover only the first 10 000. Pick a shorter range.
            </p>
          )}

          {data.rows.length === 0 ? (
            <p className={`${CARD} px-4 py-8 text-center text-sm text-ink-muted`}>
              {loading ? "Loading…" : "No sessions match these filters."}
            </p>
          ) : (
            <div className={`${CARD} overflow-x-auto ${loading ? "opacity-60" : ""}`}>
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-line text-xs uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">When</th>
                    <th className="px-3 py-2 font-semibold">Customer</th>
                    <th className="px-3 py-2 font-semibold">Flavour</th>
                    <th className="px-3 py-2 font-semibold">Hookah</th>
                    <th className="px-3 py-2 text-right font-semibold">Refills</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="px-3 py-2 text-right font-semibold">Tip</th>
                    <th className="px-3 py-2 font-semibold">Paid by</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <HistoryLine key={r.id} row={r} timezone={data.timezone} currency={data.currency} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
            <span>
              {data.matching === 0
                ? ""
                : `Showing ${(data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.matching)} of ${data.matching.toLocaleString("en-ZA")}`}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className={BTN} disabled={loading || page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span>
                Page {data.page} of {pages}
              </span>
              <button type="button" className={BTN} disabled={loading || page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        </>
      )}
      {!data && !error && <p className={`${CARD} px-4 py-8 text-center text-sm text-ink-muted`}>Loading…</p>}
    </div>
  )
}

function HistoryLine({ row, timezone, currency }: { row: HistoryRow; timezone: string; currency: string }) {
  const when = new Date(row.startedAt)
  const date = when.toLocaleDateString("en-ZA", { timeZone: timezone, day: "numeric", month: "short" })
  const time = when.toLocaleTimeString("en-ZA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false })
  const live = row.status !== "completed"
  return (
    <tr className="border-b border-line last:border-0">
      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
        {date} · {time}
      </td>
      <td className="px-3 py-2">
        {row.customerName ?? row.customerPhone ?? <span className="text-ink-muted">Walk-in</span>}
        {row.customerName && row.customerPhone && <span className="block text-xs text-ink-muted">{row.customerPhone}</span>}
      </td>
      <td className="px-3 py-2">{row.flavourName}</td>
      <td className="px-3 py-2">
        {row.deviceCode}
        {row.stationName && <span className="block text-xs text-ink-muted">{row.stationName}</span>}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">{row.refillCount}</td>
      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(row.total, currency)}</td>
      <td className="px-3 py-2 text-right tabular-nums">
        {row.tip > 0 ? (
          <>
            {formatMoney(row.tip, currency)}
            {row.tipStaffName && <span className="block text-xs text-ink-muted">{row.tipStaffName}</span>}
          </>
        ) : (
          <span className="text-ink-muted">–</span>
        )}
      </td>
      <td className="px-3 py-2">{live && !row.paymentMethod ? <span className="text-ink-muted">–</span> : methodLabel(row.paymentMethod)}</td>
      <td className="px-3 py-2">
        <span className={`rounded-full px-2 py-0.5 text-xs ${live ? "bg-warn/10 text-warn" : "bg-success/10 text-success"}`}>
          {live ? "Running" : "Finished"}
        </span>
      </td>
    </tr>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className={`${CARD} px-4 py-3`}>
      <p className={LABEL}>{label}</p>
      <p className="mt-1 font-[family-name:var(--font-admin-serif)] text-xl tabular-nums text-ink">{value}</p>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}

// ============================================================================
// End of day
// ============================================================================

function EndOfDay({
  timezone,
  currency,
  startHour,
  canOperate,
  shopName,
}: {
  timezone: string
  currency: string
  startHour: number
  canOperate: boolean
  shopName: string
}) {
  const { loadDayReport, saveDayClose } = useContext(HistoryApi)
  const [day, setDay] = useState<string>(() => businessToday(timezone, startHour))
  const [today, setToday] = useState<string>(() => businessToday(timezone, startHour))
  const [report, setReport] = useState<DayReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)

  const [counted, setCounted] = useState("")
  const [closeNote, setCloseNote] = useState("")
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ text: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const result = await loadDayReport(day)
      if (id !== requestId.current) return
      if (result.ok) {
        setReport(result.report)
        setToday(result.today)
        // Pre-fill the form with the saved count, if there is one.
        setCounted(result.report.close ? String(result.report.close.countedCash) : "")
        setCloseNote(result.report.close?.note ?? "")
        setSaveMessage(null)
      } else {
        setError(result.error)
      }
    } catch {
      if (id === requestId.current) setError("Couldn't reach the server.")
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [day])

  useEffect(() => {
    void load()
  }, [load])

  const countedNumber = Number(counted.replace(",", "."))
  const countedValid = counted.trim() !== "" && Number.isFinite(countedNumber) && countedNumber >= 0

  async function save() {
    if (!report || !countedValid) return
    setSaving(true)
    setSaveMessage(null)
    try {
      const result = await saveDayClose({ day: report.day, countedCash: countedNumber, note: closeNote })
      if (result.ok) {
        setReport(result.report)
        setSaveMessage({ text: "Cash count saved.", ok: true })
      } else {
        setSaveMessage({ text: result.error, ok: false })
      }
    } catch {
      setSaveMessage({ text: "Couldn't reach the server.", ok: false })
    } finally {
      setSaving(false)
    }
  }

  const peak = report ? Math.max(1, ...report.byHour.map((h) => h.sessions)) : 1

  return (
    <div className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-end gap-3 p-4`}>
        <button type="button" className={BTN} onClick={() => setDay((d) => addDaysKey(d, -1))} disabled={loading}>
          ← Previous day
        </button>
        <label className="space-y-1 text-sm">
          <span className="text-ink-muted">Business day</span>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && setDay(e.target.value > today ? today : e.target.value)}
            className={FIELD}
          />
        </label>
        <button type="button" className={BTN} onClick={() => setDay((d) => addDaysKey(d, 1))} disabled={loading || day >= today}>
          Next day →
        </button>
        {day !== today && (
          <button type="button" className={BTN} onClick={() => setDay(today)} disabled={loading}>
            Today
          </button>
        )}
        <button type="button" className={`${BTN} ml-auto`} disabled={!report || loading} onClick={() => report && printReport(report, shopName)}>
          Print
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-accent/10 px-3 py-2 text-sm text-accent">
          {error}
        </p>
      )}
      {!report && !error && <p className={`${CARD} px-4 py-8 text-center text-sm text-ink-muted`}>Loading…</p>}

      {report && (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          <div>
            <h3 className="font-[family-name:var(--font-admin-serif)] text-lg text-ink">{prettyDay(report.day)}</h3>
            <p className="text-xs text-ink-muted">
              {report.startHour === 0
                ? "Midnight to midnight"
                : `From ${String(report.startHour).padStart(2, "0")}:00 to ${String(report.startHour).padStart(2, "0")}:00 the next morning`}
              , shop time. A session belongs to the day it started.
            </p>
          </div>

          {report.sessionsOpen > 0 && (
            <p className="rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
              {report.sessionsOpen} {report.sessionsOpen === 1 ? "session is" : "sessions are"} still running. They are not in the
              money figures yet. End them first, then check this report again.
            </p>
          )}
          {report.unrecordedRevenue > 0 && (
            <p className="rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
              {formatMoney(report.unrecordedRevenue, currency)} was taken without a payment method. It can’t be matched to the cash
              drawer or the card machine.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat label="Sessions" value={String(report.sessionsCompleted)} hint={`${report.sessionsStarted} started`} />
            <Stat label="Revenue" value={formatMoney(report.revenue, currency)} />
            <Stat label="Tips" value={formatMoney(report.tips, currency)} />
            <Stat label="Refills" value={String(report.refills)} hint={formatMoney(report.refillRevenue, currency)} />
            <Stat
              label="Average session"
              value={report.avgSessionValue === null ? "–" : formatMoney(report.avgSessionValue, currency)}
            />
            <Stat label="Coals used" value={report.coalsUsed === null ? "–" : String(report.coalsUsed)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className={`${CARD} overflow-x-auto`}>
              <h4 className={`${LABEL} px-4 pt-3`}>Money by payment method</h4>
              {report.byPayment.length === 0 ? (
                <p className="px-4 py-6 text-sm text-ink-muted">No finished sessions this day.</p>
              ) : (
                <table className="mt-2 w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-1 font-semibold">Method</th>
                      <th className="px-4 py-1 text-right font-semibold">Sessions</th>
                      <th className="px-4 py-1 text-right font-semibold">Revenue</th>
                      <th className="px-4 py-1 text-right font-semibold">Tips</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.byPayment.map((l) => (
                      <tr key={l.method} className="border-t border-line">
                        <td className="px-4 py-2">{methodLabel(l.method)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{l.sessions}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatMoney(l.revenue, currency)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{l.tips > 0 ? formatMoney(l.tips, currency) : "–"}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-line font-medium">
                      <td className="px-4 py-2">Total</td>
                      <td className="px-4 py-2 text-right tabular-nums">{report.sessionsCompleted}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatMoney(report.revenue, currency)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatMoney(report.tips, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>

            <div className={`${CARD} space-y-3 p-4`}>
              <h4 className={LABEL}>Cash count</h4>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-ink-muted">Cash the till should hold</span>
                <span className="font-[family-name:var(--font-admin-serif)] text-xl tabular-nums text-ink">
                  {formatMoney(report.expectedCash, currency)}
                </span>
              </div>
              <p className="text-xs text-ink-muted">Cash sessions plus cash tips for this day. Card and EFT are not in the till.</p>

              {canOperate ? (
                <>
                  <label className="block space-y-1 text-sm">
                    <span className="text-ink-muted">Cash you counted</span>
                    <input
                      value={counted}
                      onChange={(e) => setCounted(e.target.value)}
                      inputMode="decimal"
                      placeholder="0.00"
                      className={FIELD}
                    />
                  </label>
                  {countedValid && <Difference expected={report.expectedCash} counted={countedNumber} currency={currency} />}
                  <label className="block space-y-1 text-sm">
                    <span className="text-ink-muted">Note (optional)</span>
                    <input value={closeNote} maxLength={300} onChange={(e) => setCloseNote(e.target.value)} className={FIELD} />
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className={BTN_PRIMARY} disabled={saving || !countedValid} onClick={() => void save()}>
                      {saving ? "Saving…" : report.close ? "Update count" : "Save count"}
                    </button>
                    {saveMessage && <span className={`text-sm ${saveMessage.ok ? "text-success" : "text-accent"}`}>{saveMessage.text}</span>}
                  </div>
                </>
              ) : report.close ? null : (
                <p className="text-sm text-ink-muted">Nobody has saved a cash count for this day yet.</p>
              )}

              {report.close && (
                <p className="rounded-md bg-tint px-3 py-2 text-xs text-ink-soft">
                  Saved count: {formatMoney(report.close.countedCash, currency)} against {formatMoney(report.close.expectedCash, currency)}{" "}
                  expected
                  {report.close.closedByName ? ` by ${report.close.closedByName}` : ""} on{" "}
                  {new Date(report.close.closedAt).toLocaleString("en-ZA", {
                    timeZone: timezone,
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  })}
                  .{report.close.note ? ` “${report.close.note}”` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className={`${CARD} overflow-x-auto`}>
              <h4 className={`${LABEL} px-4 pt-3`}>Tips by staff</h4>
              {report.tipsByStaff.length === 0 ? (
                <p className="px-4 py-6 text-sm text-ink-muted">No tips this day.</p>
              ) : (
                <table className="mt-2 w-full text-left text-sm">
                  <tbody>
                    {report.tipsByStaff.map((l) => (
                      <tr key={l.staffId ?? "unassigned"} className="border-t border-line">
                        <td className="px-4 py-2">{l.name}</td>
                        <td className="px-4 py-2 text-right text-ink-muted">
                          {l.sessions} {l.sessions === 1 ? "tip" : "tips"}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatMoney(l.tips, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className={`${CARD} overflow-x-auto`}>
              <h4 className={`${LABEL} px-4 pt-3`}>Top flavours</h4>
              {report.topFlavours.length === 0 ? (
                <p className="px-4 py-6 text-sm text-ink-muted">No sessions this day.</p>
              ) : (
                <table className="mt-2 w-full text-left text-sm">
                  <tbody>
                    {report.topFlavours.map((l) => (
                      <tr key={l.name} className="border-t border-line">
                        <td className="px-4 py-2">{l.name}</td>
                        <td className="px-4 py-2 text-right text-ink-muted">{l.sessions}×</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatMoney(l.revenue, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className={`${CARD} p-4`}>
            <h4 className={LABEL}>Sessions started per hour</h4>
            <div className="mt-3 flex h-28 items-end gap-1" role="img" aria-label="Sessions started per hour of the business day">
              {report.byHour.map((h) => (
                <div key={h.hour} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <div
                    className={`w-full rounded-t ${h.sessions > 0 ? BRAND_BG : "bg-line"}`}
                    style={{ height: `${h.sessions > 0 ? Math.max(8, (h.sessions / peak) * 100) : 4}%` }}
                    title={`${String(h.hour).padStart(2, "0")}:00 · ${h.sessions} ${h.sessions === 1 ? "session" : "sessions"}`}
                  />
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-1 text-[10px] text-ink-muted">
              {report.byHour.map((h, i) => (
                <span key={h.hour} className="flex-1 text-center">
                  {i % 3 === 0 ? String(h.hour).padStart(2, "0") : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Difference({ expected, counted, currency }: { expected: number; counted: number; currency: string }) {
  const diff = Math.round((counted - expected) * 100) / 100
  if (diff === 0) return <p className="rounded-md bg-success/10 px-3 py-2 text-sm text-success">The count matches exactly.</p>
  return (
    <p className={`rounded-md px-3 py-2 text-sm ${diff < 0 ? "bg-accent/10 text-accent" : "bg-warn/10 text-warn"}`}>
      {diff < 0
        ? `Short by ${formatMoney(Math.abs(diff), currency)}`
        : `Over by ${formatMoney(diff, currency)}`}
      .
    </p>
  )
}

// ---- print ---------------------------------------------------------------------

const esc = (v: string): string =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Opens a clean copy of the report in a new window and prints it (the admin screen itself has menus around it). */
function printReport(r: DayReport, shopName: string) {
  const money = (n: number) => formatMoney(n, r.currency)
  const rows = (items: string[][]) => items.map((cells) => `<tr>${cells.map((c, i) => `<td class="${i > 0 ? "r" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")
  const diff = r.close ? Math.round((r.close.countedCash - r.close.expectedCash) * 100) / 100 : null

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>End of day ${esc(r.day)}</title>
<style>
  body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#111}
  h1{font-size:20px;margin:0 0 2px} h2{font-size:14px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.05em;color:#555}
  table{border-collapse:collapse;width:100%} td{padding:4px 6px;border-bottom:1px solid #ddd} td.r{text-align:right}
  .muted{color:#666} .warn{background:#fff3cd;padding:6px 8px;margin:8px 0}
</style></head><body>
<h1>${esc(shopName || "Shisha")} · End of day</h1>
<div class="muted">${esc(prettyDay(r.day))}</div>
${r.sessionsOpen > 0 ? `<div class="warn">${r.sessionsOpen} session(s) were still running and are not included in the money figures.</div>` : ""}
<h2>Summary</h2>
<table>${rows([
    ["Sessions finished", String(r.sessionsCompleted)],
    ["Revenue", money(r.revenue)],
    ["Tips", money(r.tips)],
    ["Refills", String(r.refills)],
    ["Coals used", r.coalsUsed === null ? "-" : String(r.coalsUsed)],
  ])}</table>
<h2>Money by payment method</h2>
<table>${rows([
    ["Method", "Sessions · Revenue · Tips"],
    ...r.byPayment.map((l) => [methodLabel(l.method), `${l.sessions} · ${money(l.revenue)} · ${money(l.tips)}`]),
  ])}</table>
<h2>Tips by staff</h2>
<table>${rows(r.tipsByStaff.length ? r.tipsByStaff.map((l) => [l.name, money(l.tips)]) : [["No tips", ""]])}</table>
<h2>Cash count</h2>
<table>${rows([
    ["Cash the till should hold", money(r.expectedCash)],
    ...(r.close
      ? [
          ["Cash counted", money(r.close.countedCash)],
          ["Difference", diff === 0 ? "None" : diff! < 0 ? `Short ${money(Math.abs(diff!))}` : `Over ${money(diff!)}`],
        ]
      : [["Cash counted", "Not saved yet"]]),
  ])}</table>
${r.close?.note ? `<p class="muted">Note: ${esc(r.close.note)}</p>` : ""}
<p class="muted">Signed: ______________________</p>
<script>window.onload=function(){window.print()}</script>
</body></html>`

  const w = window.open("", "_blank", "width=800,height=900")
  if (!w) {
    window.alert("Allow pop-ups for this site to print the report.")
    return
  }
  w.document.open()
  w.document.write(html)
  w.document.close()
}


// ============================================================================
// Flavour profit
// ============================================================================

function FlavourProfit({ timezone, currency, startHour }: { timezone: string; currency: string; startHour: number }) {
  const { loadFlavourProfit } = useContext(HistoryApi)
  const today = businessToday(timezone, startHour)
  const [fromDay, setFromDay] = useState(addDaysKey(today, -29))
  const [toDay, setToDay] = useState(today)
  const [report, setReport] = useState<FlavourProfitReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const result = await loadFlavourProfit(fromDay, toDay)
      if (id !== requestId.current) return
      if (result.ok) setReport(result.report)
      else setError(result.error)
    } catch {
      if (id === requestId.current) setError("Couldn't reach the server.")
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [fromDay, toDay])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className={LABEL}>From</span>
          <input type="date" value={fromDay} max={toDay} onChange={(e) => e.target.value && setFromDay(e.target.value)} className={FIELD} />
        </label>
        <label className="space-y-1 text-sm">
          <span className={LABEL}>To</span>
          <input type="date" value={toDay} min={fromDay} max={today} onChange={(e) => e.target.value && setToDay(e.target.value)} className={FIELD} />
        </label>
        <button type="button" onClick={() => void load()} disabled={loading} className={BTN}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error && <p className="rounded-md bg-accent/10 px-3 py-2 text-sm text-accent">{error}</p>}
      {report && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Revenue" value={formatMoney(report.totalRevenue, currency)} hint="finished sessions" />
            <Stat label="Profit" value={formatMoney(report.knownProfit, currency)} hint="after tobacco, tracked flavours" />
            <Stat
              label="Margin"
              value={report.knownRevenue > 0 ? `${Math.round((report.knownProfit / report.knownRevenue) * 1000) / 10}%` : "–"}
            />
            <Stat label="Happy hour given" value={formatMoney(report.totalDiscounts, currency)} hint="discounts" />
          </div>
          {report.lines.length === 0 ? (
            <p className="rounded-lg border border-line bg-card px-4 py-8 text-center text-sm text-ink-muted">No finished sessions in this range.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2">Flavour</th>
                    <th className="px-4 py-2 text-right">Sessions</th>
                    <th className="px-4 py-2 text-right">Revenue</th>
                    <th className="px-4 py-2 text-right">Tobacco used</th>
                    <th className="px-4 py-2 text-right">Tobacco cost</th>
                    <th className="px-4 py-2 text-right">Profit</th>
                    <th className="px-4 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {report.lines.map((l) => (
                    <tr key={l.productId} className="border-b border-line last:border-0">
                      <td className="px-4 py-2">{l.name}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.sessions}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatMoney(l.revenue, currency)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.gramsUsed === null ? "–" : `${l.gramsUsed} g`}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.tobaccoCost === null ? "–" : formatMoney(l.tobaccoCost, currency)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.profit === null ? "–" : formatMoney(l.profit, currency)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.marginPercent === null ? "–" : `${l.marginPercent}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-ink-muted">
            Profit is revenue minus tobacco only, priced at the tin cost when each session ran. A dash means the flavour isn&apos;t tracked or has no tin cost
            set. Coal and other running costs aren&apos;t included.
          </p>
        </>
      )}
    </div>
  )
}
