"use client"

// app/admin/events/BoxOffice.tsx
//
// Counter sales: pick a tier and quantity, choose how the customer pays, and
// sell. Cash, card and EFT are recorded; a Passport sale is charged to the
// customer's Passport (wallet) in the same step; complimentary tickets are for event
// managers only. Whether the tickets are marked as already inside ("admit at the door") and whether
// they print automatically, on request or not at all are the business's choice, set in
// Settings > Event settings > Box Office and passed in as `settings`.

import { DayList } from "./DayList"
import { coveredDays, daysShort, passesLeft, passOpen } from "@/lib/services/event-days"
import { isOnSaleNow } from "@/lib/services/event-windows"
import { useEffect, useMemo, useRef, useState } from "react"
import { printEventTickets, printEventWristbands, type EventPrintJob } from "@/lib/kiosk/printTicket"
import { DEFAULT_BOX_OFFICE_SETTINGS, type BoxOfficeSettings } from "@/lib/services/event-settings"
import { loadPassportBalance, searchCustomers, sellTickets } from "./actions"
import { formatEventDate, formatMoney } from "./format"
import { RecentSales } from "./RecentSales"
import type { CustomerHit, EventSummary, PassportBalance, PaymentMethod, SaleReceipt } from "./types"
import { BTN_GHOST, EmptyState, Icon } from "./ui"

const METHOD_LABEL: Record<PaymentMethod, { label: string; icon: string }> = {
  cash: { label: "Cash", icon: "money-bill-wave" },
  card: { label: "Card", icon: "credit-card" },
  eft: { label: "EFT", icon: "building-columns" },
  wallet: { label: "Passport", icon: "wallet" },
  complimentary: { label: "Complimentary", icon: "gift" },
}

// Box office look: dark till on the left, light "receipt" checkout on the right.
// Colours are set here so the screen looks the same in light and dark mode.
const RING = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1014]"
const CARD = "rounded-2xl bg-[#171a21] p-5"
const FIELD = `h-12 w-full rounded-lg border border-[#4a5160] bg-[#0e1014] px-3.5 text-sm text-[#f2f3f5] placeholder:text-[#8d94a3] ${RING}`
const SHELL = "rounded-3xl bg-[#0e1014] p-4 text-[#f2f3f5] sm:p-6"

export function BoxOffice({
  events,
  loadError,
  selectedId,
  onSelect,
  canComplimentary,
  canChargePassport,
  canViewSales,
  canRefund,
  timezone,
  currency,
  settings = DEFAULT_BOX_OFFICE_SETTINGS,
  onSold,
  onGoToEvents,
}: {
  events: EventSummary[] | null
  loadError: string | null
  selectedId: string | null
  onSelect: (id: string) => void
  canComplimentary: boolean
  canChargePassport: boolean
  /** tickets.view: shows Recent sales. */
  canViewSales: boolean
  /** tickets.manage: allows refunds. */
  canRefund: boolean
  timezone: string
  currency: string
  /** Settings > Event settings > Box Office. */
  settings?: BoxOfficeSettings
  onSold: () => Promise<void>
  onGoToEvents: () => void
}) {
  const onSale = useMemo(() => (events ?? []).filter((e) => e.status === "active"), [events])
  const event = onSale.find((e) => e.id === selectedId) ?? onSale[0] ?? null

  const [tierId, setTierId] = useState<string | null>(null)
  const [qty, setQty] = useState(1)
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [customer, setCustomer] = useState<CustomerHit | null>(null)
  const [phone, setPhone] = useState("")
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<CustomerHit[]>([])
  const [passport, setPassport] = useState<PassportBalance | null>(null)
  const [passportError, setPassportError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null)
  // Cash handed over. null means the exact amount. Only used to work out change.
  const [cashIn, setCashIn] = useState<number | null>(null)
  // Sales made on this screen since it was opened (not a till cash-up).
  const [session, setSession] = useState({ tickets: 0, total: 0, cash: 0 })
  const [change, setChange] = useState(0)
  const [printJob, setPrintJob] = useState<EventPrintJob | null>(null)
  const [printState, setPrintState] = useState<"idle" | "printing" | "sent" | "failed">("idle")
  // One key per attempt: a retry after a dropped connection can't sell twice.
  const keyRef = useRef<string>(crypto.randomUUID())

  const tiers = useMemo(
    () =>
      (event?.ticketTypes ?? []).filter(
        // Closed early-bird tiers are hidden, except when giving complimentary tickets.
        (t) => t.isActive && (method === "complimentary" || isOnSaleNow({ sales_starts_at: t.salesStartsAt, sales_ends_at: t.salesEndsAt })),
      ).flatMap((t) => {
        if (!event?.days.length) return [t]
        // Capacity is shown so that capacity - sold is what can really be sold today.
        return passOpen(event.days, t, false, 0) ? [{ ...t, capacity: t.sold + passesLeft(event.days, t, t.capacity - t.sold) }] : []
      }),
    [event, method],
  )
  const tier = tiers.find((t) => t.id === tierId) ?? null
  const left = tier ? Math.max(tier.capacity - tier.sold, 0) : 0

  // Pick the first tier that still has places whenever the event changes.
  useEffect(() => {
    const first = tiers.find((t) => t.capacity - t.sold > 0) ?? null
    setTierId(first?.id ?? null)
    setQty(1)
  }, [event?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // A different cart is a different sale: new key.
  useEffect(() => {
    keyRef.current = crypto.randomUUID()
  }, [event?.id, tierId, qty, method, customer?.id])

  useEffect(() => {
    setCashIn(null)
  }, [event?.id, tierId, qty, method])

  useEffect(() => {
    if (customer || query.trim().length < 2) {
      setHits([])
      return
    }
    const handle = setTimeout(async () => {
      const res = await searchCustomers(query)
      setHits(res.ok ? res.data : [])
    }, 250)
    return () => clearTimeout(handle)
  }, [query, customer])

  const unit = method === "complimentary" ? 0 : tier?.price ?? 0
  const total = unit * qty

  // Paying by Passport: look up the customer's balance so the shortfall shows before the sale.
  useEffect(() => {
    setPassport(null)
    setPassportError(null)
    if (method !== "wallet" || !customer) return
    let cancelled = false
    void loadPassportBalance(customer.id).then((res) => {
      if (cancelled) return
      if (res.ok) setPassport(res.data)
      else setPassportError(res.error)
    })
    return () => { cancelled = true }
  }, [method, customer])

  const short = method === "wallet" && passport !== null && passport.balance < total
  const blockedPassport = method === "wallet" && passport !== null && (passport.status === "blocked" || passport.status === "closed")
  const methods = (Object.keys(METHOD_LABEL) as PaymentMethod[]).filter(
    (m) => (m !== "wallet" || canChargePassport) && (m !== "complimentary" || canComplimentary),
  )

  const received = cashIn ?? total
  const cashShort = method === "cash" && received < total
  const quickCash = [50, 100, 200, 500, 1000, 2000, 5000].filter((n) => n > total).slice(0, 3)
  const capacity = tiers.reduce((sum, t) => sum + t.capacity, 0)
  const sold = tiers.reduce((sum, t) => sum + t.sold, 0)

  function addOne(id: string, remaining: number) {
    if (id !== tierId) {
      setTierId(id)
      setQty(1)
      return
    }
    setQty((q) => Math.min(q + 1, remaining, 50))
  }

  async function sell() {
    if (!event || !tier || cashShort) return
    if (method === "wallet" && !customer) return setError("Choose the customer whose Passport pays for this.")
    setError(null)
    setBusy(true)
    const res = await sellTickets({
      eventId: event.id,
      ticketTypeId: tier.id,
      quantity: qty,
      paymentMethod: method,
      customerId: customer?.id ?? null,
      phone: customer ? null : phone,
      admit: settings.admitAtDoor,
      gate: "box_office",
      idempotencyKey: keyRef.current,
    })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    const paidCash = res.data.paymentMethod === "cash"
    setChange(paidCash ? Math.max(received - res.data.total, 0) : 0)
    setSession((s) => ({
      tickets: s.tickets + res.data.tickets.length,
      total: s.total + res.data.total,
      cash: s.cash + (paidCash ? res.data.total : 0),
    }))
    setPrintState("idle")
    const job: EventPrintJob = {
      jobId: crypto.randomUUID(),
      shopName: res.data.shopName,
      location: event.location ?? "",
      paymentLabel: METHOD_LABEL[res.data.paymentMethod as PaymentMethod]?.label ?? "Free",
      soldAt: formatEventDate(new Date().toISOString(), timezone),
      reprint: false,
      eventName: event.name,
      eventDate: event.days.length && tier ? daysShort(coveredDays(event.days, tier), timezone) : formatEventDate(event.startTime, timezone),
      tierName: tier.name,
      priceLabel: res.data.total === 0 ? "No charge" : formatMoney(res.data.total / res.data.tickets.length, currency),
      entriesAllowed: tier.entriesAllowed,
      tickets: res.data.tickets.map((t) => ({ ticketNumber: t.ticketNumber, qrToken: t.qrToken, admitted: t.status === "used" })),
    }
    setPrintJob(job)
    setReceipt(res.data)
    keyRef.current = crypto.randomUUID()
    // "Print automatically": the slips go out as soon as the sale is through. The receipt shows how it went.
    if (settings.printMode === "auto") void print(job)
    await onSold()
  }

  // Wristbands replace tickets (never both) and only apply while "Admit at the door now" is on.
  const wristbands = settings.output === "wristbands" && settings.admitAtDoor

  async function print(jobToPrint: EventPrintJob | null = printJob) {
    if (!jobToPrint) return
    setPrintState("printing")
    const ok = wristbands ? await printEventWristbands(jobToPrint) : await printEventTickets(jobToPrint)
    // After a successful print, "Print again" is a new job. After a failure the id is kept,
    // so a slow first attempt can't come out twice.
    if (ok) setPrintJob((job) => (job?.jobId === jobToPrint.jobId ? { ...job, jobId: crypto.randomUUID() } : job))
    setPrintState(ok ? "sent" : "failed")
  }

  function another() {
    setReceipt(null)
    setQty(1)
    setCustomer(null)
    setPhone("")
    setQuery("")
    setError(null)
    setCashIn(null)
  }

  if (loadError) return <EmptyState icon="triangle-exclamation" title="Couldn't load events">{loadError}</EmptyState>
  if (events === null) return <div className="h-64 animate-pulse rounded-3xl bg-stone-500/10" aria-busy="true" />
  if (!event) {
    return (
      <EmptyState
        icon="ticket"
        title="No events are on sale"
        action={<button type="button" className={BTN_GHOST} onClick={onGoToEvents}>Go to Events</button>}
      >
        Put an event on sale and it will appear here for counter sales.
      </EmptyState>
    )
  }

  if (receipt) {
    return (
      <div className={SHELL}>
        <div className="mx-auto max-w-xl rounded-2xl bg-[#f6f4ef] p-6 text-[#16181d]">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#146c43] text-white"><Icon name="check" /></span>
            <div>
              <h2 className="text-xl font-bold">
                {receipt.tickets.length} {receipt.tickets.length === 1 ? "ticket" : "tickets"} sold
              </h2>
              <p className="text-sm text-[#4a4f59]">
                {receipt.total === 0 ? "No charge" : formatMoney(receipt.total, currency)} · {METHOD_LABEL[receipt.paymentMethod as PaymentMethod]?.label ?? "Free"}
              </p>
            </div>
          </div>
          {change > 0 && (
            <div className="mt-5 flex items-baseline justify-between rounded-xl bg-[color-mix(in_srgb,var(--sb-accent,var(--color-admin-accent))_30%,#f6f4ef)] px-4 py-3">
              <span className="font-semibold">Give change</span>
              <span className="text-3xl font-bold tabular-nums">{formatMoney(change, currency)}</span>
            </div>
          )}
          <ul className="mt-5 grid gap-2 border-t-2 border-dashed border-[#b9b4a8] pt-5 sm:grid-cols-2" aria-label="Ticket numbers">
            {receipt.tickets.map((t) => (
              <li key={t.ticketNumber} className="flex items-center justify-between gap-2 rounded-xl border border-[#d5d0c4] bg-white px-3 py-3">
                <span className="font-mono text-sm font-semibold">{t.ticketNumber}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.status === "used" ? "bg-[#e7e4dc] text-[#3d414a]" : "bg-[#d8f3e3] text-[#0f5534]"}`}>
                  {t.status === "used" ? "Admitted" : "Valid"}
                </span>
              </li>
            ))}
          </ul>
          {settings.printMode !== "off" && (
            <>
              <button type="button" disabled={!printJob || printState === "printing"} className={`mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#16181d] bg-white text-base font-bold disabled:opacity-50 ${RING}`} onClick={() => void print()}>
                <Icon name="print" /> {printState === "printing" ? "Printing…" : printState === "idle" ? (wristbands ? "Print wristbands" : "Print tickets") : "Print again"}
              </button>
              <p aria-live="polite" className={`mt-2 text-center text-sm ${printState === "failed" ? "text-[#b42318]" : "text-[#4a4f59]"}`}>
                {printState === "sent" ? "Sent to the printer." : printState === "failed" ? "Couldn't print. Check that the print agent is running on this PC, then try again." : ""}
              </p>
            </>
          )}
          <button type="button" disabled={printState === "printing"} className={`${settings.printMode === "off" ? "mt-6" : "mt-3"} flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#16181d] text-base font-bold text-white ${RING}`} onClick={another}>
            <Icon name="plus" /> Next customer
          </button>
        </div>
      </div>
    )
  }

  const stats = [
    { label: "Sold / capacity", value: `${sold} / ${capacity}` },
    { label: "Tickets left", value: String(Math.max(capacity - sold, 0)) },
    { label: `Sold this session (${session.tickets})`, value: formatMoney(session.total, currency) },
    { label: "Cash this session", value: formatMoney(session.cash, currency) },
  ]

  return (
    <div className={`${SHELL} space-y-5`}>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#272b34] pb-4">
        <div>
          <h2 className="text-2xl font-bold">Box Office</h2>
          <p className="text-sm text-[#a3a9b6]">{event.name} · {event.days.length ? daysShort(event.days, timezone) : formatEventDate(event.startTime, timezone)}</p>
          <DayList days={event.days} timezone={timezone} className="mt-1 text-[#a3a9b6]" />
        </div>
        <label className="w-full text-xs text-[#a3a9b6] sm:w-80">
          Event
          <select className={`${FIELD} mt-1`} value={event.id} onChange={(e) => onSelect(e.target.value)}>
            {onSale.map((e) => (
              <option key={e.id} value={e.id}>{e.name} · {formatEventDate(e.startTime, timezone)}</option>
            ))}
          </select>
        </label>
      </header>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-[#171a21] px-4 py-3">
            <dt className="text-xs text-[#a3a9b6]">{s.label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="bo-tier">
            <h3 id="bo-tier" className="mb-3 text-base font-bold">Tickets</h3>
            {tiers.length === 0 ? (
              <p className="text-sm text-[#a3a9b6]">This event has no tiers on sale.</p>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {tiers.map((t) => {
                  const remaining = Math.max(t.capacity - t.sold, 0)
                  const active = t.id === tierId && remaining > 0
                  const count = active ? qty : 0
                  const pct = t.capacity > 0 ? Math.min((t.sold / t.capacity) * 100, 100) : 0
                  return (
                    <div key={t.id} className={`flex flex-col gap-3 rounded-2xl border-2 bg-[#171a21] p-4 transition ${active ? "border-[color:var(--sb-accent,var(--color-admin-accent))]" : "border-transparent"} ${remaining === 0 ? "opacity-50" : ""}`}>
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-lg font-bold">{t.name}</span>
                        <span className="text-xl font-bold text-[color:var(--sb-accent,var(--color-admin-accent))]">{t.price === 0 ? "Free" : formatMoney(t.price, currency)}</span>
                      </div>
                      <span className="text-sm text-[#a3a9b6]">{t.entriesAllowed > 1 ? `${t.entriesAllowed} entries` : "1 entry"}</span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#2b303b]"><div className="h-full bg-[var(--sb-accent,var(--color-admin-accent))]" style={{ width: `${pct}%` }} /></div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-[#c7ccd6]">{remaining === 0 ? "Sold out" : `${remaining} left`}</span>
                        <div className="flex items-center gap-3">
                          <button type="button" aria-label={`One fewer ${t.name}`} disabled={!active || qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className={`flex h-12 w-12 items-center justify-center rounded-xl border border-[#4a5160] bg-[#0e1014] disabled:opacity-40 ${RING}`}>
                            <Icon name="minus" />
                          </button>
                          <output className="w-8 text-center text-2xl font-bold tabular-nums">{count}</output>
                          <button type="button" aria-label={`One more ${t.name}`} disabled={remaining === 0 || count >= Math.min(remaining, 50)} onClick={() => addOne(t.id, remaining)} className={`flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--sb-accent,var(--color-admin-accent))] text-[color:var(--sb-on-accent,var(--color-admin-on-accent))] disabled:opacity-40 ${RING}`}>
                            <Icon name="plus" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className={CARD} aria-labelledby="bo-cust">
            <h3 id="bo-cust" className="text-base font-bold">Customer</h3>
            <p className="mb-3 text-xs text-[#a3a9b6]">
              Optional for cash, card and EFT. Needed for Passport, so the right Passport is charged.
            </p>
            {customer ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#4a5160] bg-[#0e1014] px-4 py-3">
                <span className="text-sm">
                  <span className="font-semibold">{customer.name ?? "Customer"}</span>
                  <span className="ml-2 text-[#a3a9b6]">{customer.phone}</span>
                </span>
                <button type="button" onClick={() => { setCustomer(null); setQuery("") }} className={`rounded-lg border border-[#4a5160] px-3 py-1.5 text-xs font-semibold ${RING}`}>
                  Change
                </button>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="relative">
                  <input className={FIELD} placeholder="Search by name or phone" aria-label="Search customers" value={query} onChange={(e) => setQuery(e.target.value)} />
                  {hits.length > 0 && (
                    <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-[#4a5160] bg-[#171a21] shadow-xl">
                      {hits.map((h) => (
                        <li key={h.id}>
                          <button type="button" onClick={() => { setCustomer(h); setHits([]) }} className={`flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left text-sm hover:bg-[#232834] ${RING}`}>
                            <span className="font-medium">{h.name ?? "Customer"}</span>
                            <span className="text-[#a3a9b6]">{h.phone}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <input className={FIELD} placeholder="Walk-in phone number (optional)" aria-label="Walk-in phone number" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4 rounded-2xl bg-[#f6f4ef] p-5 text-[#16181d] lg:sticky lg:top-6" aria-label="Sale summary">
          <h3 className="text-lg font-bold">Current sale</h3>
          <div className="flex min-h-12 justify-between gap-3 text-sm">
            {tier ? (
              <>
                <span>{qty} × {tier.name}</span>
                <strong>{total === 0 ? "Free" : formatMoney(total, currency)}</strong>
              </>
            ) : (
              <span className="text-[#5a5f69]">Tap + on a ticket to start.</span>
            )}
          </div>
          <div className="flex items-baseline justify-between border-t-2 border-dashed border-[#b9b4a8] pt-3">
            <span className="font-semibold">Total</span>
            <span className="text-4xl font-bold tabular-nums">{total === 0 ? "Free" : formatMoney(total, currency)}</span>
          </div>

          <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-2 gap-2">
            {methods.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={`flex min-h-[52px] items-center justify-center gap-2 rounded-lg border-2 border-[#16181d] px-2 text-sm font-semibold ${method === m ? "bg-[#16181d] text-white" : "bg-transparent"} ${RING}`}>
                <Icon name={METHOD_LABEL[m].icon} /> {METHOD_LABEL[m].label}
              </button>
            ))}
          </div>

          {method === "cash" && total > 0 && (
            <div className="space-y-2">
              <span className="text-sm text-[#4a4f59]">Cash received</span>
              <div className="grid grid-cols-4 gap-2">
                {[null, ...quickCash].map((n) => (
                  <button key={n ?? "exact"} type="button" aria-pressed={cashIn === n} onClick={() => setCashIn(n)} className={`h-11 rounded-lg border border-[#8b8f98] text-sm font-medium ${cashIn === n ? "bg-[color-mix(in_srgb,var(--sb-accent,var(--color-admin-accent))_30%,#f6f4ef)]" : "bg-white"} ${RING}`}>
                    {n === null ? "Exact" : n}
                  </button>
                ))}
              </div>
              <input type="number" min={0} inputMode="decimal" aria-label="Other cash amount" placeholder="Other amount" value={cashIn ?? ""} onChange={(e) => setCashIn(e.target.value === "" ? null : Number(e.target.value))} className={`h-11 w-full rounded-lg border border-[#8b8f98] bg-white px-3 text-sm ${RING}`} />
              <div className="flex justify-between text-lg">
                <span className={cashShort ? "" : "font-bold"}>{cashShort ? "Still owing" : "Change"}</span>
                <strong className={cashShort ? "text-[#b42318]" : ""}>{formatMoney(Math.abs(received - total), currency)}</strong>
              </div>
            </div>
          )}

          {method === "wallet" && (
            <div className="rounded-lg bg-white px-3 py-2.5 text-sm" aria-live="polite">
              {!customer ? (
                <span className="text-[#4a4f59]">Choose a customer to check their Passport balance.</span>
              ) : passportError ? (
                <span className="text-[#b42318]">{passportError}</span>
              ) : !passport ? (
                <span className="text-[#4a4f59]">Checking Passport…</span>
              ) : blockedPassport ? (
                <span className="text-[#b42318]">This Passport is {passport.status}{passport.blockReason ? `: ${passport.blockReason}` : "."}</span>
              ) : (
                <span className={short ? "text-[#b42318]" : ""}>
                  Passport balance <strong>{formatMoney(passport.balance, currency)}</strong>
                  {short ? `. ${formatMoney(total - passport.balance, currency)} short, so top up first.` : ""}
                </span>
              )}
            </div>
          )}

          {error && <p role="alert" className="rounded-lg bg-[#fde4e1] px-3 py-2 text-sm text-[#912018]">{error}</p>}

          <button type="button" className={`h-16 w-full rounded-xl bg-[var(--sb-accent,var(--color-admin-accent))] text-lg font-bold text-[color:var(--sb-on-accent,var(--color-admin-on-accent))] disabled:cursor-not-allowed disabled:bg-[#6b707a] ${RING}`} disabled={busy || !tier || left === 0 || short || blockedPassport || cashShort} onClick={sell}>
            {busy ? "Selling…" : `Sell ${qty} ${qty === 1 ? "ticket" : "tickets"}`}
          </button>
        </aside>
      </div>

      {canViewSales && (
        <RecentSales key={event.id} event={event} timezone={timezone} currency={currency} canPrint canRefund={canRefund} onChanged={onSold} />
      )}
    </div>
  )
}
