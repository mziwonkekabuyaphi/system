"use client"

// app/admin/events/CancelEventDialog.tsx
// Shows what a cancellation touches, runs it in batches, then lists refunds to pay by hand.

import { useCallback, useEffect, useState } from "react"
import { cancelEventBatch, loadCancelSummary, type CancelSummary } from "./cancel-actions"
import { formatMoney } from "./format"
import type { EventSummary } from "./types"
import { BTN_DANGER, BTN_GHOST, Modal, WELL } from "./ui"

export function CancelEventDialog({ event, currency, onClose, onChanged }: { event: EventSummary; currency: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const [summary, setSummary] = useState<CancelSummary | null>(null)
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  const load = useCallback(async () => {
    const res = await loadCancelSummary(event.id)
    if (res.ok) setSummary(res.data)
    else setErrors([res.error])
  }, [event.id])
  useEffect(() => { void load() }, [load])

  async function run() {
    setBusy(true)
    setErrors([])
    const skip: string[] = []
    const problems = new Set<string>()
    let tickets = 0
    let tables = 0
    let messages = 0
    for (;;) {
      const res = await cancelEventBatch(event.id, notify, skip)
      if (!res.ok) { problems.add(res.error); break }
      const b = res.data
      tickets += b.ticketsDone
      tables += b.tablesDone
      messages += b.messagesSent
      for (const f of b.failures) { skip.push(f.id); problems.add(f.message) }
      setProgress(`${tickets} tickets and ${tables} tables refunded, ${messages} messages sent`)
      if (b.remaining === 0 || b.ticketsDone + b.tablesDone + b.messagesSent + b.failures.length === 0) break
    }
    setErrors([...problems])
    await load()
    await onChanged()
    setBusy(false)
  }

  const cancelled = summary?.status === "cancelled"
  const left = summary ? summary.unusedTickets + summary.tables : 0

  return (
    <Modal
      title={cancelled ? "Cancelled event" : "Cancel event"}
      size="lg"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className={BTN_GHOST} onClick={onClose} disabled={busy}>Close</button>
          {summary && (!cancelled || left > 0) && (
            <button type="button" className={BTN_DANGER} onClick={run} disabled={busy}>
              {busy ? "Working…" : cancelled ? "Finish refunds" : "Cancel event and refund"}
            </button>
          )}
        </>
      }
    >
      {!summary ? (
        <p className="text-sm text-stone-500">{errors[0] ?? "Checking tickets and tables…"}</p>
      ) : (
        <div className="space-y-3 text-sm text-stone-700">
          <p className="font-bold text-stone-900">{event.name}</p>
          <ul className={`${WELL} list-disc space-y-1 p-3 pl-7`}>
            <li>{summary.unusedTickets} unused tickets and {summary.tables} table bookings to refund</li>
            <li>{formatMoney(summary.passportTotal, currency)} goes back to Passports automatically</li>
            {summary.usedTickets > 0 && <li>{summary.usedTickets} tickets already scanned in are not refunded</li>}
            {summary.tablesBlocked.length > 0 && <li>Settle these tables yourself (seated or tab used): {summary.tablesBlocked.join(", ")}</li>}
          </ul>
          {(!cancelled || left > 0) && (
            <>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={busy} />
                Send ticket and table holders a WhatsApp notice
              </label>
              <p className="text-xs text-stone-500">Cash, card and EFT refunds are only recorded here; you still pay them yourself. Cash refunds need your till shift open. This can&apos;t be undone.</p>
            </>
          )}
          {progress && <p role="status">{progress}</p>}
          {errors.map((e) => <p key={e} role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-red-600">{e}</p>)}
          {summary.manualRefunds.length > 0 && (
            <div>
              <p className="font-medium">Refunds to pay by hand</p>
              <ul className={`${WELL} mt-1 max-h-48 space-y-1 overflow-y-auto p-3`}>
                {summary.manualRefunds.map((m, i) => (
                  <li key={i}>{m.name ?? "Walk-in"}{m.phone ? ` · ${m.phone}` : ""} · {formatMoney(m.amount, currency)} ({m.method})</li>
                ))}
              </ul>
            </div>
          )}
          {cancelled && summary.unsentPhones.length > 0 && <p className="text-xs">Not reached on WhatsApp, please contact: {summary.unsentPhones.join(", ")}</p>}
        </div>
      )}
    </Modal>
  )
}
