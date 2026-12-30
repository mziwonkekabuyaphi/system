"use client"

// app/admin/events/SeatingEditor.tsx
// Lay out a reserved-seating event: each ticket tier is a section; set its rows and seats, then block any seat
// that can't be sold (restricted view, staff, broken). Sold seats show who holds them.

import { useCallback, useEffect, useState } from "react"
import { loadSeating, saveSeatLayout, saveSectionStyle, setSeatBlocked, type SeatSection, type SeatingData } from "./seating-actions"
import { curveDrop } from "@/lib/services/seat-style"
import type { EventSummary } from "./types"
import { ACCENT_BG, BTN_GHOST, BTN_PRIMARY, INPUT, LABEL, Modal, WELL } from "./ui"

interface Draft {
  rows: string
  seatsPerRow: string
  style: "letters" | "numbers"
  shape?: "rows" | "tables"
}

export function SeatingEditor({ event, canManage, onClose, onChanged }: { event: EventSummary; canManage: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const [data, setData] = useState<SeatingData | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const res = await loadSeating(event.id)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    setData(res.data)
    setDrafts((prev) => {
      const next = { ...prev }
      for (const s of res.data.sections) {
        if (!next[s.ticketTypeId]) next[s.ticketTypeId] = { rows: s.rows ? String(s.rows) : "", seatsPerRow: s.seatsPerRow ? String(s.seatsPerRow) : "", style: "letters" }
      }
      return next
    })
  }, [event.id])
  useEffect(() => { void load() }, [load])

  const [looks, setLooks] = useState<Record<string, { colour: string; aisles: string; curve: number }>>({})

  async function saveLook(section: SeatSection, colour: string, aisles: string, curve: number, shape = section.style.shape) {
    setBusy(section.ticketTypeId)
    const res = await saveSectionStyle(section.ticketTypeId, colour, aisles.split(/[ ,]+/).map(Number), curve, shape)
    setBusy(null)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    setMessage({ ok: true, text: `${section.name}: look saved.` })
    await load()
  }

  function patch(id: string, p: Partial<Draft>) {
    setDrafts((d) => ({ ...d, [id]: { ...d[id], ...p } }))
  }

  async function apply(section: SeatSection, remove = false) {
    const d = drafts[section.ticketTypeId]
    const shape = d?.shape ?? section.style.shape
    if (!remove && shape === "tables" && Number(d?.seatsPerRow) > 12) return setMessage({ ok: false, text: "A table can have up to 12 chairs." })
    setBusy(section.ticketTypeId)
    setMessage(null)
    if (!remove) {
      const st = await saveSectionStyle(section.ticketTypeId, section.style.colour, section.style.aisles, section.style.curve, shape)
      if (!st.ok) { setBusy(null); return setMessage({ ok: false, text: st.error }) }
    }
    const res = await saveSeatLayout(event.id, [
      { ticketTypeId: section.ticketTypeId, rows: remove ? 0 : Number(d?.rows) || 0, seatsPerRow: remove ? 0 : Number(d?.seatsPerRow) || 0, rowStyle: shape === "tables" ? "numbers" : d?.style ?? "letters" },
    ])
    setBusy(null)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    setMessage({ ok: true, text: remove ? `Seating removed from ${section.name}.` : `${section.name}: ${res.data.seats} seats created.` })
    await load()
    await onChanged()
  }

  async function toggle(section: SeatSection, seatId: string, blocked: boolean) {
    if (!canManage) return
    setBusy(seatId)
    setMessage(null)
    const res = await setSeatBlocked(seatId, !blocked)
    setBusy(null)
    if (!res.ok) return setMessage({ ok: false, text: res.error })
    await load()
    await onChanged()
  }

  return (
    <Modal title={`Seating · ${event.name}`} size="lg" onClose={onClose} footer={<button type="button" className={BTN_GHOST} onClick={onClose}>Close</button>}>
      {!data ? (
        <p className="text-sm text-stone-500">{message?.text ?? "Loading seats…"}</p>
      ) : (
        <div className="space-y-5 text-sm text-stone-700">
          {!data.reserved && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-amber-700">Reserved seating is switched off for this event. Edit the event and switch it on first.</p>}
          <p className="text-xs text-stone-500">
            Each ticket tier is a section. Set its rows and seats per row, then tap a seat to block it (unsellable) or free it again. Capacity follows the number of seats.
            Seating can't be changed for a section once it has sold tickets.
          </p>
          {message && <p role="status" className={`rounded-xl px-3 py-2 ${message.ok ? "bg-emerald-500/10 text-emerald-700" : "bg-red-500/10 text-red-600"}`}>{message.text}</p>}

          {data.sections.map((s) => {
            const d = drafts[s.ticketTypeId] ?? { rows: "", seatsPerRow: "", style: "letters" as const }
            const rowNos = [...new Set(s.seats.map((x) => x.rowNo))]
            const locked = s.sold > 0
            const look = looks[s.ticketTypeId] ?? { colour: s.style.colour, aisles: s.style.aisles.join(", "), curve: s.style.curve }
            const setLook = (p: Partial<typeof look>) => setLooks((l) => ({ ...l, [s.ticketTypeId]: { ...look, ...p } }))
            return (
              <section key={s.ticketTypeId} className={`${WELL} space-y-3 p-4`} aria-label={s.name}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-bold text-stone-900">{s.name}</h3>
                  <span className="text-xs text-stone-500">{s.seated ? `${s.seats.filter((x) => !x.blocked).length} seats on sale · ${s.sold} sold` : `No seat map · ${s.sold} sold`}</span>
                </div>

                {canManage && data.reserved && (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-32">
                      <label className={LABEL} htmlFor={`shape-${s.ticketTypeId}`}>Layout</label>
                      <select id={`shape-${s.ticketTypeId}`} className={INPUT} value={d.shape ?? s.style.shape} disabled={locked} onChange={(e) => patch(s.ticketTypeId, { shape: e.target.value as "rows" | "tables" })}>
                        <option value="rows">Rows</option>
                        <option value="tables">Tables</option>
                      </select>
                    </div>
                    <div className="w-24">
                      <label className={LABEL} htmlFor={`rows-${s.ticketTypeId}`}>{(d.shape ?? s.style.shape) === "tables" ? "Tables" : "Rows"}</label>
                      <input id={`rows-${s.ticketTypeId}`} type="number" min={1} max={52} className={INPUT} value={d.rows} disabled={locked} onChange={(e) => patch(s.ticketTypeId, { rows: e.target.value })} />
                    </div>
                    <div className="w-32">
                      <label className={LABEL} htmlFor={`per-${s.ticketTypeId}`}>{(d.shape ?? s.style.shape) === "tables" ? "Chairs per table" : "Seats per row"}</label>
                      <input id={`per-${s.ticketTypeId}`} type="number" min={1} max={100} className={INPUT} value={d.seatsPerRow} disabled={locked} onChange={(e) => patch(s.ticketTypeId, { seatsPerRow: e.target.value })} />
                    </div>
                    <div className="w-32">
                      <label className={LABEL} htmlFor={`style-${s.ticketTypeId}`}>Row names</label>
                      <select id={`style-${s.ticketTypeId}`} className={INPUT} value={d.style} disabled={locked} onChange={(e) => patch(s.ticketTypeId, { style: e.target.value as Draft["style"] })}>
                        <option value="letters">A, B, C…</option>
                        <option value="numbers">1, 2, 3…</option>
                      </select>
                    </div>
                    <button type="button" className={BTN_PRIMARY} disabled={locked || busy !== null || !d.rows || !d.seatsPerRow} onClick={() => void apply(s)}>
                      {busy === s.ticketTypeId ? "Working…" : s.seated ? "Rebuild seats" : "Create seats"}
                    </button>
                    {s.seated && (
                      <button type="button" className={BTN_GHOST} disabled={locked || busy !== null} onClick={() => void apply(s, true)}>Remove seating</button>
                    )}
                  </div>
                )}
                {locked && <p className="text-xs text-amber-700">Tickets are sold in this section, so its layout is locked. You can still block free seats.</p>}

                {s.seated && canManage && (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-20">
                      <label className={LABEL} htmlFor={`colour-${s.ticketTypeId}`}>Colour</label>
                      <input id={`colour-${s.ticketTypeId}`} type="color" className="h-10 w-full" value={look.colour} onChange={(e) => setLook({ colour: e.target.value })} />
                    </div>
                    <div className="w-56">
                      <label className={LABEL} htmlFor={`aisles-${s.ticketTypeId}`}>Aisle after seat no.</label>
                      <input id={`aisles-${s.ticketTypeId}`} className={INPUT} placeholder="e.g. 4, 8" value={look.aisles} onChange={(e) => setLook({ aisles: e.target.value })} />
                    </div>
                    <div className="w-32">
                      <label className={LABEL} htmlFor={`curve-${s.ticketTypeId}`}>Curve</label>
                      <select id={`curve-${s.ticketTypeId}`} className={INPUT} value={look.curve} onChange={(e) => setLook({ curve: Number(e.target.value) })}>
                        <option value={0}>Straight</option>
                        <option value={1}>Gentle</option>
                        <option value={2}>Medium</option>
                        <option value={3}>Deep</option>
                      </select>
                    </div>
                    <button type="button" className={BTN_GHOST} disabled={busy !== null} onClick={() => void saveLook(s, look.colour, look.aisles, look.curve)}>Save look</button>
                  </div>
                )}

                {s.seated && (
                  <div className="overflow-x-auto pb-1" tabIndex={0} aria-label={`${s.name} seat map`}>
                    <p className="mb-2 text-center text-[0.68rem] font-medium uppercase tracking-wide text-stone-400">Stage / front</p>
                    <div className="mx-auto w-max space-y-1">
                      {rowNos.map((rowNo) => {
                        const row = s.seats.filter((x) => x.rowNo === rowNo)
                        return (
                          <div key={rowNo} className="flex items-start gap-1" style={{ paddingBottom: s.style.curve * 10 }}>
                            <span className="w-6 shrink-0 text-right text-xs font-semibold text-stone-500">{row[0].rowLabel}</span>
                            {row.map((seat, i) => {
                              const title = seat.taken
                                ? `Row ${seat.rowLabel} · Seat ${seat.seatLabel}: ${seat.taken.holder ?? "sold"} (${seat.taken.ticketNumber})${seat.taken.used ? ", checked in" : ""}`
                                : `Row ${seat.rowLabel} · Seat ${seat.seatLabel}${seat.blocked ? " (blocked)" : ""}`
                              const base = "h-6 w-6 shrink-0 rounded-md border text-[0.6rem] font-medium"
                              const tone = seat.taken ? `${ACCENT_BG} border-transparent` : seat.blocked ? "border-stone-300 bg-stone-300/60 text-stone-500 line-through" : "border-stone-300 bg-transparent text-stone-600 hover:bg-stone-500/10"
                              return (
                                <button
                                  key={seat.id}
                                  type="button"
                                  title={title}
                                  aria-label={title}
                                  className={`${base} ${tone}`}
                                  style={{ transform: `translateY(${curveDrop(i, row.length, s.style.curve, 10)}px)`, marginRight: s.style.aisles.includes(seat.seatNo) ? 20 : undefined, borderColor: seat.taken || seat.blocked ? undefined : s.style.colour }}
                                  disabled={Boolean(seat.taken) || !canManage || busy === seat.id}
                                  onClick={() => void toggle(s, seat.id, seat.blocked)}
                                >
                                  {seat.seatLabel}
                                </button>
                              )
                            })}
                          </div>
                        )
                      })}
                    </div>
                    <p className="mt-3 text-center text-xs text-stone-500">Filled = sold · Struck through = blocked · Outlined = free</p>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
