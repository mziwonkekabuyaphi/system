// app/admin/staff/PayrollRulesPanel.tsx
"use client"

// Overtime, Sunday and public-holiday pay rules, plus the holiday calendar those
// rules use. Rendered inside PayrollManager (payroll.view to look, payroll.manage
// to change; every server action re-checks). Everything is OFF until switched on,
// and changing a rule never alters payslips that are already calculated: the admin
// recalculates the period to apply it.

import { useCallback, useEffect, useRef, useState } from "react"

import { addPublicHoliday, deletePublicHoliday, getPayRulesData, savePayRules } from "../payroll-rules-actions"
import { dateKeyInTz } from "../tz"
import type { AdminPayRules, AdminPublicHoliday } from "../payroll-types"

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const field =
  "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent disabled:opacity-60"

function fmtHoliday(key: string): string {
  const [y, m, d] = key.split("-").map(Number)
  if (!y || !m || !d) return key
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-ZA", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  })
}

/** "" -> null, otherwise a number (NaN if not numeric). */
const parseOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")))

export function PayrollRulesPanel({ timezone, canManage }: { timezone: string; canManage: boolean }) {
  const thisYear = Number(dateKeyInTz(new Date(), timezone).slice(0, 4))
  const [year, setYear] = useState(thisYear)
  const [holidays, setHolidays] = useState<AdminPublicHoliday[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Form state is kept as strings so half-typed numbers don't fight the input.
  const [overtimeEnabled, setOvertimeEnabled] = useState(false)
  const [daily, setDaily] = useState("")
  const [weekly, setWeekly] = useState("")
  const [overtimeMult, setOvertimeMult] = useState("1.5")
  const [sundayEnabled, setSundayEnabled] = useState(false)
  const [sundayMult, setSundayMult] = useState("1.5")
  const [holidayEnabled, setHolidayEnabled] = useState(false)
  const [holidayMult, setHolidayMult] = useState("2")

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [newDate, setNewDate] = useState("")
  const [newName, setNewName] = useState("")
  const [holidayBusy, setHolidayBusy] = useState(false)
  const [holidayError, setHolidayError] = useState<string | null>(null)

  const requestId = useRef(0)
  const rulesLoaded = useRef(false)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setLoadError(null)
    const res = await getPayRulesData(year)
    if (id !== requestId.current) return
    setLoading(false)
    if (!res.ok) {
      setLoadError(res.error)
      return
    }
    setHolidays(res.holidays)
    // Only fill the form the first time; changing the year must not overwrite unsaved edits.
    if (!rulesLoaded.current) {
      rulesLoaded.current = true
      const r: AdminPayRules = res.rules
      setOvertimeEnabled(r.overtimeEnabled)
      setDaily(r.dailyOvertimeAfterHours == null ? "" : String(r.dailyOvertimeAfterHours))
      setWeekly(r.weeklyOvertimeAfterHours == null ? "" : String(r.weeklyOvertimeAfterHours))
      setOvertimeMult(String(r.overtimeMultiplier))
      setSundayEnabled(r.sundayPayEnabled)
      setSundayMult(String(r.sundayMultiplier))
      setHolidayEnabled(r.holidayPayEnabled)
      setHolidayMult(String(r.holidayMultiplier))
    }
  }, [year])

  useEffect(() => {
    void load()
  }, [load])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaved(false)
    setSaveError(null)
    const rules: AdminPayRules = {
      overtimeEnabled,
      dailyOvertimeAfterHours: parseOrNull(daily),
      weeklyOvertimeAfterHours: parseOrNull(weekly),
      overtimeMultiplier: Number(overtimeMult.replace(",", ".")),
      sundayPayEnabled: sundayEnabled,
      sundayMultiplier: Number(sundayMult.replace(",", ".")),
      holidayPayEnabled: holidayEnabled,
      holidayMultiplier: Number(holidayMult.replace(",", ".")),
    }
    setSaving(true)
    const res = await savePayRules(rules)
    setSaving(false)
    if (!res.ok) return setSaveError(res.error)
    setSaved(true)
  }

  async function handleAddHoliday(e: React.FormEvent) {
    e.preventDefault()
    setHolidayError(null)
    setHolidayBusy(true)
    const res = await addPublicHoliday(newDate, newName)
    setHolidayBusy(false)
    if (!res.ok) return setHolidayError(res.error)
    setNewDate("")
    setNewName("")
    const added = Number(newDate.slice(0, 4))
    if (added === year) await load()
    else setYear(added)
  }

  async function handleDeleteHoliday(id: string) {
    setHolidayBusy(true)
    setHolidayError(null)
    const res = await deletePublicHoliday(id)
    setHolidayBusy(false)
    if (!res.ok) return setHolidayError(res.error)
    await load()
  }

  const dirtyHint = "These apply the next time you calculate payroll; payslips already calculated don't change."

  return (
    <details className="rounded-xl border border-line bg-dialog p-4">
      <summary className="cursor-pointer text-base font-semibold text-ink">Overtime and public-holiday pay</summary>

      <div className="mt-3 space-y-5">
        <p className="text-xs text-ink-muted">
          Switch these on to pay premium rates for overtime, Sundays and public holidays. While they&apos;re off, everyone is
          paid their normal hourly rate for every hour. A shift counts on the day the person clocks in. Commission-only staff are
          not affected. For reference, the BCEA minimums are overtime at 1.5x, public-holiday work at 2x, and Sunday work at
          1.5x (2x if the person doesn&apos;t normally work Sundays); your sector or contract may require more, so check with
          your accountant or the Department of Employment and Labour.
        </p>

        {loadError && (
          <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-accent">
            {loadError}
          </p>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <fieldset disabled={!canManage || loading} className="space-y-4">
            <div className="rounded-lg border border-line p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-ink">
                <input type="checkbox" checked={overtimeEnabled} onChange={(e) => setOvertimeEnabled(e.target.checked)} />
                Pay overtime
              </label>
              {overtimeEnabled && (
                <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
                  <label className="text-sm text-ink-muted">
                    After this many hours in a day
                    <input value={daily} onChange={(e) => setDaily(e.target.value)} inputMode="decimal" placeholder="e.g. 9 (optional)" className={field} />
                  </label>
                  <label className="text-sm text-ink-muted">
                    After this many hours in a week
                    <input value={weekly} onChange={(e) => setWeekly(e.target.value)} inputMode="decimal" placeholder="e.g. 45 (optional)" className={field} />
                  </label>
                  <label className="text-sm text-ink-muted">
                    Paid at (times the hourly rate)
                    <input value={overtimeMult} onChange={(e) => setOvertimeMult(e.target.value)} inputMode="decimal" className={field} />
                  </label>
                  <p className="text-xs text-ink-muted sm:col-span-3">
                    Set a daily limit, a weekly limit (Monday to Sunday), or both. An hour is only ever counted as overtime once.
                    Sunday and public-holiday hours are paid at their own rate and don&apos;t count towards these limits.
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-line p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="checkbox" checked={sundayEnabled} onChange={(e) => setSundayEnabled(e.target.checked)} />
                  Pay a Sunday rate
                </label>
                {sundayEnabled && (
                  <label className="mt-3 block text-sm text-ink-muted">
                    Paid at (times the hourly rate)
                    <input value={sundayMult} onChange={(e) => setSundayMult(e.target.value)} inputMode="decimal" className={field} />
                  </label>
                )}
              </div>
              <div className="rounded-lg border border-line p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="checkbox" checked={holidayEnabled} onChange={(e) => setHolidayEnabled(e.target.checked)} />
                  Pay a public-holiday rate
                </label>
                {holidayEnabled && (
                  <label className="mt-3 block text-sm text-ink-muted">
                    Paid at (times the hourly rate)
                    <input value={holidayMult} onChange={(e) => setHolidayMult(e.target.value)} inputMode="decimal" className={field} />
                  </label>
                )}
              </div>
            </div>
          </fieldset>

          {canManage && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={saving || loading} className={btnPrimary}>
                {saving ? "Saving…" : "Save pay rules"}
              </button>
              {saved && (
                <p role="status" className="text-sm text-ink">
                  Saved. {dirtyHint}
                </p>
              )}
              {saveError && (
                <p role="alert" className="text-sm text-accent">
                  {saveError}
                </p>
              )}
            </div>
          )}
        </form>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-ink">Public holidays {year}</h4>
            <div className="flex gap-1">
              <button type="button" onClick={() => setYear((y) => y - 1)} className={btnSecondary} aria-label="Previous year">
                ‹
              </button>
              <button type="button" onClick={() => setYear((y) => y + 1)} className={btnSecondary} aria-label="Next year">
                ›
              </button>
            </div>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            The South African list is built in; when a holiday falls on a Sunday the Monday is listed. Check it against the
            government gazette each year. Add any extra days your shop pays as holidays.
          </p>

          {holidays.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">{loading ? "Loading…" : `No holidays listed for ${year}.`}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
              {holidays.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>
                    <span className="text-ink">{h.name}</span>
                    {h.custom && <span className="ml-2 rounded-full bg-tint-2 px-2 py-0.5 text-xs text-ink-muted">Added by you</span>}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="whitespace-nowrap text-ink-muted tabular-nums">{fmtHoliday(h.date)}</span>
                    {h.custom && canManage && (
                      <button type="button" onClick={() => handleDeleteHoliday(h.id)} disabled={holidayBusy} className={btnSecondary}>
                        Remove
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {canManage && (
            <form onSubmit={handleAddHoliday} className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm text-ink-muted">
                Date
                <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={field} />
              </label>
              <label className="min-w-[200px] flex-1 text-sm text-ink-muted">
                Name
                <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="e.g. Election day" className={field} />
              </label>
              <button type="submit" disabled={holidayBusy || !newDate || !newName.trim()} className={btnSecondary}>
                Add a day
              </button>
            </form>
          )}
          {holidayError && (
            <p role="alert" className="mt-2 text-sm text-accent">
              {holidayError}
            </p>
          )}
        </div>
      </div>
    </details>
  )
}
