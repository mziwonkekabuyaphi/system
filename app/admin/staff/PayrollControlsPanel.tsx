// app/admin/staff/PayrollControlsPanel.tsx
"use client"

// Payroll approval settings and the monthly EMP201 summary. Rendered inside
// PayrollManager (payroll.view); saving needs payroll.manage and is re-checked
// by the server action.

import { useCallback, useEffect, useRef, useState } from "react"

import { getEmp201, savePayrollControls } from "../payroll-controls-actions"
import type { AdminEmp201, AdminPayrollControls } from "../payroll-types"
import { dateKeyInTz, formatDateLong } from "../tz"

const rand = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" })
const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

export function PayrollControlsPanel({
  canManage,
  controls,
  onChange,
  timezone,
}: {
  canManage: boolean
  controls: AdminPayrollControls
  onChange: (c: AdminPayrollControls) => void
  timezone: string
}) {
  const [draft, setDraft] = useState(controls)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const thisMonth = dateKeyInTz(new Date(), timezone).slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [emp, setEmp] = useState<AdminEmp201 | null>(null)
  const [empError, setEmpError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const requestId = useRef(0)

  useEffect(() => setDraft(controls), [controls])

  const loadEmp = useCallback(async () => {
    const id = ++requestId.current
    const res = await getEmp201(month)
    if (id !== requestId.current) return
    if (!res.ok) return setEmpError(res.error)
    setEmpError(null)
    setEmp(res.summary)
  }, [month])

  useEffect(() => {
    if (open) void loadEmp()
  }, [open, loadEmp, controls.sdlApplicable])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setSaved(false)
    setError(null)
    const res = await savePayrollControls(draft)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setSaved(true)
    onChange(draft)
  }

  return (
    <section className="space-y-4 rounded-xl border border-line bg-dialog p-4">
      <h3 className="text-base font-semibold text-ink">Approval and employer costs</h3>

      <form onSubmit={save} className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.requireApproval}
            disabled={!canManage}
            onChange={(e) => setDraft({ ...draft, requireApproval: e.target.checked, requireSecondApprover: e.target.checked ? draft.requireSecondApprover : false })}
          />
          <span>
            Payslips can only be marked paid after the payroll is approved
            <span className="block text-xs text-ink-muted">
              Approving locks the figures: they can&apos;t be recalculated or changed until someone reopens the payroll and gives a reason.
              Approval is always available, this switch only makes it compulsory.
            </span>
          </span>
        </label>
        {draft.requireApproval && (
          <label className="ml-6 flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="mt-1"
              checked={draft.requireSecondApprover}
              disabled={!canManage}
              onChange={(e) => setDraft({ ...draft, requireSecondApprover: e.target.checked })}
            />
            <span>
              The approver must be a different person from whoever calculated it
              <span className="block text-xs text-ink-muted">Needs at least two people with payroll manage access.</span>
            </span>
          </label>
        )}
        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.sdlApplicable}
            disabled={!canManage}
            onChange={(e) => setDraft({ ...draft, sdlApplicable: e.target.checked })}
          />
          <span>
            We pay the Skills Development Levy (SDL)
            <span className="block text-xs text-ink-muted">
              SDL is 1% of gross pay, paid by the employer. Employers whose total yearly payroll is under R500,000 are exempt, so leave
              this off if that is you.
            </span>
          </span>
        </label>
        {canManage && (
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? "Saving…" : "Save"}
            </button>
            {saved && <p role="status" className="text-sm text-ink">Saved.</p>}
            {error && (
              <p role="alert" className="text-sm text-accent">
                {error}
              </p>
            )}
          </div>
        )}
      </form>

      <details onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)} className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">Monthly EMP201 summary</summary>
        <div className="mt-3 space-y-3">
          <label className="block text-xs text-ink-muted">
            Month
            <input type="month" value={month} max={thisMonth} onChange={(e) => e.target.value && setMonth(e.target.value)} className={`${field} max-w-[12rem]`} />
          </label>
          {empError && (
            <p role="alert" className="text-sm text-accent">
              {empError}
            </p>
          )}
          {emp && (
            <>
              {emp.payslips === 0 ? (
                <p className="text-sm text-ink-muted">No payslips were marked paid in this month.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full min-w-[420px] text-sm">
                    <tbody className="divide-y divide-line tabular-nums">
                      <Row label={`Gross remuneration (${emp.payslips} payslip${emp.payslips === 1 ? "" : "s"})`} value={emp.grossRemuneration} muted />
                      <Row label="PAYE (estimate)" value={emp.paye} />
                      <Row label="UIF: employees' 1%" value={emp.uifEmployee} />
                      <Row label="UIF: employer's 1%" value={emp.uifEmployer} />
                      <Row label={emp.sdlApplicable ? "SDL: 1% of gross" : "SDL (switched off)"} value={emp.sdl} />
                      <Row label="Total to pay SARS" value={emp.totalDue} bold />
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-ink-muted">
                Due by {formatDateLong(emp.dueDate)} (if that is a weekend or public holiday, pay on the last business day before it).
                {emp.payeReference ? ` PAYE ref ${emp.payeReference}.` : " Add your PAYE reference in Settings > Employer details."}
              </p>
              <p className="text-xs text-ink-muted">
                Counts payslips by the month they were marked paid. PAYE here is the same estimate shown on payslips, not a SARS
                figure; this is a worksheet to help you prepare your EMP201 on SARS eFiling, not a submission. Check it with your
                accountant.
              </p>
            </>
          )}
        </div>
      </details>
    </section>
  )
}

function Row({ label, value, bold, muted }: { label: string; value: number; bold?: boolean; muted?: boolean }) {
  return (
    <tr className={bold ? "bg-tint-2 font-semibold" : muted ? "text-ink-muted" : ""}>
      <td className="px-3 py-2 font-sans">{label}</td>
      <td className="px-3 py-2 text-right">{rand.format(value)}</td>
    </tr>
  )
}
