// app/admin/staff/LeaveManager.tsx
"use client"

// Staff > Leave (staff.manage; every server action re-checks).
//  - Requests waiting for a decision, with approve / decline.
//  - Upcoming approved leave and recent history, with cancel.
//  - Balances per person, with an adjustment (opening balance, correction).
//  - Record leave on someone's behalf (goes straight to approved).
//  - The leave policy (days per cycle).

import { useCallback, useEffect, useRef, useState } from "react"

import { DEFAULT_LEAVE_POLICIES, LEAVE_LABEL, type LeaveType, type PolicyLeaveType } from "@/lib/leave/policy"

import {
  adjustLeaveBalance,
  cancelLeaveAsManager,
  getLeaveDaySuggestion,
  getLeaveData,
  recordLeave,
  reviewLeave,
  saveLeavePolicies,
} from "./demoActions"
import type { AdminLeaveData, LeaveRequestRow } from "../../../admin/leave-types"
import { formatDateShort } from "../../../admin/tz"

const num = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 1 })

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const btnDanger =
  "rounded-lg border border-accent/30 px-3 py-1.5 text-sm text-accent transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

const POLICY_TYPES: PolicyLeaveType[] = ["annual", "sick", "family"]

function dateRange(a: string, b: string) {
  return a === b ? formatDateShort(a) : `${formatDateShort(a)} to ${formatDateShort(b)}`
}

export function LeaveManager() {
  const [data, setData] = useState<AdminLeaveData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [declining, setDeclining] = useState<string | null>(null)
  const [declineNote, setDeclineNote] = useState("")
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    const res = await getLeaveData()
    if (id !== requestId.current) return
    if (!res.ok) return setError(res.error)
    setError(null)
    setData(res.data)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function decide(r: LeaveRequestRow, approve: boolean, note?: string) {
    setBusyId(r.id)
    setNotice(null)
    const res = await reviewLeave(r.id, approve, note)
    setBusyId(null)
    if (!res.ok) return setError(res.error)
    setError(null)
    setDeclining(null)
    setDeclineNote("")
    setNotice(approve ? "Approved." : "Declined.")
    await load()
  }

  async function cancel(r: LeaveRequestRow) {
    setBusyId(r.id)
    setNotice(null)
    const res = await cancelLeaveAsManager(r.id)
    setBusyId(null)
    if (!res.ok) return setError(res.error)
    setError(null)
    setNotice("Cancelled. The days go back to their balance.")
    await load()
  }

  const row = (r: LeaveRequestRow, actions: React.ReactNode) => (
    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
      <div className="min-w-0 text-sm">
        <p className="font-medium text-ink">
          {r.staffName}: {LEAVE_LABEL[r.type]}, {num.format(r.days)} {r.days === 1 ? "day" : "days"}
        </p>
        <p className="text-xs text-ink-muted">
          {dateRange(r.startDate, r.endDate)}
          {r.source === "manager" ? " · added by a manager" : ""}
          {r.status !== "pending" && r.status !== "approved" ? ` · ${r.status}` : ""}
          {r.reason ? ` · "${r.reason}"` : ""}
          {r.reviewNote ? ` · Note: ${r.reviewNote}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </li>
  )

  return (
    <section className="space-y-5">
      <p className="max-w-2xl text-sm text-ink-muted">
        Staff request leave from their own &ldquo;My work&rdquo; page. Approved leave comes off their balance and shows as leave
        (not a no-show) in the Scheduled vs actual report. Leave isn&apos;t added to pay automatically: pay it through a payroll
        adjustment if it is paid leave.
      </p>

      {notice && (
        <p role="status" className="rounded-lg border border-line-strong bg-tint-2 p-3 text-sm text-ink">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-accent">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-sm text-ink-muted">Loading…</p>}

      {data && (
        <>
          <div>
            <h3 className="mb-1 text-sm font-semibold text-ink">
              Waiting for a decision <span className="ml-1 font-normal text-ink-muted">{data.pending.length}</span>
            </h3>
            {data.pending.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line-strong px-5 py-5 text-center text-sm text-ink-muted">
                No requests waiting.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-warn-line bg-warn-soft px-3">
                {data.pending.map((r) =>
                  row(
                    r,
                    declining === r.id ? (
                      <>
                        <input
                          value={declineNote}
                          onChange={(e) => setDeclineNote(e.target.value)}
                          maxLength={300}
                          placeholder="Reason (optional)"
                          aria-label="Reason for declining"
                          className="w-44 border-b border-line-strong bg-transparent pb-1 text-sm text-ink outline-none focus:border-accent"
                        />
                        <button type="button" onClick={() => decide(r, false, declineNote)} disabled={busyId === r.id} className={btnDanger}>
                          Decline
                        </button>
                        <button type="button" onClick={() => setDeclining(null)} className={btnSecondary}>
                          Back
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => decide(r, true)} disabled={busyId === r.id} className={btnPrimary}>
                          {busyId === r.id ? "Saving…" : "Approve"}
                        </button>
                        <button type="button" onClick={() => setDeclining(r.id)} disabled={busyId === r.id} className={btnSecondary}>
                          Decline
                        </button>
                      </>
                    ),
                  ),
                )}
              </ul>
            )}
          </div>

          <div>
            <h3 className="mb-1 text-sm font-semibold text-ink">Coming up</h3>
            {data.upcoming.length === 0 ? (
              <p className="text-sm text-ink-muted">No approved leave coming up.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line px-3">
                {data.upcoming.map((r) =>
                  row(
                    r,
                    <button type="button" onClick={() => cancel(r)} disabled={busyId === r.id} className={btnSecondary}>
                      Cancel
                    </button>,
                  ),
                )}
              </ul>
            )}
          </div>

          <RecordLeave staff={data.staff} onDone={(m) => { setNotice(m); void load() }} />

          <div>
            <h3 className="mb-1 text-sm font-semibold text-ink">Balances</h3>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-tint-2 text-left text-xs uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Staff</th>
                    {POLICY_TYPES.map((t) => (
                      <th key={t} className="px-3 py-2 text-right font-medium">
                        {LEAVE_LABEL[t]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.balances.map((p) => (
                    <tr key={p.staffId}>
                      <td className="px-3 py-2">{p.staffName}</td>
                      {POLICY_TYPES.map((t) => {
                        const b = p.balances.find((x) => x.type === t)
                        return (
                          <td key={t} className="px-3 py-2 text-right tabular-nums">
                            {b ? (
                              <>
                                {num.format(b.remaining)}
                                <span className="text-xs text-ink-muted"> of {num.format(b.entitled + b.adjusted)}</span>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.recent.length > 0 && (
            <details className="rounded-lg border border-line px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium text-ink">Recent history</summary>
              <ul className="mt-1 divide-y divide-line">{data.recent.map((r) => row(r, null))}</ul>
            </details>
          )}

          <AdjustBalance staff={data.staff} onDone={(m) => { setNotice(m); void load() }} />
          <PolicyPanel policies={data.policies} onDone={(m) => { setNotice(m); void load() }} />
        </>
      )}
    </section>
  )
}

function RecordLeave({ staff, onDone }: { staff: Array<{ id: string; name: string }>; onDone: (m: string) => void }) {
  const [open, setOpen] = useState(false)
  const [staffId, setStaffId] = useState("")
  const [type, setType] = useState<LeaveType>("annual")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [days, setDays] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function suggest(a: string, b: string) {
    if (!a || !b || b < a) return
    const res = await getLeaveDaySuggestion(a, b)
    if (res.ok && res.days > 0) setDays(String(res.days))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const n = Number(days.replace(",", "."))
    if (!staffId) return setError("Choose a staff member.")
    if (!startDate || !endDate) return setError("Choose the dates.")
    if (!Number.isFinite(n) || n <= 0) return setError("Enter how many working days.")
    setBusy(true)
    const res = await recordLeave({ staffId, type, startDate, endDate, days: n, reason })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setOpen(false)
    setStartDate("")
    setEndDate("")
    setDays("")
    setReason("")
    onDone("Leave recorded.")
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={btnSecondary}>
        Record leave for someone
      </button>
    )
  }
  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-xl border border-line bg-dialog p-4 sm:grid-cols-6">
      <h3 className="text-sm font-semibold text-ink sm:col-span-6">Record leave (approved straight away)</h3>
      <label className="text-sm text-ink-muted sm:col-span-3">
        Staff member
        <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={field}>
          <option value="">Choose…</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm text-ink-muted sm:col-span-3">
        Type
        <select value={type} onChange={(e) => setType(e.target.value as LeaveType)} className={field}>
          {(Object.keys(LEAVE_LABEL) as LeaveType[]).map((t) => (
            <option key={t} value={t}>
              {LEAVE_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm text-ink-muted sm:col-span-2">
        From
        <input
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value)
            const end = !endDate || endDate < e.target.value ? e.target.value : endDate
            setEndDate(end)
            void suggest(e.target.value, end)
          }}
          className={field}
        />
      </label>
      <label className="text-sm text-ink-muted sm:col-span-2">
        To
        <input
          type="date"
          value={endDate}
          min={startDate}
          onChange={(e) => {
            setEndDate(e.target.value)
            void suggest(startDate, e.target.value)
          }}
          className={field}
        />
      </label>
      <label className="text-sm text-ink-muted sm:col-span-2">
        Working days
        <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="decimal" className={field} />
      </label>
      <label className="text-sm text-ink-muted sm:col-span-6">
        Note (optional)
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={field} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? "Saving…" : "Record leave"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className={btnSecondary}>
          Cancel
        </button>
        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}
      </div>
    </form>
  )
}

function AdjustBalance({ staff, onDone }: { staff: Array<{ id: string; name: string }>; onDone: (m: string) => void }) {
  const [staffId, setStaffId] = useState("")
  const [type, setType] = useState<PolicyLeaveType>("annual")
  const [days, setDays] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const n = Number(days.replace(",", "."))
    if (!staffId) return setError("Choose a staff member.")
    if (!Number.isFinite(n) || n === 0) return setError("Enter the days to add, or a negative number to take off.")
    setBusy(true)
    const res = await adjustLeaveBalance({ staffId, type, days: n, reason })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setDays("")
    setReason("")
    onDone("Balance adjusted.")
  }

  return (
    <details className="rounded-xl border border-line bg-dialog p-4">
      <summary className="cursor-pointer text-base font-semibold text-ink">Adjust a balance</summary>
      <form onSubmit={submit} className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-6">
        <p className="text-xs text-ink-muted sm:col-span-6">
          Use this for an opening balance when someone joins the system part-way through a year, for days carried over, or to
          correct a mistake. Every adjustment is kept on record.
        </p>
        <label className="text-sm text-ink-muted sm:col-span-2">
          Staff member
          <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={field}>
            <option value="">Choose…</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-ink-muted sm:col-span-2">
          Type
          <select value={type} onChange={(e) => setType(e.target.value as PolicyLeaveType)} className={field}>
            {POLICY_TYPES.map((t) => (
              <option key={t} value={t}>
                {LEAVE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-ink-muted sm:col-span-2">
          Days (+ or −)
          <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="decimal" placeholder="e.g. 5 or -2" className={field} />
        </label>
        <label className="text-sm text-ink-muted sm:col-span-6">
          Reason
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Days carried over from last year" className={field} />
        </label>
        <div className="flex items-center gap-3 sm:col-span-6">
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy ? "Saving…" : "Save adjustment"}
          </button>
          {error && (
            <p role="alert" className="text-sm text-accent">
              {error}
            </p>
          )}
        </div>
      </form>
    </details>
  )
}

function PolicyPanel({
  policies,
  onDone,
}: {
  policies: AdminLeaveData["policies"]
  onDone: (m: string) => void
}) {
  const [vals, setVals] = useState(() =>
    Object.fromEntries(POLICY_TYPES.map((t) => [t, { days: String(policies[t].daysPerCycle), years: String(policies[t].cycleYears) }])),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const body = Object.fromEntries(
      POLICY_TYPES.map((t) => [t, { daysPerCycle: Number(vals[t].days.replace(",", ".")), cycleYears: Number(vals[t].years) }]),
    ) as AdminLeaveData["policies"]
    setBusy(true)
    const res = await saveLeavePolicies(body)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    onDone("Leave policy saved.")
  }

  return (
    <details className="rounded-xl border border-line bg-dialog p-4">
      <summary className="cursor-pointer text-base font-semibold text-ink">Leave policy</summary>
      <form onSubmit={save} className="mt-3 space-y-3">
        <p className="text-xs text-ink-muted">
          Working days each person gets per cycle. The starting figures are the BCEA minimums for a 5-day week (annual 15, sick
          30 over 3 years, family responsibility 3). If your staff work 6 days a week, the legal minimums are higher: annual 18,
          sick 36. A cycle starts on each person&apos;s start date anniversary (set on their staff record), or on 1 January if none
          is recorded. Nothing is prorated for part years, use a balance adjustment for that.
        </p>
        {POLICY_TYPES.map((t) => (
          <div key={t} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
            <p className="text-sm font-medium text-ink">{LEAVE_LABEL[t]}</p>
            <label className="text-sm text-ink-muted">
              Days per cycle
              <input
                value={vals[t].days}
                onChange={(e) => setVals((v) => ({ ...v, [t]: { ...v[t], days: e.target.value } }))}
                inputMode="decimal"
                className={field}
              />
            </label>
            <label className="text-sm text-ink-muted">
              Cycle length (years)
              <input
                value={vals[t].years}
                onChange={(e) => setVals((v) => ({ ...v, [t]: { ...v[t], years: e.target.value } }))}
                inputMode="numeric"
                className={field}
              />
            </label>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy ? "Saving…" : "Save policy"}
          </button>
          <button
            type="button"
            onClick={() =>
              setVals(
                Object.fromEntries(
                  POLICY_TYPES.map((t) => [t, { days: String(DEFAULT_LEAVE_POLICIES[t].daysPerCycle), years: String(DEFAULT_LEAVE_POLICIES[t].cycleYears) }]),
                ),
              )
            }
            className={btnSecondary}
          >
            Reset to BCEA minimums
          </button>
          {error && (
            <p role="alert" className="text-sm text-accent">
              {error}
            </p>
          )}
        </div>
      </form>
    </details>
  )
}
