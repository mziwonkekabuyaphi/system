// app/admin/staff/HoursReportPanel.tsx
"use client"

// Scheduled vs actual hours (staff.manage). Rota hours from the PUBLISHED schedules
// against hours actually worked, net of the unpaid-break rule, with late minutes,
// no-shows and approved leave. Read-only.

import { useCallback, useEffect, useRef, useState } from "react"

import { LEAVE_LABEL, type LeaveType } from "@/lib/leave/policy"

import { getScheduledVsActual, type HoursDayStatus, type HoursReport } from "./demoActions"
import { addDaysKey, dateKeyInTz, formatDateShort } from "../../../admin/tz"

const num = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 2 })
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

const STATUS: Record<HoursDayStatus, { label: string; cls: string }> = {
  on_time: { label: "On time", cls: "bg-success/15 text-success-strong" },
  late: { label: "Late", cls: "bg-warn-soft text-warn-strong" },
  no_show: { label: "No-show", cls: "bg-accent/10 text-accent" },
  on_leave: { label: "On leave", cls: "bg-tint-2 text-ink-muted" },
  unscheduled: { label: "Not on rota", cls: "bg-tint-2 text-ink-muted" },
  scheduled: { label: "Scheduled", cls: "bg-tint-2 text-ink-muted" },
}

export function HoursReportPanel({ timezone }: { timezone: string }) {
  const today = dateKeyInTz(new Date(), timezone)
  const [start, setStart] = useState(addDaysKey(today, -6))
  const [end, setEnd] = useState(today)
  const [report, setReport] = useState<HoursReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    const res = await getScheduledVsActual(start, end)
    if (id !== requestId.current) return
    setLoading(false)
    if (!res.ok) return setError(res.error)
    setError(null)
    setReport(res.report)
  }, [start, end])

  useEffect(() => {
    if (open) void load()
  }, [open, load])

  return (
    <details className="rounded-xl border border-line bg-dialog p-4" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-base font-semibold text-ink">Scheduled vs actual hours</summary>
      <div className="mt-3 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-muted">
            From
            <input type="date" value={start} max={end} onChange={(e) => e.target.value && setStart(e.target.value)} className={field} />
          </label>
          <label className="text-xs text-ink-muted">
            To
            <input type="date" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} className={field} />
          </label>
          <p className="text-xs text-ink-muted">Up to 62 days. Uses published rotas only.</p>
        </div>

        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}
        {loading && !report && <p className="text-sm text-ink-muted">Loading…</p>}

        {report && (
          <>
            {!report.hasRota && (
              <p className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-sm text-ink-muted">
                No published rota covers these dates, so only hours worked are shown.
              </p>
            )}
            {report.summary.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-tint-2 text-left text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Staff</th>
                      <th className="px-3 py-2 text-right font-medium">Scheduled</th>
                      <th className="px-3 py-2 text-right font-medium">Worked</th>
                      <th className="px-3 py-2 text-right font-medium">Difference</th>
                      <th className="px-3 py-2 text-right font-medium">Late days</th>
                      <th className="px-3 py-2 text-right font-medium">No-shows</th>
                      <th className="px-3 py-2 text-right font-medium">Leave days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line tabular-nums">
                    {report.summary.map((s) => {
                      const diff = Math.round((s.actualHours - s.scheduledHours) * 100) / 100
                      return (
                        <tr key={s.staffId}>
                          <td className="px-3 py-2 font-sans">{s.staffName}</td>
                          <td className="px-3 py-2 text-right">{num.format(s.scheduledHours)} h</td>
                          <td className="px-3 py-2 text-right">{num.format(s.actualHours)} h</td>
                          <td className={`px-3 py-2 text-right ${diff < 0 ? "text-accent" : ""}`}>
                            {diff > 0 ? "+" : ""}
                            {num.format(diff)} h
                          </td>
                          <td className="px-3 py-2 text-right">{s.lateDays}</td>
                          <td className="px-3 py-2 text-right">{s.noShows}</td>
                          <td className="px-3 py-2 text-right">{s.leaveDays}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {report.rows.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-ink">Day by day ({report.rows.length})</summary>
                <div className="mt-2 overflow-x-auto rounded-lg border border-line">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="bg-tint-2 text-left text-xs uppercase tracking-wide text-ink-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">Day</th>
                        <th className="px-3 py-2 font-medium">Staff</th>
                        <th className="px-3 py-2 text-right font-medium">Scheduled</th>
                        <th className="px-3 py-2 text-right font-medium">Worked</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {report.rows.map((r) => (
                        <tr key={`${r.staffId}-${r.date}`}>
                          <td className="px-3 py-2 whitespace-nowrap">{formatDateShort(r.date)}</td>
                          <td className="px-3 py-2">{r.staffName}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.scheduledHours ? `${num.format(r.scheduledHours)} h` : "—"}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.actualHours ? `${num.format(r.actualHours)} h` : "—"}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                            {r.status === "late" && <span className="ml-2 text-xs text-ink-muted">{r.minutesLate} min</span>}
                            {r.leaveType && r.status === "on_leave" && (
                              <span className="ml-2 text-xs text-ink-muted">{LEAVE_LABEL[r.leaveType as LeaveType] ?? r.leaveType}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
            {report.truncated && <p className="text-xs text-ink-muted">Very large range: some shifts may be missing. Narrow the dates.</p>}
          </>
        )}
      </div>
    </details>
  )
}
