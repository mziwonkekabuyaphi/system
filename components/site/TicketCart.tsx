// components/site/TicketCart.tsx
"use client"

// The ticket picker on an Events landing page. One per event. "Buy tickets" opens a small panel under the event card:
// a stepper per ticket type, a running total, and a WhatsApp button that sends the whole choice as one message
// (built by lib/site/ticket-cart.ts, which the WhatsApp bot reads back). Nothing is stored; the shop confirms and takes payment on WhatsApp.
// The send button is a plain https://wa.me link so the site's WhatsApp-tap counter sees it.

import { useId, useState, type CSSProperties } from "react"

import type { SiteTicketType } from "@/lib/site/load-site"
import { CART_MAX_TICKETS, buildTicketMessage } from "@/lib/site/ticket-cart"
import { money } from "./parts"
import type { Palette } from "./shared-sections"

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

export function TicketCart({ eventName, tickets, currency, waNumber, skin, openLabel, sendLabel, fallbackHref }: {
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
  const panelId = useId()

  const onSale = tickets.filter((t) => !t.soldOut)
  const count = onSale.reduce((n, t) => n + (qty[t.id] ?? 0), 0)
  const lines = onSale.map((t) => ({ name: t.name, qty: qty[t.id] ?? 0, price: t.price }))
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0)
  const fmt = (n: number) => money(n, currency)
  const message = buildTicketMessage(eventName, lines, fmt)

  const cap = (t: SiteTicketType) => Math.min(t.left ?? CART_MAX_TICKETS, CART_MAX_TICKETS)
  const change = (t: SiteTicketType, delta: number) =>
    setQty((cur) => {
      const now = cur[t.id] ?? 0
      const next = Math.max(0, Math.min(cap(t), now + delta))
      // One cart holds at most CART_MAX_TICKETS in total.
      const others = onSale.reduce((n, x) => n + (x.id === t.id ? 0 : cur[x.id] ?? 0), 0)
      return { ...cur, [t.id]: Math.min(next, CART_MAX_TICKETS - others) }
    })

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
              const n = qty[t.id] ?? 0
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
              {count === 0 ? "Pick how many of each ticket you'd like." : <>{count} ticket{count === 1 ? "" : "s"}{total > 0 && <> · <b className="text-base" style={{ color: p.ink }}>{fmt(total)}</b></>}</>}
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
