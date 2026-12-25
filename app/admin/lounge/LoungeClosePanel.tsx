// app/admin/lounge/LoungeClosePanel.tsx
//
// "Close for the night": shows what is still open (people inside, running sessions, pods to sanitise, unpaid
// bills), the closing checklist, and closes. The server re-checks every rule; this panel only shows and asks.
"use client"

import { useEffect, useState } from "react"

import { closeLounge, loadClosing } from "./lounge-closing-actions"
import { durationText } from "./lounge-report"
import type { ClosingInfo, LoungeFloor } from "./lounge-types"
import { BTN, BTN_PRIMARY, FIELD, Field, SidePanel, money } from "./lounge-ui"

export function LoungeClosePanel({ open, floor, currency = "ZAR", canViewReport = false, onClose, onClosed }: { open: boolean; floor: LoungeFloor; currency?: string; canViewReport?: boolean; onClose: () => void; onClosed: () => void }) {
  const [info, setInfo] = useState<ClosingInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ticked, setTicked] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [checkOut, setCheckOut] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ closingId: string | null; reportSent: number; reportTried: number } | null>(null)

  useEffect(() => {
    if (!open) return
    setInfo(null)
    setError(null)
    setTicked([])
    setNote("")
    setCheckOut(false)
    setDone(null)
    let alive = true
    loadClosing()
      .then((r) => {
        if (!alive) return
        if (r.ok) setInfo(r.info)
        else setError(r.error)
      })
      .catch(() => alive && setError("Couldn't reach the server."))
    return () => {
      alive = false
    }
  }, [open])

  const allTicked = floor.closingChecklist.every((c) => ticked.includes(c))
  const blockedBySessions = (info?.activeSessions ?? 0) > 0
  const blockedByPeople = (info?.insideCount ?? 0) > 0 && !checkOut
  const blockedByChecklist = floor.requireAllClosingItems && !allTicked
  const canClose = info !== null && !busy && done === null && !blockedBySessions && !blockedByPeople && !blockedByChecklist

  async function close() {
    if (!canClose) return
    setBusy(true)
    setError(null)
    try {
      const r = await closeLounge({ ticked, note, checkOutEveryone: checkOut })
      if (r.ok) {
        setDone({ closingId: r.closingId, reportSent: r.reportSent, reportTried: r.reportTried })
        onClosed()
      } else setError(r.error)
    } catch {
      setError("Something went wrong reaching the server. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidePanel
      open={open}
      title="Close for the night"
      subtitle="Go through the checklist before you lock up."
      onRequestClose={onClose}
      footer={
        <div className="space-y-2">
          {error && <p role="status" className="text-sm text-accent">{error}</p>}
          {done && (
            <div role="status" className="space-y-1 text-sm">
              <p className="text-success">The lounge is closed. Good night.</p>
              {done.reportTried > 0 && (
                <p className="text-ink-muted">
                  {done.reportSent === done.reportTried ? `Report sent to ${done.reportSent} ${done.reportSent === 1 ? "number" : "numbers"}.` : `Report reached ${done.reportSent} of ${done.reportTried} numbers. Check the WhatsApp templates in Floor rules.`}
                </p>
              )}
              {canViewReport && done.closingId && <a className="text-ink underline" href={`/admin/lounge/closing/${done.closingId}`}>Download the closing report (PDF)</a>}
            </div>
          )}
          <div className="flex gap-2">
            {done === null && <button type="button" className={BTN_PRIMARY} disabled={!canClose} onClick={() => void close()}>{busy ? "Closing…" : "Close the lounge"}</button>}
            <button type="button" className={BTN} disabled={busy} onClick={onClose}>{done !== null ? "Done" : "Cancel"}</button>
          </div>
        </div>
      }
    >
      {!info ? (
        <p className="py-10 text-center text-sm text-ink-muted">{error ?? "Loading…"}</p>
      ) : (
        <>
          {info.tonight && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">Tonight so far</h3>
              <ul className="divide-y divide-line rounded-lg border border-line bg-card text-sm">
                <li className="flex justify-between px-4 py-2 text-ink"><span>Takings</span><span className="font-medium">{money(info.tonight.total, currency)}</span></li>
                <li className="flex justify-between px-4 py-2 text-ink"><span>Paid / unpaid</span><span>{money(info.tonight.paid, currency)} / {money(info.tonight.unpaid, currency)}</span></li>
                <li className="flex justify-between px-4 py-2 text-ink"><span>Sessions</span><span>{info.tonight.sessions}{info.tonight.sessions > 0 ? ` · avg ${durationText(info.tonight.avgSessionMinutes)}` : ""}</span></li>
                <li className="flex justify-between px-4 py-2 text-ink"><span>Let in / refused / guests</span><span>{info.tonight.admitted} / {info.tonight.refused} / {info.tonight.guests}</span></li>
              </ul>
              {floor.closingReportPhones.length > 0 && <p className="text-xs text-ink-muted">A report goes to {floor.closingReportPhones.length} {floor.closingReportPhones.length === 1 ? "number" : "numbers"} when you close.</p>}
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Still open</h3>
            <ul className="divide-y divide-line rounded-lg border border-line bg-card text-sm">
              <li className={`flex justify-between px-4 py-2 ${blockedBySessions ? "text-danger" : "text-ink"}`}>
                <span>Running sessions</span><span>{info.activeSessions}{blockedBySessions ? " · end them first" : ""}</span>
              </li>
              <li className="flex justify-between px-4 py-2 text-ink"><span>People inside</span><span>{info.insideCount}</span></li>
              <li className="flex justify-between px-4 py-2 text-ink"><span>Waiting to be sanitised</span><span>{info.uncleanPods.length ? info.uncleanPods.join(", ") : "None"}</span></li>
              <li className="flex justify-between px-4 py-2 text-ink"><span>Unpaid bills</span><span>{info.unpaidSessions}</span></li>
            </ul>
            {(info.unpaidSessions > 0 || info.uncleanPods.length > 0) && (
              <p className="text-xs text-ink-muted">These don&apos;t stop you closing, but they are written on tonight&apos;s closing record.</p>
            )}
            {info.lastClosedAt && <p className="text-xs text-ink-muted">Last closed {new Date(info.lastClosedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })}.</p>}
          </section>

          {info.insideCount > 0 && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={checkOut} onChange={(e) => setCheckOut(e.target.checked)} />
              Check everyone out ({info.insideCount} still inside)
            </label>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Closing checklist</h3>
            <ul className="space-y-1.5">
              {floor.closingChecklist.map((c) => (
                <li key={c}>
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={ticked.includes(c)} onChange={(e) => setTicked(e.target.checked ? [...ticked, c] : ticked.filter((x) => x !== c))} />
                    {c}
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <Field label="Note for the owner (optional)">
            <input className={FIELD} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </>
      )}
    </SidePanel>
  )
}
