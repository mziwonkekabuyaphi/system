"use client"

// app/admin/pos/TillPanel.tsx
//
// Counter sale: pick services / products, split the payment across cash, card and EFT, complete.
// The till records card and EFT payments; it doesn't charge them (the shop's own card machine does).

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { EmptyState, btn, cardCls, cx, inputCls, money, useNotice } from "../orders/ui"
import { createSale, getTillData, getVisit, voidSale } from "./actions"
import { printSaleReceipt, type SaleReceipt } from "./print"
import { splitPayment, toCents } from "./split"
import type { ItemKind, PayMethod, RecentSale, TillData, TillItem, Visit, VisitRef } from "./types"

const METHODS: { id: PayMethod; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card" },
  { id: "eft", label: "EFT" },
]
const NO_AMOUNTS = { cash: "", card: "", eft: "" }
const keyOf = (i: { kind: ItemKind; id: string }) => `${i.kind}:${i.id}`

export function TillPanel({
  shopName,
  currency,
  timezone,
  canVoid,
  visitRef = null,
  onVisitTaken,
}: {
  /** Set when "Take payment" was pressed on a booking or queue ticket. */
  visitRef?: VisitRef | null
  onVisitTaken?: () => void
  shopName: string
  currency: string
  timezone: string
  canVoid: boolean
}) {
  const router = useRouter()
  const { show, node } = useNotice()
  const [data, setData] = useState<TillData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<ItemKind | "all">("all")
  const [search, setSearch] = useState("")
  const [cart, setCart] = useState<Record<string, number>>({})
  const [amounts, setAmounts] = useState(NO_AMOUNTS) // only used for a split payment
  // No method is picked up front, so a card sale can't be saved as cash by accident.
  const [method, setMethod] = useState<PayMethod | null>(null)
  const [tender, setTender] = useState<string | null>(null) // cash handed over; null = exact
  const [otherCash, setOtherCash] = useState(false)
  const [splitting, setSplitting] = useState(false)
  const [showRecent, setShowRecent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [voiding, setVoiding] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null) // the last sale, for printing again
  const [printing, setPrinting] = useState(false)
  // One id per checkout: pressing Complete again after a dropped connection can't sell twice.
  const clientRef = useRef<string | null>(null)
  const [visit, setVisit] = useState<Visit | null>(null)
  const [finishVisit, setFinishVisit] = useState(true)

  const load = useCallback(async () => {
    const res = await getTillData().catch(() => ({ ok: false as const, error: "Couldn't reach the server." }))
    if (res.ok) {
      setData(res.data)
      setLoadError(null)
    } else setLoadError(res.error)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // Start the sale with the visit's services. The request is handed over once, so coming back to
  // the till later starts empty.
  useEffect(() => {
    if (!visitRef) return
    const ref = visitRef
    onVisitTaken?.()
    void getVisit(ref)
      .then((res) => {
        if (!res.ok) return show(res.error, true)
        clientRef.current = null
        setVisit(res.data)
        setCart(
          res.data.paidSaleNumber != null
            ? {}
            : res.data.serviceIds.reduce<Record<string, number>>((c, id) => ({ ...c, [`service:${id}`]: 1 }), {}),
        )
      })
      .catch(() => show("Couldn't load that visit. Try again.", true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitRef])

  const byKey = useMemo(() => new Map((data?.items ?? []).map((i) => [keyOf(i), i])), [data])
  const lines = Object.entries(cart).flatMap(([k, quantity]) => {
    const item = byKey.get(k)
    return item ? [{ item, quantity }] : []
  })
  const totalCents = lines.reduce((sum, l) => sum + toCents(l.item.price) * l.quantity, 0)
  const payingVisit = visit && visit.paidSaleNumber == null ? visit : null
  const onlineCents = payingVisit ? Math.min(toCents(payingVisit.paidOnline), totalCents) : 0
  const dueCents = totalCents - onlineCents
  const exact = (dueCents / 100).toFixed(2)
  const entered = splitting
    ? amounts
    : method === null
      ? NO_AMOUNTS
      : { ...NO_AMOUNTS, [method]: method === "cash" ? (tender ?? exact) : exact }
  const split = splitPayment(dueCents, entered)
  // The next round amounts above the total, e.g. 350 and 400 for a total of 300.
  const notes = [...new Set([50, 100, 200].map((n) => (Math.floor(dueCents / (n * 100)) + 1) * n))].slice(0, 2)
  const fmt = (cents: number) => money(cents / 100, currency)

  function setQty(item: TillItem, quantity: number) {
    const q = Math.min(quantity, item.stock ?? 999, 999)
    clientRef.current = null
    setDone(null)
    setCart((c) => {
      const next = { ...c }
      if (q < 1) delete next[keyOf(item)]
      else next[keyOf(item)] = q
      return next
    })
  }

  /** "Rest": put whatever is still owed on this method. */
  function fillRest(method: PayMethod) {
    const others = splitPayment(dueCents, { ...amounts, [method]: "" })
    setAmounts((a) => ({ ...a, [method]: others.remaining ? (others.remaining / 100).toFixed(2) : "" }))
  }

  function resetPayment() {
    setAmounts(NO_AMOUNTS)
    setMethod(null)
    setTender(null)
    setOtherCash(false)
    setSplitting(false)
  }

  async function print(r: SaleReceipt) {
    setPrinting(true)
    const problem = await printSaleReceipt(r, shopName)
    setPrinting(false)
    if (problem) show(problem, true)
  }

  async function complete() {
    if (busy || lines.length === 0 || !split.ready) return
    setBusy(true)
    clientRef.current ??= crypto.randomUUID()
    try {
      const res = await createSale({
        clientRef: clientRef.current,
        lines: lines.map((l) => ({ kind: l.item.kind, id: l.item.id, quantity: l.quantity })),
        payments: split.payments,
        expectedTotal: totalCents / 100,
        visit: payingVisit?.ref ?? null,
        finishVisit,
      })
      if (!res.ok) {
        show(res.error, true)
        await load()
        return
      }
      setDone(
        res.data.repeat
          ? `Sale #${res.data.saleNumber} was already recorded.`
          : `Sale #${res.data.saleNumber} saved.${split.change ? ` Give ${fmt(split.change)} change.` : ""}`,
      )
      const saved: SaleReceipt = {
        saleNumber: res.data.saleNumber,
        lines: lines.map((l) => ({
          name: l.item.name,
          quantity: l.quantity,
          unitText: fmt(toCents(l.item.price)),
          totalText: fmt(toCents(l.item.price) * l.quantity),
        })),
        totalText: fmt(totalCents),
        // Cash shows what the customer handed over, so it adds up with the change.
        payments: [
          ...(onlineCents ? [{ label: "Paid online", amountText: fmt(onlineCents) }] : []),
          ...split.payments.map((p) => ({
            label: METHODS.find((m) => m.id === p.method)?.label ?? p.method,
            amountText: fmt(toCents(p.amount) + (p.method === "cash" ? split.change : 0)),
          })),
        ],
        changeText: split.change ? fmt(split.change) : undefined,
        dateText: new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      }
      setReceipt(saved)
      void print(saved) // not awaited: a slow printer must not hold up the till
      clientRef.current = null
      setCart({})
      setVisit(null)
      if (res.data.visitLeftOpen) show("Paid, but the visit wasn't marked done. Do that on its own screen.", true)
      resetPayment()
      await load()
      router.refresh() // so Products and Stock take show the new counts
    } catch {
      show("The sale wasn't confirmed. Press Complete sale again: it won't be recorded twice.", true)
    } finally {
      setBusy(false)
    }
  }

  async function confirmVoid(sale: RecentSale, reason: string, restock: boolean) {
    setBusy(true)
    try {
      const res = await voidSale({ saleId: sale.id, reason, restock })
      if (!res.ok) return show(res.error, true)
      setVoiding(null)
      setDone(null)
      show(`Sale #${res.data.saleNumber} voided.`)
      await load()
      router.refresh()
    } catch {
      show("Couldn't reach the server. Check Latest sales before trying again.", true)
    } finally {
      setBusy(false)
    }
  }

  if (!data) {
    return (
      <div className={cx(cardCls, "p-8 text-center text-sm text-admin-text/60")}>
        {loadError ? (
          <div className="space-y-3">
            <p>{loadError}</p>
            <button type="button" className={btn.ghost} onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          "Loading the till…"
        )}
      </div>
    )
  }

  const term = search.trim().toLowerCase()
  const shown = data.items.filter((i) => (tab === "all" || i.kind === tab) && i.name.toLowerCase().includes(term))
  const chip = (on: boolean) =>
    cx(
      "min-h-12 rounded-xl border px-3 text-sm font-semibold tabular-nums transition disabled:opacity-40",
      on ? "border-admin-accent bg-admin-accent text-admin-on-accent" : "border-admin-text/15 bg-card text-admin-text hover:bg-admin-text/[0.05]",
    )
  const stepCls =
    "flex h-11 w-11 items-center justify-center rounded-xl border border-admin-text/15 text-xl hover:bg-admin-text/[0.06] disabled:opacity-40"

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={cx(inputCls, "h-12 min-w-[12rem] max-w-md flex-1")}
          placeholder="Search services and products"
          aria-label="Search items"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setShowRecent(false)
          }}
        />
        <button type="button" className={cx(chip(showRecent), "ml-auto")} aria-pressed={showRecent} onClick={() => setShowRecent((v) => !v)}>
          {showRecent ? "Back to selling" : "Latest sales"}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_24rem] xl:grid-cols-[1fr_26rem]">
        {showRecent ? (
          <section className={cx(cardCls, "self-start overflow-hidden")}>
            {data.recent.length === 0 ? (
              <EmptyState title="No sales yet" />
            ) : (
              <ul className="divide-y divide-admin-text/8">
            {data.recent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium text-admin-text">#{s.number}</span>
                    <span className={cx(s.voidReason != null && "line-through opacity-60")}>{s.summary}</span>
                  </div>
                  {s.voidReason != null && (
                    <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">Voided: {s.voidReason}</p>
                  )}
                  <p className="mt-0.5 text-xs text-admin-text/50">
                    {new Intl.DateTimeFormat("en-ZA", {
                      timeZone: timezone,
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(s.createdAt))}
                    {" · "}
                    {[
                      ...(s.paidOnline ? [`Paid online ${money(s.paidOnline, currency)}`] : []),
                      ...s.payments.map((p) => `${METHODS.find((m) => m.id === p.method)?.label ?? p.method} ${money(p.amount, currency)}`),
                    ].join(" + ")}
                  </p>
                </div>

                <span className={cx("tabular-nums font-medium", s.voidReason != null && "line-through opacity-50")}>
                  {money(s.total, currency)}
                </span>

                {canVoid && s.voidReason == null && voiding !== s.id && (
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setVoiding(s.id)}>
                    Void
                  </button>
                )}

                {voiding === s.id && (
                  <VoidForm
                    sale={s}
                    amount={money(s.total, currency)}
                    busy={busy}
                    onCancel={() => setVoiding(null)}
                    onConfirm={(reason, restock) => void confirmVoid(s, reason, restock)}
                  />
                )}
              </li>
            ))}
              </ul>
            )}
          </section>
        ) : (
          <section className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {([["all", "Everything"], ["service", "Services"], ["product", "Products"]] as const).map(([id, label]) => (
                <button key={id} type="button" className={chip(tab === id)} aria-pressed={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <EmptyState title="Nothing to show">
                {term ? "No item matches your search." : "Add services in Settings, or active products under Products."}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
                {shown.map((i) => {
                  const qty = cart[keyOf(i)] ?? 0
                  return (
                    <button
                      key={keyOf(i)}
                      type="button"
                      disabled={busy || i.stock === 0}
                      onClick={() => setQty(i, qty + 1)}
                      className={cx(
                        "flex min-h-28 flex-col justify-between gap-2 rounded-2xl border-2 bg-card p-4 text-left transition disabled:opacity-40",
                        qty > 0 ? "border-admin-accent" : "border-admin-text/10 hover:border-admin-text/25",
                      )}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 font-semibold leading-snug text-admin-text">{i.name}</span>
                        {qty > 0 && (
                          <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-admin-accent px-1.5 text-sm text-admin-on-accent">
                            {qty}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="text-lg font-bold tabular-nums text-admin-text">{money(i.price, currency)}</span>
                        {i.stock != null && <span className="text-xs text-admin-text/60">{i.stock} left</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        )}

        <section className={cx(cardCls, "flex flex-col gap-4 self-start p-5")} aria-label="Current sale">
          <h2 className="text-xl font-bold text-admin-text">Current sale</h2>

          {visit && (
            <div className="space-y-2 rounded-xl border border-admin-text/15 px-4 py-3 text-sm text-admin-text">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{visit.customer}</span>
                <button
                  type="button"
                  className={btn.ghost}
                  disabled={busy}
                  onClick={() => { setVisit(null); setCart({}); clientRef.current = null; resetPayment() }}
                >
                  {visit.paidSaleNumber == null ? "Cancel visit payment" : "Close"}
                </button>
              </div>
              {visit.paidSaleNumber != null ? (
                <p>Already paid (sale #{visit.paidSaleNumber}).</p>
              ) : (
                <>
                  {visit.unavailable.length > 0 && (
                    <p className="text-amber-700 dark:text-amber-400">No longer offered, so not added: {visit.unavailable.join(", ")}.</p>
                  )}
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={finishVisit} onChange={(e) => setFinishVisit(e.target.checked)} />
                    Mark the visit as done
                  </label>
                </>
              )}
            </div>
          )}

          {done && (
            <p role="status" className="rounded-xl bg-emerald-500/15 px-4 py-3 font-semibold text-emerald-800 dark:text-emerald-200">
              {done}
            </p>
          )}
          {done && receipt && (
            <button type="button" className={btn.ghost} disabled={printing} onClick={() => void print(receipt)}>
              {printing ? "Printing…" : "Print receipt again"}
            </button>
          )}

          {lines.length === 0 ? (
            <p className="py-12 text-center text-sm text-admin-text/60">Tap a service or product to start</p>
          ) : (
            <>
              <ul className="max-h-64 space-y-2 overflow-y-auto">
                {lines.map(({ item, quantity }) => (
                  <li key={keyOf(item)} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-admin-text">{item.name}</span>
                      <span className="text-xs text-admin-text/60">{money(item.price, currency)} each</span>
                    </span>
                    <button type="button" className={stepCls} disabled={busy} aria-label={`One less ${item.name}`} onClick={() => setQty(item, quantity - 1)}>
                      −
                    </button>
                    <span className="w-6 text-center font-bold tabular-nums">{quantity}</span>
                    <button type="button" className={stepCls} disabled={busy} aria-label={`One more ${item.name}`} onClick={() => setQty(item, quantity + 1)}>
                      +
                    </button>
                    <span className="min-w-20 text-right font-bold tabular-nums">{fmt(toCents(item.price) * quantity)}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t-2 border-dashed border-admin-text/15 pt-4">
                <span className="text-lg font-semibold text-admin-text">Total</span>
                <span className="text-5xl font-extrabold tabular-nums tracking-tight text-admin-text">{fmt(totalCents)}</span>
              </div>

              {onlineCents > 0 && (
                <div className="space-y-1 text-sm text-admin-text">
                  <p className="flex justify-between"><span>Paid online</span><span className="tabular-nums">−{fmt(onlineCents)}</span></p>
                  <p className="flex justify-between text-lg font-bold"><span>Due now</span><span className="tabular-nums">{fmt(dueCents)}</span></p>
                </div>
              )}

              {!splitting ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {METHODS.map((m) => (
                      <button key={m.id} type="button" className={chip(method === m.id)} aria-pressed={method === m.id} disabled={busy} onClick={() => setMethod(m.id)}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {method === "cash" && (
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        className={chip(!otherCash && tender === null)}
                        disabled={busy}
                        onClick={() => {
                          setTender(null)
                          setOtherCash(false)
                        }}
                      >
                        Exact
                      </button>
                      {notes.map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={chip(!otherCash && tender === String(n))}
                          disabled={busy}
                          onClick={() => {
                            setTender(String(n))
                            setOtherCash(false)
                          }}
                        >
                          {n}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={chip(otherCash)}
                        disabled={busy}
                        onClick={() => {
                          setTender("")
                          setOtherCash(true)
                        }}
                      >
                        Other
                      </button>
                      {otherCash && (
                        <input
                          className={cx(inputCls, "col-span-4 h-12 text-right text-lg tabular-nums")}
                          inputMode="decimal"
                          placeholder="Cash received"
                          aria-label="Cash received"
                          autoFocus
                          disabled={busy}
                          value={tender ?? ""}
                          onChange={(e) => setTender(e.target.value)}
                        />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  {METHODS.map((m) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <label htmlFor={`pay-${m.id}`} className="w-11 shrink-0 text-sm text-admin-text/70">
                        {m.label}
                      </label>
                      <input
                        id={`pay-${m.id}`}
                        className={cx(inputCls, "h-11 flex-1 text-right tabular-nums")}
                        inputMode="decimal"
                        placeholder="0.00"
                        disabled={busy}
                        value={amounts[m.id]}
                        onChange={(e) => setAmounts((a) => ({ ...a, [m.id]: e.target.value }))}
                      />
                      <button type="button" className={btn.ghost} disabled={busy} onClick={() => fillRest(m.id)}>
                        Rest
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="min-h-11 self-start text-sm font-semibold text-admin-text underline underline-offset-4"
                disabled={busy}
                onClick={() => {
                  setAmounts(NO_AMOUNTS)
                  setSplitting((v) => !v)
                }}
              >
                {splitting ? "Pay one way" : "Split payment"}
              </button>

              <div aria-live="polite">
                {split.overCharged ? (
                  <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Card and EFT are more than the total.</p>
                ) : split.remaining > 0 ? (
                  <p className="text-sm text-admin-text/70">
                    {!splitting && method === null ? "Choose how they're paying." : `Still to pay: ${fmt(split.remaining)}`}
                  </p>
                ) : split.change > 0 ? (
                  <p className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/15 px-4 py-3 font-bold text-emerald-800 dark:text-emerald-200">
                    <span>Change to give</span>
                    <span className="text-3xl tabular-nums">{fmt(split.change)}</span>
                  </p>
                ) : null}
              </div>

              {split.payments.some((p) => p.method !== "cash") && (
                <p className="text-xs text-admin-text/60">Check the card or EFT payment went through before completing.</p>
              )}

              <button
                type="button"
                className={cx(btn.primary, "min-h-16 w-full !rounded-2xl !text-xl !font-bold")}
                disabled={busy || !split.ready}
                onClick={() => void complete()}
              >
                {busy ? "Saving…" : "Complete sale"}
              </button>
            </>
          )}
        </section>
      </div>
      {node}
    </div>
  )
}

function VoidForm({
  sale,
  amount,
  busy,
  onCancel,
  onConfirm,
}: {
  sale: RecentSale
  amount: string
  busy: boolean
  onCancel: () => void
  onConfirm: (reason: string, restock: boolean) => void
}) {
  const [reason, setReason] = useState("")
  const [restock, setRestock] = useState(true)

  return (
    <div className="w-full basis-full space-y-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4">
      <input
        className={inputCls}
        placeholder="Why is this sale being voided?"
        aria-label="Reason"
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {sale.hasProducts && (
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={restock}
            onChange={(e) => setRestock(e.target.checked)}
          />
          <span>
            Put the products back in stock
            <span className="mt-0.5 block text-xs text-admin-text/55">
              Untick if they are damaged, not returned, or already counted in a stock take.
            </span>
          </span>
        </label>
      )}
      <p className="text-xs text-admin-text/60">Give back {amount} yourself. Voiding doesn’t refund the card or EFT payment.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className={btn.danger}
          disabled={busy || reason.trim().length < 3}
          onClick={() => onConfirm(reason, sale.hasProducts && restock)}
        >
          {busy ? "Voiding…" : `Void sale #${sale.number}`}
        </button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={onCancel}>
          Keep sale
        </button>
      </div>
    </div>
  )
}
