// components/site/TicketCart.tsx
"use client"

// The ticket picker on an Events landing page. One per event. "Buy tickets" opens a small panel under the event card:
// a stepper per ticket type, a running total, and a WhatsApp button that sends the whole choice as one message
// (built by lib/site/ticket-cart.ts, which the WhatsApp bot reads back). Nothing is stored; the shop confirms and takes payment on WhatsApp.
// The send button is a plain https://wa.me link so the site's WhatsApp-tap counter sees it.

import { useId, useState } from "react"

import type { SiteTicketType } from "@/lib/site/load-site"
import { CART_MAX_TICKETS, buildTicketMessage } from "@/lib/site/ticket-cart"
import { WHATSAPP_GREEN, WHATSAPP_INK, money } from "./parts"

const waHref = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message.slice(0, 700))}`

export function TicketCart({ eventName, tickets, currency, waNumber, accent, on, openLabel, sendLabel, fallbackHref }: {
  eventName: string
  tickets: SiteTicketType[]
  currency: string
  waNumber: string
  accent: string
  on: string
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

  const stepBtn = "grid h-9 w-9 place-items-center rounded-full border border-white/20 text-lg font-bold leading-none disabled:opacity-30"

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-block rounded-xl px-5 py-3 text-sm font-bold"
        style={{ background: accent, color: on }}
      >
        {openLabel}<span className="sr-only"> for {eventName}</span>
      </button>
      {fallbackHref && (
        <noscript>
          <a href={fallbackHref} className="inline-block rounded-xl px-5 py-3 text-sm font-bold" style={{ background: accent, color: on }}>{openLabel}</a>
        </noscript>
      )}

      {open && (
        <div id={panelId} className="basis-full rounded-xl border border-white/10 bg-black/20 p-4" role="group" aria-label={`Choose tickets for ${eventName}`}>
          <ul className="divide-y divide-white/10">
            {onSale.map((t) => {
              const n = qty[t.id] ?? 0
              return (
                <li key={t.id} className="flex items-center justify-between gap-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-base font-semibold">{t.name}</span>
                    <span className="block text-sm text-[#C9C2E6]">{t.price > 0 ? fmt(t.price) : "Free"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <button type="button" className={stepBtn} onClick={() => change(t, -1)} disabled={n === 0} aria-label={`Remove one ${t.name}`}>−</button>
                    <span className="w-6 text-center text-base font-bold" aria-live="polite" aria-label={`${n} ${t.name}`}>{n}</span>
                    <button type="button" className={stepBtn} onClick={() => change(t, 1)} disabled={n >= cap(t) || count >= CART_MAX_TICKETS} aria-label={`Add one ${t.name}`}>+</button>
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#D6D0EE]" aria-live="polite">
              {count === 0 ? "Pick how many of each ticket you'd like." : <>{count} ticket{count === 1 ? "" : "s"}{total > 0 && <> · <b className="text-base text-[#F4F1FF]">{fmt(total)}</b></>}</>}
            </p>
            {count > 0 ? (
              <a href={waHref(waNumber, message)} className="rounded-xl px-5 py-3 text-center text-sm font-extrabold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                {sendLabel}
              </a>
            ) : (
              <button type="button" disabled className="rounded-xl px-5 py-3 text-sm font-extrabold opacity-50" style={{ background: accent, color: on }}>
                {sendLabel}
              </button>
            )}
          </div>
          {count >= CART_MAX_TICKETS && <p className="mt-2 text-xs text-[#A39CC4]">Up to {CART_MAX_TICKETS} tickets per order. Message us for bigger groups.</p>}
          <p className="mt-2 text-xs text-[#A39CC4]">This opens WhatsApp with your tickets filled in. Nothing is bought until you confirm and pay there.</p>
        </div>
      )}
    </>
  )
}
