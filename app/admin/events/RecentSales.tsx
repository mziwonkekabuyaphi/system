"use client"

// app/admin/events/RecentSales.tsx
//
// Under the Box Office till: the latest sales for the selected event, with reprint
// and refund. The database decides what can be refunded (only unused tickets).

import { useCallback, useEffect, useRef, useState } from "react"
import { printEventTickets } from "@/lib/kiosk/printTicket"
import { cancelTicket, loadEventOrders, loadReprint } from "./actions"
import { formatEventDate, formatMoney } from "./format"
import { daysShort } from "@/lib/services/event-days"
import type { EventOrder, EventSummary, EventTicket } from "./types"
import { Icon } from "./ui"

const RING = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))]"
const BTN = `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${RING}`
const PAY: Record<string, string> = { cash: "Cash", card: "Card", eft: "EFT", wallet: "Passport", complimentary: "Complimentary", free: "Free" }

function ticketState(t: EventTicket): { label: string; tone: string } {
  if (t.status === "refunded") return { label: "Refunded", tone: "text-[#ff8f85]" }
  if (t.status === "cancelled") return { label: "Cancelled", tone: "text-[#ff8f85]" }
  if (t.status === "used") return { label: "Checked in", tone: "text-[#a3a9b6]" }
  if (t.entriesUsed > 0) return { label: `In ${t.entriesUsed}/${t.entriesAllowed}`, tone: "text-amber-400" }
  return { label: "Valid", tone: "text-[#7ee0a1]" }
}

export function RecentSales({
  event,
  timezone,
  currency,
  canPrint,
  canRefund,
  onChanged,
}: {
  event: EventSummary
  timezone: string
  currency: string
  canPrint: boolean
  canRefund: boolean
  onChanged: () => Promise<void>
}) {
  const [orders, setOrders] = useState<EventOrder[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [printing, setPrinting] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [pending, setPending] = useState<{ order: EventOrder; ticket: EventTicket } | null>(null)
  const [giveMoney, setGiveMoney] = useState(true)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  // A failed print keeps its id, so a slow first attempt can't come out twice.
  const jobIds = useRef(new Map<string, string>())

  const reload = useCallback(async () => {
    const res = await loadEventOrders(event.id)
    if (res.ok) {
      setOrders(res.data)
      setError(null)
    } else {
      setError(res.error)
    }
  }, [event.id])
  useEffect(() => { void reload() }, [reload])

  async function reprint(order: EventOrder) {
    setPrinting(order.id)
    setMessage(null)
    const res = await loadReprint(order.id)
    if (!res.ok) {
      setPrinting(null)
      return setMessage({ text: res.error, bad: true })
    }
    const jobId = jobIds.current.get(order.id) ?? crypto.randomUUID()
    jobIds.current.set(order.id, jobId)
    const d = res.data
    const ok = await printEventTickets({
      jobId,
      shopName: d.shopName,
      eventName: d.eventName,
      eventDate: d.days ? daysShort(d.days, timezone) : formatEventDate(d.startTime, timezone),
      location: d.location ?? "",
      tierName: d.tierName,
      priceLabel: d.unitPrice === 0 ? "No charge" : formatMoney(d.unitPrice, currency),
      paymentLabel: PAY[d.paymentMethod] ?? d.paymentMethod,
      soldAt: formatEventDate(d.soldAt, timezone),
      reprint: true,
      entriesAllowed: d.entriesAllowed,
      tickets: d.tickets,
    })
    if (ok) jobIds.current.delete(order.id)
    setPrinting(null)
    setMessage(ok ? { text: "Reprint sent to the printer.", bad: false } : { text: "Couldn't print. Check that the print agent is running on this PC.", bad: true })
  }

  function ask(order: EventOrder, ticket: EventTicket) {
    setPending({ order, ticket })
    setGiveMoney(ticket.pricePaid > 0)
    setReason("")
    setMessage(null)
  }

  async function confirm() {
    if (!pending) return
    setBusy(true)
    const refund = giveMoney && pending.ticket.pricePaid > 0
    const res = await cancelTicket(pending.ticket.id, refund, reason)
    setBusy(false)
    if (!res.ok) return setMessage({ text: res.error, bad: true })
    const amount = formatMoney(pending.ticket.pricePaid, currency)
    setMessage({
      bad: false,
      text: !refund
        ? `${pending.ticket.ticketNumber} cancelled.`
        : pending.order.paymentMethod === "wallet"
          ? `${amount} returned to the customer's Passport.`
          : `${pending.ticket.ticketNumber} refunded. Hand back ${amount}.`,
    })
    setPending(null)
    await Promise.all([reload(), onChanged()])
  }

  return (
    <section className="rounded-2xl bg-[#171a21] p-5" aria-labelledby="bo-recent">
      <div className="flex items-center justify-between gap-3">
        <h3 id="bo-recent" className="text-base font-bold">Recent sales</h3>
        <button type="button" className={`${BTN} border-[#4a5160]`} onClick={() => void reload()}>
          <Icon name="rotate" /> Refresh
        </button>
      </div>

      <p aria-live="polite" className={`mt-2 text-sm ${message?.bad ? "text-[#ff8f85]" : "text-[#7ee0a1]"}`}>{message?.text}</p>

      {error ? (
        <p role="alert" className="mt-2 text-sm text-[#ff8f85]">{error}</p>
      ) : orders === null ? (
        <div className="mt-2 h-16 animate-pulse rounded-xl bg-[#232834]" aria-busy="true" />
      ) : orders.length === 0 ? (
        <p className="mt-2 text-sm text-[#a3a9b6]">No sales for this event yet.</p>
      ) : (
        <ul className="mt-2 max-h-[32rem] divide-y divide-[#2b303b] overflow-y-auto">
          {orders.map((o) => {
            const expanded = open === o.id
            const printable = o.tickets.some((t) => t.status === "issued" || t.status === "used")
            return (
              <li key={o.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="truncate font-semibold">{o.quantity} × {o.ticketTypeName}</p>
                    <p className="truncate text-xs text-[#a3a9b6]">
                      {formatEventDate(o.createdAt, timezone)} · {o.customerName ?? o.customerPhone ?? "Walk-in"} · {PAY[o.paymentMethod] ?? o.paymentMethod} · {o.channel === "online" ? "Online" : "Box office"}{o.soldBy ? ` · ${o.soldBy}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-[color:var(--sb-accent,var(--color-admin-accent))]">{o.total === 0 ? "Free" : formatMoney(o.total, currency)}</p>
                    {o.refundedTotal > 0 && <p className="text-xs text-[#ff8f85]">Refunded {formatMoney(o.refundedTotal, currency)}</p>}
                  </div>
                  <div className="flex gap-2">
                    {canPrint && (
                      <button type="button" className={`${BTN} border-[#4a5160]`} disabled={!printable || printing !== null} onClick={() => void reprint(o)}>
                        <Icon name="print" /> {printing === o.id ? "Printing…" : "Reprint"}
                      </button>
                    )}
                    <button type="button" className={`${BTN} border-[#4a5160]`} aria-expanded={expanded} onClick={() => { setOpen(expanded ? null : o.id); setPending(null) }}>
                      {expanded ? "Hide" : canRefund ? "Refund" : "Tickets"}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <ul className="mt-3 space-y-2">
                    {o.tickets.map((t) => {
                      const state = ticketState(t)
                      const refundable = t.status === "issued" && t.entriesUsed === 0
                      return (
                        <li key={t.id} className="rounded-xl bg-[#0e1014] px-3.5 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-sm font-semibold">
                              {t.ticketNumber}
                              {(t.seatLabel || t.holderName) && <span className="ml-2 font-sans text-xs font-normal text-[#a3a9b6]">{[t.seatLabel, t.holderName].filter(Boolean).join(" · ")}</span>}
                            </span>
                            <span className="flex items-center gap-3">
                              <span className={`text-xs font-semibold ${state.tone}`}>{state.label}</span>
                              {canRefund && refundable && (
                                <button type="button" className={`${BTN} border-[#ff8f85] text-[#ff8f85]`} onClick={() => ask(o, t)}>
                                  {t.pricePaid > 0 ? "Refund" : "Cancel"}
                                </button>
                              )}
                            </span>
                          </div>
                          {pending?.ticket.id === t.id && (
                            <div className="mt-3 space-y-3 border-t border-[#2b303b] pt-3">
                              {t.pricePaid > 0 && (
                                <label className="flex items-start gap-3 text-sm">
                                  <input type="checkbox" className="mt-0.5 h-5 w-5" checked={giveMoney} onChange={(e) => setGiveMoney(e.target.checked)} />
                                  <span>
                                    Refund {formatMoney(t.pricePaid, currency)}
                                    <span className="block text-xs text-[#a3a9b6]">
                                      {o.paymentMethod === "wallet" ? "Goes back to the customer's Passport." : "Recorded as refunded. You hand the money back yourself."}
                                    </span>
                                  </span>
                                </label>
                              )}
                              <input aria-label="Reason" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} className={`h-11 w-full rounded-lg border border-[#4a5160] bg-[#171a21] px-3 text-sm ${RING}`} />
                              <div className="flex gap-2">
                                <button type="button" disabled={busy} className={`${BTN} border-transparent bg-[#b42318] text-white`} onClick={() => void confirm()}>
                                  {busy ? "Working…" : "Confirm. This can't be undone"}
                                </button>
                                <button type="button" disabled={busy} className={`${BTN} border-[#4a5160]`} onClick={() => setPending(null)}>Keep ticket</button>
                              </div>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
