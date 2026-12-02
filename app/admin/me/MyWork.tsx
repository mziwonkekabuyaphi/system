// app/admin/me/MyWork.tsx
"use client"

// Staff self-service: upcoming shifts, leave balances and requests, paid payslips.
// Everything here is read from, and written to, the signed-in person's own record
// by the server actions in my-actions.ts.

import { useCallback, useEffect, useState } from "react"

import { LEAVE_LABEL, type LeaveType } from "@/lib/leave/policy"

import type { LeaveRequestRow } from "../leave-types"
import { formatDateShort } from "../tz"
import {
  cancelMyBankChange,
  cancelMyLeave,
  getMyBank,
  getMyLeaveDaySuggestion,
  getMyWork,
  submitMyBankChange,
  submitMyLeave,
  type MyBankData,
  type MyWorkData,
} from "./my-actions"

const rand = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" })
const num = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 1 })

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

const STATUS_LABEL: Record<LeaveRequestRow["status"], string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Cancelled",
}

function dateRange(a: string, b: string) {
  return a === b ? formatDateShort(a) : `${formatDateShort(a)} to ${formatDateShort(b)}`
}

export function MyWork({ initial }: { initial: MyWorkData }) {
  const [data, setData] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function reload() {
    const res = await getMyWork()
    if (res.ok) setData(res.data)
    else setError(res.error)
  }

  async function cancel(id: string) {
    setBusyId(id)
    setError(null)
    const res = await cancelMyLeave(id)
    setBusyId(null)
    if (!res.ok) return setError(res.error)
    await reload()
  }

  return (
    <div className="mt-4 space-y-6">
      <h1 className="font-[family-name:var(--font-admin-serif)] text-2xl text-ink">Hi {data.staffName.split(" ")[0]}</h1>

      {error && (
        <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-accent">
          {error}
        </p>
      )}

      <section className="rounded-xl border border-line bg-dialog p-4">
        <h2 className="text-base font-semibold text-ink">My next shifts</h2>
        {data.shifts.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Nothing on the published rota for the next 30 days.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {data.shifts.map((s, i) => (
              <li key={`${s.date}-${s.startTime}-${i}`} className="flex justify-between py-2">
                <span className="text-ink">{formatDateShort(s.date)}</span>
                <span className="tabular-nums text-ink-muted">
                  {s.startTime} to {s.endTime}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-line bg-dialog p-4">
        <h2 className="text-base font-semibold text-ink">My leave</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.balances.map((b) => (
            <div key={b.type} className="rounded-lg border border-line p-3">
              <p className="text-xs uppercase tracking-wide text-ink-muted">{LEAVE_LABEL[b.type]}</p>
              <p className="mt-1 text-2xl tabular-nums text-ink">
                {num.format(b.remaining)} <span className="text-sm text-ink-muted">days left</span>
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {num.format(b.taken)} taken
                {b.pending > 0 ? `, ${num.format(b.pending)} waiting` : ""}. Resets {formatDateShort(addOne(b.cycleEnd))}.
              </p>
            </div>
          ))}
        </div>

        <LeaveForm
          onSent={async () => {
            setError(null)
            await reload()
          }}
        />

        {data.requests.length > 0 && (
          <ul className="mt-4 divide-y divide-line text-sm">
            {data.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="text-ink">
                    {LEAVE_LABEL[r.type]}, {num.format(r.days)} {r.days === 1 ? "day" : "days"}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {dateRange(r.startDate, r.endDate)} · {STATUS_LABEL[r.status]}
                    {r.reviewNote ? `: ${r.reviewNote}` : ""}
                  </p>
                </div>
                {r.status === "pending" && (
                  <button type="button" onClick={() => cancel(r.id)} disabled={busyId === r.id} className={btnSecondary}>
                    Cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-line bg-dialog p-4">
        <h2 className="text-base font-semibold text-ink">My payslips</h2>
        {data.payslips.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Your payslips appear here once they have been paid.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {data.payslips.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <p className="text-ink">
                    {formatDateShort(p.periodStart)} to {formatDateShort(p.periodEnd)}
                  </p>
                  <p className="text-xs tabular-nums text-ink-muted">Paid {rand.format(p.finalPay)}</p>
                </div>
                <a href={`/admin/me/payslip/${p.id}`} className={btnSecondary}>
                  Download PDF
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <MyBank />
    </div>
  )
}

const ACCOUNT_TYPE_LABEL: Record<string, string> = { cheque: "Cheque / current", savings: "Savings", transmission: "Transmission" }

function MyBank() {
  const [bank, setBank] = useState<MyBankData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [bankName, setBankName] = useState("")
  const [accountNumber, setAccountNumber] = useState("")
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("")
  const [branchCode, setBranchCode] = useState("")
  const [accountType, setAccountType] = useState("cheque")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await getMyBank()
    if (res.ok) {
      setBank(res.bank)
      setLoadError(null)
    } else setLoadError(res.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const res = await submitMyBankChange({ bankName, accountNumber, confirmAccountNumber, branchCode, accountType })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setAccountNumber("")
    setConfirmAccountNumber("")
    setOpen(false)
    await load()
  }

  async function cancel() {
    setBusy(true)
    const res = await cancelMyBankChange()
    setBusy(false)
    if (!res.ok) return setError(res.error)
    await load()
  }

  return (
    <section className="rounded-xl border border-line bg-dialog p-4">
      <h2 className="text-base font-semibold text-ink">My bank details</h2>
      {loadError && <p className="mt-2 text-sm text-ink-muted">{loadError}</p>}
      {bank && (
        <>
          <p className="mt-2 text-sm text-ink">
            {bank.current
              ? `${bank.current.bankName ?? "Bank"}, ${ACCOUNT_TYPE_LABEL[bank.current.accountType ?? ""] ?? "account"} ending ${bank.current.accountLast4}`
              : "No bank details on file yet."}
          </p>

          {bank.pending ? (
            <div className="mt-3 rounded-lg border border-warn-line bg-warn-soft p-3 text-sm">
              <p className="text-warn-strong">
                Waiting for your manager to approve: {bank.pending.bankName}, account ending {bank.pending.accountLast4}. Your pay keeps
                going to the details above until then.
              </p>
              <button type="button" onClick={cancel} disabled={busy} className={`${btnSecondary} mt-2`}>
                Cancel this change
              </button>
            </div>
          ) : (
            <>
              {bank.lastDecision?.status === "rejected" && (
                <p className="mt-2 text-sm text-ink-muted">
                  Your last change wasn&apos;t approved{bank.lastDecision.note ? `: ${bank.lastDecision.note}` : ""}.
                </p>
              )}
              {!open && (
                <button type="button" onClick={() => setOpen(true)} className={`${btnSecondary} mt-3`}>
                  {bank.current ? "Change my bank details" : "Add my bank details"}
                </button>
              )}
            </>
          )}

          {open && !bank.pending && (
            <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-6">
              <p className="text-xs text-ink-muted sm:col-span-6">
                Your manager checks every change with you before it takes effect. Only the last 4 digits of your account number are
                ever shown on screen.
              </p>
              <label className="text-sm text-ink-muted sm:col-span-3">
                Bank
                <input value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={60} placeholder="e.g. FNB" className={field} />
              </label>
              <label className="text-sm text-ink-muted sm:col-span-3">
                Account type
                <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className={field}>
                  {Object.entries(ACCOUNT_TYPE_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-ink-muted sm:col-span-2">
                Account number
                <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} inputMode="numeric" autoComplete="off" className={field} />
              </label>
              <label className="text-sm text-ink-muted sm:col-span-2">
                Type it again
                <input
                  value={confirmAccountNumber}
                  onChange={(e) => setConfirmAccountNumber(e.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  className={field}
                />
              </label>
              <label className="text-sm text-ink-muted sm:col-span-2">
                Branch code (6 digits)
                <input value={branchCode} onChange={(e) => setBranchCode(e.target.value)} inputMode="numeric" className={field} />
              </label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
                <button type="submit" disabled={busy} className={btnPrimary}>
                  {busy ? "Sending…" : "Send for approval"}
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
          )}
          {!open && error && (
            <p role="alert" className="mt-2 text-sm text-accent">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function addOne(key: string): string {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function LeaveForm({ onSent }: { onSent: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<LeaveType>("annual")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [days, setDays] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function suggest(a: string, b: string) {
    if (!a || !b || b < a) return
    const res = await getMyLeaveDaySuggestion(a, b)
    if (res.ok && res.days > 0) setDays(String(res.days))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const n = Number(days.replace(",", "."))
    if (!startDate || !endDate) return setError("Choose the dates.")
    if (!Number.isFinite(n) || n <= 0) return setError("Enter how many working days.")
    setBusy(true)
    const res = await submitMyLeave({ type, startDate, endDate, days: n, reason })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setStartDate("")
    setEndDate("")
    setDays("")
    setReason("")
    setOpen(false)
    await onSent()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btnPrimary} mt-4`}>
        Request leave
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-6">
      <label className="text-sm text-ink-muted sm:col-span-2">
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
            if (!endDate || endDate < e.target.value) setEndDate(e.target.value)
            void suggest(e.target.value, endDate && endDate >= e.target.value ? endDate : e.target.value)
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
        <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="decimal" placeholder="e.g. 2 or 1.5" className={field} />
        <span className="mt-1 block text-xs">Filled in for you (Sundays and public holidays left out). Change it for half days.</span>
      </label>
      <label className="text-sm text-ink-muted sm:col-span-4">
        Note for your manager (optional)
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={field} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? "Sending…" : "Send request"}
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
