"use client"

// app/admin/pos/TillPanel.tsx
//
// Counter sale: pick services / products, split the payment across cash, card and EFT, complete.
// The till records card and EFT payments; it doesn't charge them (the shop's own card machine does).

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { EmptyState, btn, cardCls, cx, inputCls, money, useNotice } from "../orders/ui"
import { createSale, getTillData, voidSale } from "./actions"
import { printSaleReceipt, type SaleReceipt } from "./print"
import { splitPayment, toCents } from "./split"
import type { ItemKind, PayMethod, RecentSale, TillData, TillItem } from "./types"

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
}: {
  shopName: string
  currency: string
  timezone: string
  canVoid: boolean
}) {
  const router = useRouter()
  const { show, node } = useNotice()
  const [data, setData] = useState<TillData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<ItemKind>("service")
  const [search, setSearch] = useState("")
  const [cart, setCart] = useState<Record<string, number>>({})
  const [amounts, setAmounts] = useState(NO_AMOUNTS)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [voiding, setVoiding] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null) // the last sale, for printing again
  const [printing, setPrinting] = useState(false)
  // One id per checkout: pressing Complete again after a dropped connection can't sell twice.
  const clientRef = useRef<string | null>(null)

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

  const byKey = useMemo(() => new Map((data?.items ?? []).map((i) => [keyOf(i), i])), [data])
  const lines = Object.entries(cart).flatMap(([k, quantity]) => {
    const item = byKey.get(k)
    return item ? [{ item, quantity }] : []
  })
  const totalCents = lines.reduce((sum, l) => sum + toCents(l.item.price) * l.quantity, 0)
  const split = splitPayment(totalCents, amounts)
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
    const others = splitPayment(totalCents, { ...amounts, [method]: "" })
    setAmounts((a) => ({ ...a, [method]: others.remaining ? (others.remaining / 100).toFixed(2) : "" }))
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
        payments: split.payments.map((p) => ({
          label: METHODS.find((m) => m.id === p.method)?.label ?? p.method,
          amountText: fmt(toCents(p.amount) + (p.method === "cash" ? split.change : 0)),
        })),
        changeText: split.change ? fmt(split.change) : undefined,
        dateText: new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      }
      setReceipt(saved)
      void print(saved) // not awaited: a slow printer must not hold up the till
      clientRef.current = null
      setCart({})
      setAmounts(NO_AMOUNTS)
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
  const shown = data.items.filter((i) => i.kind === tab && i.name.toLowerCase().includes(term))

  return (
    <div className="space-y-8">
      {/* Main till */}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_24rem]">
        {/* Catalogue */}
        <section className={cx(cardCls, "overflow-hidden")}>
          <div className="flex flex-wrap items-center gap-2 border-b border-admin-text/10 px-4 py-3">
            <div className="flex rounded-lg bg-admin-text/[0.04] p-0.5">
              <button
                type="button"
                className={cx(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition",
                  tab === "service" ? "bg-card text-admin-text shadow-sm" : "text-admin-text/60 hover:text-admin-text",
                )}
                onClick={() => setTab("service")}
              >
                Services
              </button>
              <button
                type="button"
                className={cx(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition",
                  tab === "product" ? "bg-card text-admin-text shadow-sm" : "text-admin-text/60 hover:text-admin-text",
                )}
                onClick={() => setTab("product")}
              >
                Products
              </button>
            </div>
            <input
              className={cx(inputCls, "min-w-[10rem] flex-1")}
              placeholder="Search…"
              aria-label="Search items"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="p-4">
            {shown.length === 0 ? (
              <EmptyState title="Nothing to show">
                {tab === "product"
                  ? "Add products under Products and set them to active."
                  : "Add services in Settings."}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {shown.map((i) => {
                  const qty = cart[keyOf(i)] ?? 0
                  return (
                    <button
                      key={keyOf(i)}
                      type="button"
                      disabled={busy || i.stock === 0}
                      onClick={() => setQty(i, qty + 1)}
                      className={cx(
                        "group relative flex min-h-[5.25rem] flex-col justify-between rounded-xl border p-3.5 text-left transition",
                        "border-admin-text/10 bg-card hover:border-admin-text/20 hover:bg-admin-text/[0.03]",
                        "disabled:pointer-events-none disabled:opacity-40",
                        qty > 0 && "border-emerald-500/40 bg-emerald-500/[0.06]",
                      )}
                    >
                      <span className="line-clamp-2 text-sm font-medium leading-snug text-admin-text">{i.name}</span>
                      <div className="mt-2 flex items-end justify-between gap-2">
                        <span className="text-sm tabular-nums text-admin-text/80">{money(i.price, currency)}</span>
                        {i.stock != null && (
                          <span className="text-[11px] text-admin-text/50">{i.stock} left</span>
                        )}
                      </div>
                      {qty > 0 && (
                        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-semibold text-white shadow-sm">
                          {qty}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </section>

        {/* Current sale */}
        <section className={cx(cardCls, "flex flex-col self-start")}>
          <div className="border-b border-admin-text/10 px-4 py-3">
            <h2 className="text-sm font-semibold tracking-wide text-admin-text/80">Current sale</h2>
          </div>

          <div className="flex flex-1 flex-col p-4">
            {done && (
              <p role="status" className="mb-4 rounded-lg bg-emerald-500/15 px-3 py-2.5 text-sm font-medium text-emerald-800 dark:text-emerald-200">
                {done}
              </p>
            )}

            {done && receipt && (
              <button type="button" className={cx(btn.ghost, "mb-4 w-full")} disabled={printing} onClick={() => void print(receipt)}>
                {printing ? "Printing…" : "Print receipt again"}
              </button>
            )}

            {lines.length === 0 ? (
              <p className="py-10 text-center text-sm text-admin-text/50">Tap a service or product to start</p>
            ) : (
              <>
                <ul className="mb-4 max-h-56 space-y-1 overflow-y-auto">
                  {lines.map(({ item, quantity }) => (
                    <li key={keyOf(item)} className="flex items-center gap-1.5 rounded-lg py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate font-medium text-admin-text">{item.name}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-admin-text/70 hover:bg-admin-text/10 hover:text-admin-text disabled:opacity-40"
                          disabled={busy}
                          aria-label={`One less ${item.name}`}
                          onClick={() => setQty(item, quantity - 1)}
                        >
                          −
                        </button>
                        <span className="w-6 text-center tabular-nums font-medium">{quantity}</span>
                        <button
                          type="button"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-admin-text/70 hover:bg-admin-text/10 hover:text-admin-text disabled:opacity-40"
                          disabled={busy}
                          aria-label={`One more ${item.name}`}
                          onClick={() => setQty(item, quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <span className="w-20 text-right tabular-nums text-admin-text/90">
                        {fmt(toCents(item.price) * quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mb-5 flex items-baseline justify-between border-t border-admin-text/10 pt-4">
                  <span className="text-sm text-admin-text/60">Total</span>
                  <span className="text-2xl font-semibold tabular-nums tracking-tight text-admin-text">{fmt(totalCents)}</span>
                </div>

                <div className="mb-4 space-y-2.5">
                  {METHODS.map((m) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <label htmlFor={`pay-${m.id}`} className="w-11 shrink-0 text-sm text-admin-text/70">
                        {m.label}
                      </label>
                      <input
                        id={`pay-${m.id}`}
                        className={cx(inputCls, "flex-1 text-right tabular-nums")}
                        inputMode="decimal"
                        placeholder="0.00"
                        disabled={busy}
                        value={amounts[m.id]}
                        onChange={(e) => setAmounts((a) => ({ ...a, [m.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-admin-text/60 hover:bg-admin-text/10 hover:text-admin-text disabled:opacity-40"
                        disabled={busy}
                        onClick={() => fillRest(m.id)}
                      >
                        Rest
                      </button>
                    </div>
                  ))}
                </div>

                <p className="mb-1 text-sm" aria-live="polite">
                  {split.overCharged ? (
                    <span className="text-amber-700 dark:text-amber-400">Card and EFT are more than the total.</span>
                  ) : split.remaining > 0 ? (
                    <span className="text-admin-text/70">
                      Still to pay: <span className="font-medium tabular-nums text-admin-text">{fmt(split.remaining)}</span>
                    </span>
                  ) : split.change > 0 ? (
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      Change to give: {fmt(split.change)}
                    </span>
                  ) : (
                    <span className="text-admin-text/60">Paid in full</span>
                  )}
                </p>

                {split.payments.some((p) => p.method !== "cash") && (
                  <p className="mb-4 text-xs text-admin-text/50">Check the card or EFT payment went through before completing.</p>
                )}

                <button
                  type="button"
                  className={cx(btn.primary, "mt-auto w-full py-3.5 text-base font-semibold")}
                  disabled={busy || !split.ready}
                  onClick={() => void complete()}
                >
                  {busy ? "Saving…" : "Complete sale"}
                </button>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Latest sales */}
      {data.recent.length > 0 && (
        <section className={cx(cardCls, "overflow-hidden")}>
          <div className="border-b border-admin-text/10 px-4 py-3">
            <h2 className="text-sm font-semibold tracking-wide text-admin-text/80">Latest sales</h2>
          </div>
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
                    {s.payments
                      .map((p) => `${METHODS.find((m) => m.id === p.method)?.label ?? p.method} ${money(p.amount, currency)}`)
                      .join(" + ")}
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
        </section>
      )}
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
