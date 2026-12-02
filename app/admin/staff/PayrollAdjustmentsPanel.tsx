// app/admin/staff/PayrollAdjustmentsPanel.tsx
"use client"

// Bonuses, tips, allowances, advances, loan repayments and other one-off pay
// changes for the pay period selected on the Payroll tab. Rendered inside
// PayrollManager (payroll.view); adding and removing need payroll.manage and
// are re-checked by every server action.
//
// Entries are only picked up when payroll is (re)calculated for the period, and
// they lock once that person's payslip covering the date is marked paid.

import { useCallback, useEffect, useRef, useState } from "react"

import { addPayrollAdjustment, deletePayrollAdjustment, getPayrollAdjustments } from "../payroll-rules-actions"
import type {
  AdminAdjustmentCategory,
  AdminAdjustmentKind,
  AdminPayrollAdjustment,
} from "../payroll-types"

const rand = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" })

const CATEGORY_LABEL: Record<AdminAdjustmentCategory, string> = {
  bonus: "Bonus",
  tip: "Tips",
  allowance: "Allowance",
  reimbursement: "Reimbursement",
  advance: "Advance",
  loan_repayment: "Loan repayment",
  uniform: "Uniform / equipment",
  garnishee: "Garnishee order",
  other: "Other",
}
const EARNING_CATEGORIES: AdminAdjustmentCategory[] = ["bonus", "tip", "allowance", "reimbursement", "other"]
const DEDUCTION_CATEGORIES: AdminAdjustmentCategory[] = ["advance", "loan_repayment", "uniform", "garnishee", "other"]

function fmtDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number)
  if (!y || !m || !d) return key
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-ZA", { timeZone: "UTC", day: "numeric", month: "short" })
}

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

export function PayrollAdjustmentsPanel({
  start,
  end,
  canManage,
}: {
  start: string
  end: string
  canManage: boolean
}) {
  const [items, setItems] = useState<AdminPayrollAdjustment[]>([])
  const [staff, setStaff] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)

  const [staffId, setStaffId] = useState("")
  const [kind, setKind] = useState<AdminAdjustmentKind>("earning")
  const [category, setCategory] = useState<AdminAdjustmentCategory>("bonus")
  const [description, setDescription] = useState("")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(end)
  const [taxable, setTaxable] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    const res = await getPayrollAdjustments(start, end)
    if (id !== requestId.current) return
    setLoading(false)
    if (!res.ok) {
      setItems([])
      setError(res.error)
      return
    }
    setItems(res.adjustments)
    setStaff(res.staff)
  }, [start, end])

  useEffect(() => {
    setChanged(false)
    setDate((d) => (d >= start && d <= end ? d : end))
    void load()
  }, [load, start, end])

  function chooseKind(next: AdminAdjustmentKind) {
    setKind(next)
    setCategory(next === "earning" ? "bonus" : "advance")
    setTaxable(true)
  }

  function chooseCategory(next: AdminAdjustmentCategory) {
    setCategory(next)
    // Paying back expenses is normally not income.
    if (next === "reimbursement") setTaxable(false)
    else if (kind === "earning") setTaxable(true)
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (!staffId) return setFormError("Choose a staff member.")
    const value = Number(amount.replace(",", "."))
    if (!Number.isFinite(value) || value <= 0) return setFormError("Enter an amount greater than 0.")
    setBusy(true)
    const res = await addPayrollAdjustment({ staffId, date, kind, category, description, amount: value, taxable })
    setBusy(false)
    if (!res.ok) return setFormError(res.error)
    setDescription("")
    setAmount("")
    setChanged(true)
    await load()
  }

  async function handleDelete(id: string) {
    setBusy(true)
    setError(null)
    const res = await deletePayrollAdjustment(id)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setChanged(true)
    await load()
  }

  const earningsTotal = items.filter((i) => i.kind === "earning").reduce((t, i) => t + i.amount, 0)
  const deductionsTotal = items.filter((i) => i.kind === "deduction").reduce((t, i) => t + i.amount, 0)

  return (
    <section className="rounded-xl border border-line bg-dialog p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">Bonuses and deductions</h3>
        {items.length > 0 && (
          <p className="text-xs text-ink-muted tabular-nums">
            Additions {rand.format(earningsTotal)} · Deductions {rand.format(deductionsTotal)}
          </p>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        One-off extras dated inside this pay period: bonuses, tips and allowances add to pay; advances, loan repayments and
        similar come off after tax. They appear on the payslip when you calculate payroll. Deductions only apply to people who
        have pay due in the period, and should be agreed with the employee (see BCEA section 34).
      </p>

      {changed && (
        <p role="status" className="mt-3 rounded-lg border border-line-strong bg-tint-2 p-3 text-sm text-ink">
          Saved. Choose “Calculate payroll” (or “Recalculate payroll”) to apply this to the payslips.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-accent">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">Nothing added for this period.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-tint-2 text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Staff</th>
                <th className="px-3 py-2 font-medium">What</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDay(i.date)}</td>
                  <td className="px-3 py-2">{i.staffName}</td>
                  <td className="px-3 py-2">
                    <p className="text-ink">{i.description}</p>
                    <p className="text-xs text-ink-muted">
                      {CATEGORY_LABEL[i.category]}
                      {i.kind === "earning" && !i.taxable ? " · not taxed" : ""}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <span className={i.kind === "earning" ? "text-success-strong" : "text-accent"}>
                      {i.kind === "earning" ? "+" : "−"}
                      {rand.format(i.amount)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {i.locked ? (
                      <span className="text-xs text-ink-muted">Paid</span>
                    ) : (
                      canManage && (
                        <button type="button" onClick={() => handleDelete(i.id)} disabled={busy} className={btnSecondary}>
                          Remove
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canManage && (
        <form onSubmit={handleAdd} className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-6">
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
            Adds to or takes from pay
            <select value={kind} onChange={(e) => chooseKind(e.target.value as AdminAdjustmentKind)} className={field}>
              <option value="earning">Adds to pay</option>
              <option value="deduction">Deduction</option>
            </select>
          </label>
          <label className="text-sm text-ink-muted sm:col-span-2">
            Type
            <select
              value={category}
              onChange={(e) => chooseCategory(e.target.value as AdminAdjustmentCategory)}
              className={field}
            >
              {(kind === "earning" ? EARNING_CATEGORIES : DEDUCTION_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-ink-muted sm:col-span-3">
            Description (shown on the payslip)
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
              placeholder={kind === "earning" ? "e.g. December bonus" : "e.g. Salary advance"}
              className={field}
            />
          </label>
          <label className="text-sm text-ink-muted sm:col-span-1">
            Amount (R)
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              className={field}
            />
          </label>
          <label className="text-sm text-ink-muted sm:col-span-2">
            Date
            <input type="date" value={date} min={start} max={end} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          {kind === "earning" && (
            <label className="flex items-center gap-2 text-sm text-ink-muted sm:col-span-4">
              <input type="checkbox" checked={taxable} onChange={(e) => setTaxable(e.target.checked)} />
              Include in the PAYE / UIF estimate (untick for expense refunds and other non-taxable amounts)
            </label>
          )}
          <div className="flex items-center gap-3 sm:col-span-6">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? "Saving…" : "Add to this period"}
            </button>
            {formError && (
              <p role="alert" className="text-sm text-accent">
                {formError}
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
