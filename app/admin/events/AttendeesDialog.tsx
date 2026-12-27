"use client"

// app/admin/events/AttendeesDialog.tsx
// Who holds each ticket: fix or add a name (e.g. at the door), search, download the list.

import { useCallback, useEffect, useMemo, useState } from "react"
import { exportAttendeesCsv, loadAttendees, setTicketHolder, type AttendeeRow } from "./attendee-actions"
import type { EventSummary } from "./types"
import { BTN_GHOST, BTN_PRIMARY, INPUT, Modal } from "./ui"

export function AttendeesDialog({ event, canEdit, onClose }: { event: EventSummary; canEdit: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<AttendeeRow[] | null>(null)
  const [query, setQuery] = useState("")
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const res = await loadAttendees(event.id)
    if (res.ok) setRows(res.data)
    else setMessage({ ok: false, text: res.error })
  }, [event.id])
  useEffect(() => { void load() }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!rows) return []
    if (!q) return rows
    return rows.filter((r) => [r.holderName, r.ticketNumber, r.buyerName, r.buyerPhone, r.seat, r.tier].some((v) => v?.toLowerCase().includes(q)))
  }, [rows, query])

  async function save(row: AttendeeRow) {
    const next = (edits[row.ticketId] ?? row.holderName ?? "").trim()
    if (next === (row.holderName ?? "")) return
    const res = await setTicketHolder(row.ticketId, next)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    setMessage({ ok: true, text: next ? `Saved ${next}.` : "Name removed." })
    setEdits((e) => {
      const { [row.ticketId]: _drop, ...rest } = e
      void _drop
      return rest
    })
    await load()
  }

  async function download() {
    const res = await exportAttendeesCsv(event.id)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    const url = URL.createObjectURL(new Blob(["\uFEFF" + res.data], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${event.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "event"}-attendees.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const unnamed = rows ? rows.filter((r) => !r.holderName).length : 0

  return (
    <Modal
      title={`Attendees · ${event.name}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_GHOST} onClick={onClose}>Close</button>
          <button type="button" className={BTN_PRIMARY} onClick={() => void download()} disabled={!rows || rows.length === 0}>Download CSV</button>
        </>
      }
    >
      {!rows ? (
        <p className="text-sm text-stone-500">{message?.text ?? "Loading attendees…"}</p>
      ) : (
        <div className="space-y-3 text-sm text-stone-700">
          <p className="text-xs text-stone-500">{rows.length} tickets · {rows.length - unnamed} named · {unnamed} still without a name</p>
          <input className={INPUT} placeholder="Search name, ticket, seat or phone" aria-label="Search attendees" value={query} onChange={(e) => setQuery(e.target.value)} />
          {message && <p role="status" className={`rounded-xl px-3 py-2 ${message.ok ? "bg-emerald-500/10 text-emerald-700" : "bg-red-500/10 text-red-600"}`}>{message.text}</p>}
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200">
            {shown.slice(0, 300).map((r) => (
              <li key={r.ticketId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-stone-500">
                    {r.ticketNumber} · {r.tier}{r.seat ? ` · ${r.seat}` : ""}{r.checkedIn ? " · checked in" : ""}
                  </p>
                  <p className="truncate text-xs text-stone-400">Bought by {r.buyerName ?? r.buyerPhone ?? "walk-in"}</p>
                </div>
                {canEdit ? (
                  <input
                    className={`${INPUT} !w-52`}
                    aria-label={`Name for ticket ${r.ticketNumber}`}
                    placeholder="Add a name"
                    value={edits[r.ticketId] ?? r.holderName ?? ""}
                    maxLength={80}
                    onChange={(e) => setEdits((x) => ({ ...x, [r.ticketId]: e.target.value }))}
                    onBlur={() => void save(r)}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur() }}
                  />
                ) : (
                  <span className="text-sm font-medium text-stone-800">{r.holderName ?? "No name"}</span>
                )}
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-6 text-center text-stone-500">Nothing matches.</li>}
          </ul>
          {shown.length > 300 && <p className="text-xs text-stone-500">Showing the first 300. Search to narrow down, or download the full list.</p>}
        </div>
      )}
    </Modal>
  )
}
