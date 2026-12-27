// components/site/SeatPicker.tsx
"use client"

// The seat map inside a ticket cart (Events landing page), for sections with reserved seating. It reads which seats are free
// right now from /api/site/seats and lets the visitor tap seats. Nothing is held or bought here: the chosen seats go into the
// WhatsApp message, and the bot re-checks them and holds them when payment starts.

import { useCallback, useEffect, useState, type CSSProperties } from "react"

import type { CartSeat } from "@/lib/site/ticket-cart"
import type { TicketCartSkin } from "./TicketCart"

interface MapRow {
  label: string
  seats: Array<{ n: string; free: boolean }>
}

export function SeatPicker({ slug, tierId, tierName, selected, canAddMore, onToggle, onUnavailable, skin }: {
  slug: string
  tierId: string
  tierName: string
  selected: readonly CartSeat[]
  /** False once the cart is full: free seats can't be added, only removed. */
  canAddMore: boolean
  onToggle: (seat: CartSeat) => void
  /** The map couldn't be loaded: the cart falls back to a plain quantity. */
  onUnavailable: () => void
  skin: TicketCartSkin
}) {
  const [rows, setRows] = useState<MapRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const { p } = skin

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/site/seats?slug=${encodeURIComponent(slug)}&tier=${encodeURIComponent(tierId)}`, { cache: "no-store" })
      if (!res.ok) throw new Error(String(res.status))
      const body = (await res.json()) as { rows?: MapRow[] }
      setRows(Array.isArray(body.rows) ? body.rows : [])
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [slug, tierId])

  useEffect(() => { void load() }, [load])
  useEffect(() => { if (failed && !rows) onUnavailable() }, [failed, rows, onUnavailable])

  const isPicked = (row: string, seat: string) => selected.some((s) => s.row === row && s.seat === seat)

  if (failed && !rows) return <p className="py-2 text-sm" style={{ color: p.muted }}>The seat map isn&apos;t available right now. Pick how many tickets you want and we&apos;ll seat you on WhatsApp.</p>
  if (!rows) return <p className="py-2 text-sm" style={{ color: p.muted }} aria-live="polite">Loading seats…</p>
  if (rows.length === 0) return <p className="py-2 text-sm" style={{ color: p.muted }}>No seats are on sale in this section.</p>

  const seatBase = "grid h-8 w-8 shrink-0 place-items-center rounded-md border text-xs font-semibold"
  const picked: CSSProperties = skin.btnStyle
  const freeStyle: CSSProperties = { borderColor: skin.stepBorder, color: p.ink, background: "transparent" }
  const takenStyle: CSSProperties = { borderColor: skin.panelBorder, color: p.muted, opacity: 0.35, textDecoration: "line-through" }

  return (
    <div className="py-2">
      <p className="mb-2 text-center text-[0.7rem] font-semibold uppercase tracking-widest" style={{ color: p.kicker }}>Stage / front</p>
      <div className="overflow-x-auto pb-2" tabIndex={0} aria-label={`${tierName} seat map`}>
        <div className="mx-auto w-max space-y-1.5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center gap-1.5">
              <span className="w-6 shrink-0 text-right text-xs font-bold" style={{ color: p.muted }} aria-hidden="true">{r.label}</span>
              {r.seats.map((s) => {
                const on = isPicked(r.label, s.n)
                const disabled = !s.free || (!on && !canAddMore)
                return (
                  <button
                    key={s.n}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Row ${r.label} seat ${s.n}${s.free ? "" : ", taken"}`}
                    disabled={disabled}
                    className={`${seatBase} ${disabled && !on ? "cursor-not-allowed" : ""}`}
                    style={on ? picked : s.free ? freeStyle : takenStyle}
                    onClick={() => onToggle({ row: r.label, seat: s.n })}
                  >
                    {s.n}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-1 text-center text-xs" style={{ color: p.muted }}>Filled = yours · Struck through = taken</p>
    </div>
  )
}
