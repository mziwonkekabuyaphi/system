// components/site/TicketCart.tsx
"use client"

// The ticket picker on an Events landing page. One per event. "Buy tickets" opens a small panel under the event card:
// a stepper per ticket type, a running total, and a WhatsApp button that sends the whole choice as one message
// (built by lib/site/ticket-cart.ts, which the WhatsApp bot reads back). Nothing is stored; the shop confirms and takes payment on WhatsApp.
// The send button is a plain https://wa.me link so the site's WhatsApp-tap counter sees it.

import { useCallback, useId, useState, type CSSProperties } from "react"

import type { SiteTicketType } from "@/lib/site/load-site"
import { CART_MAX_TICKETS, buildTicketMessage, type CartSeat } from "@/lib/site/ticket-cart"
import { money } from "./parts"
import type { Palette } from "./shared-sections"
import { SeatPicker } from "./SeatPicker"

const waHref = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message.slice(0, 700))}`

/** How the picker is drawn in the page's look (see events-looks.ts). Plain data, so a server component can hand it over. */
export interface TicketCartSkin {
  p: Palette
  btnClass: string
  /** The "Buy tickets" button. */
  btnStyle: CSSProperties
  /** The green send button. */
  sendStyle: CSSProperties
  panelClass: string
  panelBg: string
  panelBorder: string
  stepClass: string
  stepBorder: string
}

export function TicketCart({ slug, eventName, tickets, currency, waNumber, skin, openLabel, sendLabel, fallbackHref }: {
  /** The shop's site slug, for loading seat maps. */
  slug: string
  eventName: string
  tickets: SiteTicketType[]
  currency: string
  waNumber: string
  skin: TicketCartSkin
  /** Wording of the button that opens the picker ("Buy tickets"). */
  openLabel: string
  /** Wording of the send button (owner can change it in Button wording). */
  sendLabel: string
  /** Plain WhatsApp link for visitors whose browser isn't running scripts. */
  fallbackHref: string | null
}) {
  const [open, setOpen] = useState(false)
  const [qty, setQty] = useState<Record<string, number>>({})
  // Sections with a seat map: the seats picked, and which sections are showing their map. A section whose map can't load
  // falls back to a plain quantity (the bot then seats the visitor).
  const [seats, setSeats] = useState<Record<string, CartSeat[]>>({})
  const [mapOpen, setMapOpen] = useState<Record<string, boolean>>({})
  const [mapBroken, setMapBroken] = useState<Record<string, boolean>>({})
  const panelId = useId()

  const onSale = tickets.filter((t) => !t.soldOut)
  const mapped = (t: SiteTicketType) => t.seated && !mapBroken[t.id]
  const qtyOf = (t: SiteTicketType) => (mapped(t) ? (seats[t.id] ?? []).length : qty[t.id] ?? 0)
  const count = onSale.reduce((n, t) => n + qtyOf(t), 0)
  const lines = onSale.map((t) => ({ name: t.name, qty: qtyOf(t), price: t.price, seats: mapped(t) ? seats[t.id] : undefined }))
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0)
  const fmt = (n: number) => money(n, currency)
  const message = buildTicketMessage(eventName, lines, fmt)

  const cap = (t: SiteTicketType) => Math.min(t.left ?? CART_MAX_TICKETS, CART_MAX_TICKETS)
  const change = (t: SiteTicketType, delta: number) =>
    setQty((cur) => {
      const now = cur[t.id] ?? 0
      const next = Math.max(0, Math.min(cap(t), now + delta))
      // One cart holds at most CART_MAX_TICKETS in total.
      const others = onSale.reduce((n, x) => n + (x.id === t.id ? 0 : qtyOf(x)), 0)
      return { ...cur, [t.id]: Math.min(next, CART_MAX_TICKETS - others) }
    })
  const toggleSeat = (t: SiteTicketType, seat: CartSeat) =>
    setSeats((cur) => {
      const now = cur[t.id] ?? []
      const has = now.some((s) => s.row === seat.row && s.seat === seat.seat)
      if (has) return { ...cur, [t.id]: now.filter((s) => !(s.row === seat.row && s.seat === seat.seat)) }
      const others = onSale.reduce((n, x) => n + (x.id === t.id ? 0 : qtyOf(x)), 0)
      if (now.length + others >= CART_MAX_TICKETS) return cur
      // Seats are listed in the order they were tapped.
      return { ...cur, [t.id]: [...now, seat] }
    })
  const markBroken = useCallback((id: string) => setMapBroken((m) => (m[id] ? m : { ...m, [id]: true })), [])

  const { p } = skin
  const stepBtn = `grid h-9 w-9 place-items-center border text-lg font-bold leading-none disabled:opacity-30 ${skin.stepClass}`
  const stepStyle = { borderColor: skin.stepBorder, color: p.ink }

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={skin.btnClass}
        style={skin.btnStyle}
      >
        {openLabel}<span className="sr-only"> for {eventName}</span>
      </button>
      {fallbackHref && (
        <noscript>
          <a href={fallbackHref} className={skin.btnClass} style={skin.btnStyle}>{openLabel}</a>
        </noscript>
      )}

      {open && (
        <div id={panelId} className={`basis-full border p-4 ${skin.panelClass}`} style={{ background: skin.panelBg, borderColor: skin.panelBorder }} role="group" aria-label={`Choose tickets for ${eventName}`}>
          <ul>
            {onSale.map((t) => {
              const n = qtyOf(t)
              if (mapped(t)) {
                const picked = seats[t.id] ?? []
                const openMap = mapOpen[t.id] ?? false
                return (
                  <li key={t.id} className="border-t py-3 first:border-0" style={{ borderColor: skin.panelBorder }}>
                    <div className="flex items-center justify-between gap-4">
                      <span className="min-w-0">
                        <span className="block text-base font-semibold">{t.name}</span>
                        <span className="block text-sm" style={{ color: p.muted }}>
                          {t.price > 0 ? fmt(t.price) : "Free"}
                          {picked.length > 0 && <> · {picked.length} seat{picked.length === 1 ? "" : "s"} chosen</>}
                        </span>
                      </span>
                      <button type="button" className={`${stepBtn} !w-auto px-3 text-sm font-semibold`} style={stepStyle} aria-expanded={openMap} onClick={() => setMapOpen((m) => ({ ...m, [t.id]: !openMap }))}>
                        {openMap ? "Hide seats" : picked.length > 0 ? "Change seats" : "Choose seats"}
                      </button>
                    </div>
                    {picked.length > 0 && (
                      <p className="mt-1 text-sm" style={{ color: p.muted }}>{buildSeatSummary(picked)}</p>
                    )}
                    {openMap && (
                      <SeatPicker
                        slug={slug}
                        tierId={t.id}
                        tierName={t.name}
                        selected={picked}
                        canAddMore={count < CART_MAX_TICKETS}
                        onToggle={(s) => toggleSeat(t, s)}
                        onUnavailable={() => markBroken(t.id)}
                        skin={skin}
                      />
                    )}
                  </li>
                )
              }
              return (
                <li key={t.id} className="flex items-center justify-between gap-4 border-t py-3 first:border-0" style={{ borderColor: skin.panelBorder }}>
                  <span className="min-w-0">
                    <span className="block text-base font-semibold">{t.name}</span>
                    <span className="block text-sm" style={{ color: p.muted }}>{t.price > 0 ? fmt(t.price) : "Free"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <button type="button" className={stepBtn} style={stepStyle} onClick={() => change(t, -1)} disabled={n === 0} aria-label={`Remove one ${t.name}`}>−</button>
                    <span className="w-6 text-center text-base font-bold" aria-live="polite" aria-label={`${n} ${t.name}`}>{n}</span>
                    <button type="button" className={stepBtn} style={stepStyle} onClick={() => change(t, 1)} disabled={n >= cap(t) || count >= CART_MAX_TICKETS} aria-label={`Add one ${t.name}`}>+</button>
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm" style={{ color: p.muted }} aria-live="polite">
              {count === 0 ? (onSale.some(mapped) ? "Pick how many tickets you'd like, or choose your seats." : "Pick how many of each ticket you'd like.") : <>{count} ticket{count === 1 ? "" : "s"}{total > 0 && <> · <b className="text-base" style={{ color: p.ink }}>{fmt(total)}</b></>}</>}
            </p>
            {count > 0 ? (
              <a href={waHref(waNumber, message)} className={`${skin.btnClass} text-center`} style={skin.sendStyle}>
                {sendLabel}
              </a>
            ) : (
              <button type="button" disabled className={`${skin.btnClass} opacity-50`} style={skin.btnStyle}>
                {sendLabel}
              </button>
            )}
          </div>
          {count >= CART_MAX_TICKETS && <p className="mt-2 text-xs" style={{ color: p.kicker }}>Up to {CART_MAX_TICKETS} tickets per order. Message us for bigger groups.</p>}
          <p className="mt-2 text-xs" style={{ color: p.kicker }}>This opens WhatsApp with your tickets filled in. Nothing is bought until you confirm and pay there.</p>
        </div>
      )}
    </>
  )
}

/** "Row B: 5, 6; Row C: 2" for the line under a section's name. */
function buildSeatSummary(picked: readonly CartSeat[]): string {
  const byRow = new Map<string, string[]>()
  for (const s of picked) byRow.set(s.row, [...(byRow.get(s.row) ?? []), s.seat])
  return [...byRow.entries()].map(([row, list]) => `Row ${row}: ${list.join(", ")}`).join(" · ")
}
