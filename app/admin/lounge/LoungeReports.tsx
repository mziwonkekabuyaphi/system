// app/admin/lounge/LoungeReports.tsx
//
// Lounge > Reports: takings, activity, pods, peak hours, hire items, door refusals, unpaid bills, members and past
// closing reports for a date range. Read-only; the server does the sums (lounge-report.ts) and needs lounge.manage.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { loadLoungeReport } from "./lounge-report-actions"
import { businessDate, durationText, reportToCsv, type LoungeReportPage } from "./lounge-report"
import { BTN, BTN_SMALL, FIELD, money } from "./lounge-ui"

type Preset = "today" | "yesterday" | "7" | "30" | "custom"
const PRESETS: Array<[Preset, string]> = [["today", "Tonight"], ["yesterday", "Last night"], ["7", "7 days"], ["30", "30 days"], ["custom", "Pick dates"]]

const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

function rangeFor(preset: Preset, today: string): { from: string; to: string } {
  if (preset === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) }
  if (preset === "7") return { from: addDays(today, -6), to: today }
  if (preset === "30") return { from: addDays(today, -29), to: today }
  return { from: today, to: today }
}

function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-line bg-card p-4">
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-card">
      <h3 className="px-4 pt-3 text-xs font-semibold text-ink-muted">{title.toUpperCase()}</h3>
      <div className="px-4 pb-3 pt-2">{children}</div>
    </section>
  )
}

function Bars({ data, format }: { data: Array<{ label: string; value: number }>; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="flex h-32 items-end gap-0.5 overflow-x-auto" role="img" aria-label="Bar chart">
      {data.map((d) => (
        <div key={d.label} className="flex h-full min-w-[10px] flex-1 flex-col justify-end" title={`${d.label}: ${format(d.value)}`}>
          <div className="w-full rounded-t bg-success/70" style={{ height: `${Math.max(d.value > 0 ? 3 : 0, (d.value / max) * 100)}%` }} />
        </div>
      ))}
    </div>
  )
}

export function LoungeReports({ timezone, currency }: { timezone: string; currency: string }) {
  const today = useMemo(() => businessDate(Date.now(), timezone), [timezone])
  const [preset, setPreset] = useState<Preset>("7")
  const [custom, setCustom] = useState(() => rangeFor("7", today))
  const [page, setPage] = useState<LoungeReportPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const range = preset === "custom" ? custom : rangeFor(preset, today)

  const load = useCallback(async (from: string, to: string) => {
    setLoading(true)
    setError(null)
    try {
      const r = await loadLoungeReport({ from, to })
      if (r.ok) setPage(r.page)
      else setError(r.error)
    } catch {
      setError("Couldn't reach the server. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(range.from, range.to)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to])

  function download() {
    if (!page) return
    const blob = new Blob(["\uFEFF" + reportToCsv(page.report)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `lounge-report-${page.report.from}-to-${page.report.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const r = page?.report
  const m = (n: number) => money(n, page?.currency ?? currency)
  const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-admin-serif)] text-xl text-ink">Reports</h2>
          <p className="text-sm text-ink-muted">A night belongs to the day it started: anything before 6am counts towards the day before.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => setPreset(key)} className={`${BTN_SMALL} ${preset === key ? "ring-2 ring-line-strong" : ""}`} aria-pressed={preset === key}>{label}</button>
          ))}
          <button type="button" className={BTN} disabled={!page || loading} onClick={download}>Download CSV</button>
        </div>
      </div>

      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <input type="date" className={`${FIELD} max-w-[11rem]`} value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
          <span className="text-ink-muted">to</span>
          <input type="date" className={`${FIELD} max-w-[11rem]`} value={custom.to} min={custom.from} max={today} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          <span className="text-xs text-ink-muted">Up to 92 days.</span>
        </div>
      )}

      {error && <p role="status" className="text-sm text-accent">{error}</p>}
      {!r && !error && <p className="py-10 text-center text-sm text-ink-muted">Loading…</p>}

      {r && page && (
        <div className={loading ? "space-y-5 opacity-60 transition-opacity" : "space-y-5"} aria-busy={loading}>
          {page.truncated && <p className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-ink">This range is very busy, so the figures may be short. Pick a shorter range for exact numbers.</p>}
          {r.runningSessions > 0 && <p className="text-xs text-ink-muted">{r.runningSessions} {r.runningSessions === 1 ? "session is" : "sessions are"} still running. Takings count only sessions that have ended.</p>}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Card label="TAKINGS" value={m(r.total)} sub={`Pod time ${m(r.podTime)} · hire ${m(r.hire)}`} />
            <Card label="UNPAID" value={m(r.unpaid)} sub={`${r.unpaidCount} ${r.unpaidCount === 1 ? "bill" : "bills"} · paid ${m(r.paid)}`} />
            <Card label="SESSIONS" value={String(r.sessions)} sub={r.sessions > 0 ? `Average ${durationText(r.avgSessionMinutes)}` : undefined} />
            <Card label="AVERAGE BILL" value={m(r.avgBill)} />
            <Card label="POD USE" value={r.utilisation === null ? "-" : `${r.utilisation}%`} sub={r.utilisation === null ? "Set opening hours and pods" : "of open pod hours"} />
            <Card label="DOOR" value={String(r.admitted)} sub={`${r.refused} refused · ${r.guests} ${r.guests === 1 ? "guest" : "guests"}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Takings by day">
              <Bars data={r.daily.map((d) => ({ label: d.date, value: d.revenue }))} format={m} />
              <p className="mt-1 flex justify-between text-xs text-ink-muted"><span>{r.daily[0]?.date}</span><span>{r.daily[r.daily.length - 1]?.date}</span></p>
            </Panel>
            <Panel title="When sessions start">
              <Bars data={r.byHour.map((n, h) => ({ label: `${String(h).padStart(2, "0")}:00`, value: n }))} format={(n) => `${n} ${n === 1 ? "session" : "sessions"}`} />
              <p className="mt-1 flex justify-between text-xs text-ink-muted"><span>00:00</span><span>12:00</span><span>23:00</span></p>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Pods">
              {r.byPod.length === 0 ? <p className="text-sm text-ink-muted">No pods set up.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 pr-3 font-medium">Pod</th><th className="py-1 pr-3 font-medium">Sessions</th><th className="py-1 pr-3 font-medium">Time</th><th className="py-1 pr-3 font-medium">Use</th><th className="py-1 text-right font-medium">Takings</th></tr></thead>
                    <tbody className="divide-y divide-line text-ink">
                      {r.byPod.map((p) => (
                        <tr key={p.podId}><td className="py-1.5 pr-3">{p.code}{p.zone && <span className="text-ink-muted"> · {p.zone}</span>}</td><td className="pr-3">{p.sessions}</td><td className="pr-3">{durationText(p.minutes)}</td><td className="pr-3">{p.utilisation === null ? "-" : `${p.utilisation}%`}</td><td className="text-right">{m(p.revenue)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel title="Hire items">
              {r.items.length === 0 ? <p className="text-sm text-ink-muted">Nothing hired in this range.</p> : (
                <ul className="divide-y divide-line text-sm text-ink">
                  {r.items.slice(0, 10).map((i) => <li key={i.name} className="flex justify-between gap-3 py-1.5"><span>{i.name} <span className="text-ink-muted">×{i.qty}</span></span><span>{m(i.revenue)}</span></li>)}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Refused at the door">
              {r.refusals.length === 0 ? <p className="text-sm text-ink-muted">No one was refused.</p> : (
                <ul className="divide-y divide-line text-sm text-ink">
                  {r.refusals.slice(0, 8).map((x) => <li key={x.reason} className="flex justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{x.reason}</span><span>{x.count}</span></li>)}
                </ul>
              )}
            </Panel>
            <Panel title="Members">
              <ul className="divide-y divide-line text-sm text-ink">
                <li className="flex justify-between py-1.5"><span>Active now</span><span>{page.members.active}</span></li>
                <li className="flex justify-between py-1.5"><span>Joined in this range</span><span>{page.members.newInRange}</span></li>
                <li className="flex justify-between py-1.5"><span>Left in this range</span><span>{page.members.leftInRange}</span></li>
                <li className="flex justify-between py-1.5"><span>Expiring soon</span><span>{page.members.expiringSoon}</span></li>
                <li className="flex justify-between py-1.5"><span>Expired</span><span>{page.members.expired}</span></li>
                <li className="flex justify-between py-1.5"><span>Waiting for approval</span><span>{page.members.pending}</span></li>
              </ul>
            </Panel>
            <Panel title="Unpaid bills">
              {r.unpaidBills.length === 0 ? <p className="text-sm text-ink-muted">Everything is paid.</p> : (
                <ul className="divide-y divide-line text-sm text-ink">
                  {r.unpaidBills.slice(0, 8).map((b) => <li key={b.sessionId} className="flex justify-between gap-3 py-1.5"><span>{b.pod} <span className="text-ink-muted">· ended {when(b.endedAt)}</span></span><span>{m(b.amount)}</span></li>)}
                  {r.unpaidBills.length > 8 && <li className="py-1.5 text-xs text-ink-muted">and {r.unpaidBills.length - 8} more</li>}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title="Closing reports">
            {page.closings.length === 0 ? <p className="text-sm text-ink-muted">No closings yet. When you close the lounge from the Floor, the night&apos;s report is kept here.</p> : (
              <ul className="divide-y divide-line text-sm text-ink">
                {page.closings.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{when(c.closedAt)}<span className="text-ink-muted">{c.total !== null ? ` · ${m(c.total)} · ${c.sessions ?? 0} sessions` : " · before reports were kept"}{c.unpaidSessions > 0 ? ` · ${c.unpaidSessions} unpaid` : ""}{c.note ? ` · ${c.note}` : ""}</span></span>
                    {c.total !== null && <a className={BTN_SMALL} href={`/admin/lounge/closing/${c.id}`}>PDF</a>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}
