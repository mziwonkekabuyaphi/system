// app/admin/staff/TimesheetManager.tsx
"use client"

// Staff > Timesheets (staff.manage; every server action re-checks).
//
//  - "Needs attention": shifts someone forgot to clock out of, shifts the system
//    closed for that reason (the clock-out is an estimate), and unusually long
//    shifts nobody has confirmed. Fix the times, confirm them, or remove the shift.
//  - A date-range list of every shift, each editable, plus "Add a missed shift".
//  - Forgotten clock-out settings (auto-close is off until a shop turns it on).
//
// Every change needs a reason and is kept in an audit trail (shown when you edit a
// shift that has been changed before). Changes to a shift in a pay period that is
// already paid are refused by the database.

import { useCallback, useEffect, useRef, useState } from "react"

import {
  correctTimesheetShift,
  getShiftHistory,
  getTimesheetData,
  saveTimesheetSettings,
} from "./demoActions"
import type {
  AdminShiftHistoryEntry,
  AdminTimesheetAction,
  AdminTimesheetData,
  AdminTimesheetSettings,
  AdminTimesheetShift,
} from "../../../admin/timesheet-types"
import { addDaysKey, dateKeyInTz, formatDateShort, formatDuration } from "../../../admin/tz"
import { ClockDevicesPanel } from "./ClockDevicesPanel"
import { HoursReportPanel } from "./HoursReportPanel"

const num = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 2 })

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const btnDanger =
  "rounded-lg border border-accent/30 px-3 py-1.5 text-sm text-accent transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
const field =
  "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent disabled:opacity-60"

const REASON_CHIPS = ["Forgot to clock out", "Forgot to clock in", "Wrong time entered", "Tablet wasn't working"]

/** "HH:mm" (24-hour) of an instant in the shop's timezone. */
function hm(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso))
}
/** Value for an <input type="datetime-local"> showing the instant in shop time. */
function toLocalInput(iso: string | null, tz: string): string {
  return iso ? `${dateKeyInTz(iso, tz)}T${hm(iso, tz)}` : ""
}
function whenLabel(iso: string, tz: string): string {
  return `${formatDateShort(dateKeyInTz(iso, tz))} ${hm(iso, tz)}`
}
/** Hours between two shop-time inputs, or null if either is missing / not in order. */
function hoursBetween(a: string, b: string): number | null {
  if (!a || !b) return null
  const ms = Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)
  return Number.isFinite(ms) && ms > 0 ? ms / 3_600_000 : null
}

type EditorState =
  | { mode: "edit" | "close" | "void"; shift: AdminTimesheetShift }
  | { mode: "add"; shift?: undefined }

export function TimesheetManager({ timezone }: { timezone: string }) {
  const today = dateKeyInTz(new Date(), timezone)
  const [start, setStart] = useState(addDaysKey(today, -13))
  const [end, setEnd] = useState(today)
  const [staffFilter, setStaffFilter] = useState("")

  const [data, setData] = useState<AdminTimesheetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    const res = await getTimesheetData(start, end, staffFilter || undefined)
    if (id !== requestId.current) return
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setError(null)
    setData(res.data)
  }, [start, end, staffFilter])

  useEffect(() => {
    void load()
  }, [load])

  async function approve(shift: AdminTimesheetShift) {
    setBusyId(shift.id)
    setNotice(null)
    const res = await correctTimesheetShift({ action: "approve", shiftId: shift.id })
    setBusyId(null)
    if (!res.ok) return setError(res.error)
    setNotice("Confirmed. Recalculate payroll if this period was already calculated.")
    await load()
  }

  function onSaved(message: string) {
    setEditor(null)
    setNotice(message)
    void load()
  }

  const settings = data?.settings
  const attention = data?.attention ?? []

  const flagText = (s: AdminTimesheetShift): string => {
    if (s.flag === "still_open") return `Still clocked in since ${whenLabel(s.loginTime, timezone)} (${formatDuration(Date.now() - new Date(s.loginTime).getTime())}). Not counted in pay.`
    if (s.flag === "auto_closed")
      return `Not clocked out. Closed automatically at ${s.logoutTime ? hm(s.logoutTime, timezone) : "?"} (${num.format(s.hoursWorked ?? 0)} h credited, an estimate). Confirm or correct it.`
    return `${num.format(s.hoursWorked ?? 0)} h long. Is that right? Confirm it or correct the times.`
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-ink-muted">
          Fix forgotten clock-outs and wrong times here. Every change needs a reason and is kept on record. Shifts in a pay
          period that has already been paid can&apos;t be changed.
        </p>
        <button type="button" onClick={() => setEditor({ mode: "add" })} className={btnPrimary}>
          Add a missed shift
        </button>
      </div>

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

      {/* ---------------- Needs attention ---------------- */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">
          Needs attention
          <span className="ml-2 font-normal text-ink-muted">{attention.length}</span>
        </h3>
        {data && attention.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong px-5 py-6 text-center text-sm text-ink-muted">
            Nothing to check. No forgotten clock-outs or unusually long shifts.
          </p>
        ) : (
          <ul className="space-y-2">
            {attention.map((s) => (
              <li key={s.id} className="rounded-lg border border-warn-line bg-warn-soft p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{s.staffName}</p>
                    <p className="mt-0.5 text-warn-strong">{flagText(s)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.locked ? (
                      <span className="text-xs text-ink-muted">Paid period: times can&apos;t be changed</span>
                    ) : s.status === "active" ? (
                      <button type="button" onClick={() => setEditor({ mode: "close", shift: s })} className={btnPrimary}>
                        Set clock-out time
                      </button>
                    ) : (
                      <button type="button" onClick={() => setEditor({ mode: "edit", shift: s })} className={btnSecondary}>
                        Fix times
                      </button>
                    )}
                    {s.status === "completed" && (
                      <button type="button" onClick={() => approve(s)} disabled={busyId === s.id} className={btnSecondary}>
                        {busyId === s.id ? "Saving…" : "It's correct"}
                      </button>
                    )}
                    {!s.locked && (
                      <button type="button" onClick={() => setEditor({ mode: "void", shift: s })} className={btnDanger}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ---------------- All shifts ---------------- */}
      <div>
        <div className="mb-2 flex flex-wrap items-end gap-3">
          <h3 className="mr-auto text-sm font-semibold text-ink">Shifts</h3>
          <label className="text-xs text-ink-muted">
            From
            <input type="date" value={start} max={end} onChange={(e) => e.target.value && setStart(e.target.value)} className={field} />
          </label>
          <label className="text-xs text-ink-muted">
            To
            <input type="date" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} className={field} />
          </label>
          <label className="text-xs text-ink-muted">
            Person
            <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className={field}>
              <option value="">Everyone</option>
              {(data?.staff ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading && !data ? (
          <p className="text-sm text-ink-muted">Loading…</p>
        ) : (data?.shifts.length ?? 0) === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong px-5 py-6 text-center text-sm text-ink-muted">
            No shifts in this range.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-tint-2 text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Staff</th>
                  <th className="px-3 py-2 font-medium">Clock in</th>
                  <th className="px-3 py-2 font-medium">Clock out</th>
                  <th className="px-3 py-2 text-right font-medium">Hours</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data?.shifts.map((s) => (
                  <tr key={s.id} className={s.status === "voided" ? "text-ink-muted line-through decoration-ink-muted/50" : ""}>
                    <td className="px-3 py-2">
                      {s.staffName}
                      <span className="no-underline">
                        {s.status === "voided" && <Badge>Removed</Badge>}
                        {s.status === "active" && <Badge tone="live">Clocked in</Badge>}
                        {s.corrected && s.status !== "voided" && <Badge>{s.source === "manual" ? "Added by manager" : "Edited"}</Badge>}
                        {s.flag && s.status !== "voided" && <Badge tone="warn">Check</Badge>}
                        {s.offDevice && s.status !== "voided" && <Badge tone="warn">Not on a shop tablet</Badge>}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{whenLabel(s.loginTime, timezone)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{s.logoutTime ? whenLabel(s.logoutTime, timezone) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.hoursWorked != null ? num.format(s.hoursWorked) : "—"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap no-underline">
                      {s.status === "voided" ? null : s.locked ? (
                        <span className="text-xs text-ink-muted">Paid</span>
                      ) : (
                        <span className="flex justify-end gap-2">
                          {s.status === "active" ? (
                            <button type="button" onClick={() => setEditor({ mode: "close", shift: s })} className={btnSecondary}>
                              Set clock-out
                            </button>
                          ) : (
                            <button type="button" onClick={() => setEditor({ mode: "edit", shift: s })} className={btnSecondary}>
                              Edit
                            </button>
                          )}
                          <button type="button" onClick={() => setEditor({ mode: "void", shift: s })} className={btnDanger}>
                            Remove
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data?.truncated && (
          <p className="mt-2 text-xs text-ink-muted">Showing the most recent 500 shifts. Narrow the date range or pick one person to see the rest.</p>
        )}
      </div>

      <HoursReportPanel timezone={timezone} />

      <ClockDevicesPanel timezone={timezone} />

      {settings && <TimesheetSettingsPanel settings={settings} onSaved={() => void load()} />}

      {editor && (
        <TimesheetEditor
          key={`${editor.mode}-${editor.shift?.id ?? "new"}`}
          editor={editor}
          timezone={timezone}
          staff={data?.staff ?? []}
          today={today}
          onClose={() => setEditor(null)}
          onSaved={onSaved}
        />
      )}
    </section>
  )
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "warn" | "live" }) {
  const cls =
    tone === "warn"
      ? "bg-warn-soft text-warn-strong"
      : tone === "live"
        ? "bg-success/15 text-success-strong"
        : "bg-tint-2 text-ink-muted"
  return <span className={`ml-2 rounded-full px-2 py-0.5 text-xs no-underline ${cls}`}>{children}</span>
}

// ---------------------------------------------------------------------------
// Edit / set clock-out / add / remove dialog
// ---------------------------------------------------------------------------
function TimesheetEditor({
  editor,
  timezone,
  staff,
  today,
  onClose,
  onSaved,
}: {
  editor: EditorState
  timezone: string
  staff: Array<{ id: string; name: string }>
  today: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const { mode } = editor
  const shift = editor.shift

  const [staffId, setStaffId] = useState("")
  const [loginLocal, setLoginLocal] = useState(mode === "add" ? `${today}T09:00` : toLocalInput(shift?.loginTime ?? null, timezone))
  const [logoutLocal, setLogoutLocal] = useState(mode === "edit" ? toLocalInput(shift?.logoutTime ?? null, timezone) : mode === "add" ? `${today}T17:00` : "")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<AdminShiftHistoryEntry[]>([])

  useEffect(() => {
    if (!shift?.corrected || mode === "void") return
    let alive = true
    void getShiftHistory(shift.id).then((res) => {
      if (alive && res.ok) setHistory(res.entries)
    })
    return () => {
      alive = false
    }
  }, [shift?.id, shift?.corrected, mode])

  const hours = mode === "void" ? null : hoursBetween(loginLocal, logoutLocal)
  const title =
    mode === "add" ? "Add a missed shift" : mode === "close" ? "Set the clock-out time" : mode === "void" ? "Remove this shift" : "Edit shift times"

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (mode === "add" && !staffId) return setError("Choose a staff member.")
    if (mode !== "void" && hours == null) return setError("Clock-out must be after clock-in.")
    if (reason.trim().length < 3) return setError("Give a reason for the change.")

    const action: AdminTimesheetAction = mode
    setBusy(true)
    const res = await correctTimesheetShift({
      action,
      shiftId: shift?.id,
      staffId: mode === "add" ? staffId : undefined,
      loginLocal: mode === "edit" || mode === "add" ? loginLocal : undefined,
      logoutLocal: mode === "void" ? undefined : logoutLocal,
      reason,
    })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    onSaved(
      mode === "void"
        ? "Shift removed. It won't be counted in pay. Recalculate payroll if the period was already calculated."
        : "Saved. Recalculate payroll if this period was already calculated.",
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-line bg-dialog p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-[family-name:var(--font-admin-serif)] text-lg text-ink">{title}</h3>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-md px-2 text-2xl leading-none text-ink-muted hover:text-ink disabled:opacity-50">
            ×
          </button>
        </div>

        {shift && (
          <p className="text-sm text-ink-muted">
            {shift.staffName}: {whenLabel(shift.loginTime, timezone)}
            {shift.logoutTime ? ` to ${hm(shift.logoutTime, timezone)}` : ", still clocked in"}
            {shift.hoursWorked != null ? ` (${num.format(shift.hoursWorked)} h)` : ""}
          </p>
        )}

        {mode === "void" && (
          <p className="rounded-lg border border-warn-line bg-warn-soft p-3 text-sm text-warn-strong">
            The shift stays on record but is left out of pay and attendance. Use this for a shift that never happened or was
            entered by mistake.
          </p>
        )}

        {mode === "add" && (
          <label className="block text-sm text-ink-muted">
            Staff member
            <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={field}>
              <option value="">Choose…</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode !== "void" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm text-ink-muted">
              Clock in
              <input
                type="datetime-local"
                value={loginLocal}
                onChange={(e) => setLoginLocal(e.target.value)}
                disabled={mode === "close"}
                className={field}
              />
            </label>
            <label className="block text-sm text-ink-muted">
              Clock out
              <input type="datetime-local" value={logoutLocal} onChange={(e) => setLogoutLocal(e.target.value)} className={field} />
            </label>
            <p className="text-xs text-ink-muted sm:col-span-2" aria-live="polite">
              Times are in the shop&apos;s time zone.
              {hours != null && <span className="ml-1 font-medium text-ink">That&apos;s {num.format(Math.round(hours * 100) / 100)} hours.</span>}
            </p>
          </div>
        )}

        <div>
          <label className="block text-sm text-ink-muted">
            Reason (kept on record)
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Forgot to clock out, left at 6 pm" className={field} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {REASON_CHIPS.map((chip) => (
              <button key={chip} type="button" onClick={() => setReason(chip)} className="rounded-full border border-line-strong px-2.5 py-1 text-xs text-ink-muted hover:bg-tint-2">
                {chip}
              </button>
            ))}
          </div>
        </div>

        {history.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Earlier changes</h4>
            <ul className="mt-1 space-y-1 text-xs text-ink-muted">
              {history.map((h) => (
                <li key={h.id}>
                  {whenLabel(h.createdAt, timezone)}, {h.actorName ?? "Automatically"}: {historyText(h, timezone)}
                  {h.reason ? ` (${h.reason})` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={mode === "void" ? btnDanger : btnPrimary}>
            {busy ? "Saving…" : mode === "void" ? "Remove shift" : "Save"}
          </button>
        </div>
      </form>
    </div>
  )
}

function historyText(h: AdminShiftHistoryEntry, tz: string): string {
  const span = (a: string | null, b: string | null, hrs: number | null) =>
    a ? `${whenLabel(a, tz)}${b ? ` to ${hm(b, tz)}` : ""}${hrs != null ? ` (${num.format(hrs)} h)` : ""}` : "none"
  switch (h.action) {
    case "add":
      return `added ${span(h.newLogin, h.newLogout, h.newHours)}`
    case "void":
      return "removed"
    case "approve":
      return "confirmed as correct"
    case "auto_close":
      return `closed automatically at ${h.newLogout ? hm(h.newLogout, tz) : "?"}`
    case "close":
      return `clock-out set to ${h.newLogout ? whenLabel(h.newLogout, tz) : "?"}`
    default:
      return `${span(h.oldLogin, h.oldLogout, h.oldHours)} changed to ${span(h.newLogin, h.newLogout, h.newHours)}`
  }
}

// ---------------------------------------------------------------------------
// Forgotten clock-out settings
// ---------------------------------------------------------------------------
function TimesheetSettingsPanel({ settings, onSaved }: { settings: AdminTimesheetSettings; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(settings.autoCloseEnabled)
  const [maxHours, setMaxHours] = useState(String(settings.maxShiftHours))
  const [credit, setCredit] = useState(String(settings.autoCloseDefaultHours))
  const [breakMins, setBreakMins] = useState(String(settings.unpaidBreakMinutes))
  const [breakAfter, setBreakAfter] = useState(String(settings.breakAfterHours))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaved(false)
    setError(null)
    setBusy(true)
    const res = await saveTimesheetSettings({
      autoCloseEnabled: enabled,
      maxShiftHours: Number(maxHours.replace(",", ".")),
      autoCloseDefaultHours: Number(credit.replace(",", ".")),
      unpaidBreakMinutes: Number(breakMins),
      breakAfterHours: Number(breakAfter.replace(",", ".")),
    })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setSaved(true)
    onSaved()
  }

  return (
    <details className="rounded-xl border border-line bg-dialog p-4">
      <summary className="cursor-pointer text-base font-semibold text-ink">Timesheet settings: breaks and forgotten clock-outs</summary>
      <form onSubmit={save} className="mt-3 space-y-4">
        <p className="text-xs text-ink-muted">
          A shift open (or recorded) for longer than the limit below is treated as a forgotten clock-out and listed under
          &ldquo;Needs attention&rdquo;. That list works whatever you choose here. Turning automatic handling on goes further:
          shifts left open past the limit are closed overnight, and when someone forgot to clock out the day before, their next
          PIN entry clocks them <em>in</em> instead of recording one enormous shift.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-sm text-ink-muted">
            Unpaid break (minutes). 0 = none
            <input value={breakMins} onChange={(e) => setBreakMins(e.target.value)} inputMode="numeric" className={field} />
          </label>
          <label className="block text-sm text-ink-muted">
            Taken off shifts longer than (hours)
            <input value={breakAfter} onChange={(e) => setBreakAfter(e.target.value)} inputMode="decimal" className={field} />
          </label>
          <p className="text-xs text-ink-muted sm:col-span-2">
            The break is deducted automatically when payroll is calculated, so staff don&apos;t have to clock out for lunch. The
            shift on record isn&apos;t changed. Only use this if the break really is unpaid in the employment contract.
          </p>
        </div>
        <label className="block text-sm text-ink-muted">
          A shift longer than this many hours is probably forgotten
          <input value={maxHours} onChange={(e) => setMaxHours(e.target.value)} inputMode="decimal" className={`${field} max-w-[8rem]`} />
        </label>
        <label className="flex items-center gap-2 text-sm font-medium text-ink">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Handle forgotten clock-outs automatically
        </label>
        {enabled && (
          <label className="block text-sm text-ink-muted">
            Hours to credit when there&apos;s no scheduled shift to go by
            <input value={credit} onChange={(e) => setCredit(e.target.value)} inputMode="decimal" className={`${field} max-w-[8rem]`} />
            <span className="mt-1 block text-xs">
              An auto-closed shift ends at the end of the scheduled shift the person was clocked into. With no schedule it
              earns this many hours; 0 means nothing is paid until you set the real time. Either way it is flagged for you to
              confirm.
            </span>
          </label>
        )}
        <div className="flex items-center gap-3">
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy ? "Saving…" : "Save settings"}
          </button>
          {saved && (
            <p role="status" className="text-sm text-ink">
              Saved.
            </p>
          )}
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
