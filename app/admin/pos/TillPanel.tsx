"use client"

// app/admin/pos/TillPanel.tsx
//
// Counter sale: pick services / products, split the payment across cash, card and EFT, complete.
// The till records card and EFT payments; it doesn't charge them (the shop's own card machine does).

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { EmptyState, btn, cardCls, cx, inputCls, money, useNotice } from "../orders/ui"
import { createSale, getTillData, voidSale } from "./actions"
import { splitPayment, toCents } from "./split"
import type { ItemKind, PayMethod, RecentSale, TillData, TillItem } from "./types"

const METHODS: { id: PayMethod; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card" },
  { id: "eft", label: "EFT" },
]
const NO_AMOUNTS = { cash: "", card: "", eft: "" }
const keyOf = (i: { kind: ItemKind; id: string }) => `${i.kind}:${i.id}`

export function TillPanel({ currency, timezone, canVoid }: { currency: string; timezone: string; canVoid: boolean }) {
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
  // One id per checkout: pressing Complete again after a dropped connection can't sell twice.
  const clientRef = useRef<string | null>(null)

  const load = useCallback(async () => {
    const res = await getTillData().catch(() => ({ ok: false as const, error: "Couldn't reach the server." }))
    if (res.ok) { setData(res.data); setLoadError(null) } else setLoadError(res.error)
  }, [])
  useEffect(() => { void load() }, [load])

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
      <div className={cx(cardCls, "p-6 text-sm text-admin-text/70")}>
        {loadError ? (
          <>
            {loadError} <button type="button" className={btn.ghost} onClick={() => void load()}>Try again</button>
          </>
        ) : "Loading the till…"}
      </div>
    )
  }

  const term = search.trim().toLowerCase()
  const shown = data.items.filter((i) => i.kind === tab && i.name.toLowerCase().includes(term))

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <section className={cx(cardCls, "space-y-3 p-4")}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={tab === "service" ? btn.primary : btn.ghost} onClick={() => setTab("service")}>Services</button>
            <button type="button" className={tab === "product" ? btn.primary : btn.ghost} onClick={() => setTab("product")}>Products</button>
            <input className={cx(inputCls, "min-w-40 flex-1")} placeholder="Search" aria-label="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {shown.length === 0 ? (
            <EmptyState title="Nothing to show">{tab === "product" ? "Add products under Products and set them to active." : "Add services in Settings."}</EmptyState>
          ) : (
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
              {shown.map((i) => (
                <button
                  key={keyOf(i)}
                  type="button"
                  disabled={busy || i.stock === 0}
                  onClick={() => setQty(i, (cart[keyOf(i)] ?? 0) + 1)}
                  className="min-h-[4.5rem] rounded-lg border border-admin-text/15 bg-card p-3 text-left hover:bg-admin-text/[0.05] disabled:opacity-40"
                >
                  <span className="block text-sm font-medium text-admin-text">{i.name}</span>
                  <span className="block text-xs text-admin-text/60">
                    {money(i.price, currency)}{i.stock != null && ` · ${i.stock} left`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={cx(cardCls, "space-y-4 self-start p-4")}>
          <h2 className="text-base font-medium text-admin-text">Current sale</h2>
          {done && <p role="status" className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-admin-text">{done}</p>}
          {lines.length === 0 ? (
            <p className="text-sm text-admin-text/60">Tap a service or product to start.</p>
          ) : (
            <>
              <ul className="divide-y divide-admin-text/10">
                {lines.map(({ item, quantity }) => (
                  <li key={keyOf(item)} className="flex items-center gap-2 py-2 text-sm text-admin-text">
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <button type="button" className={btn.ghost} disabled={busy} aria-label={`One less ${item.name}`} onClick={() => setQty(item, quantity - 1)}>−</button>
                    <span className="w-6 text-center tabular-nums">{quantity}</span>
                    <button type="button" className={btn.ghost} disabled={busy} aria-label={`One more ${item.name}`} onClick={() => setQty(item, quantity + 1)}>+</button>
                    <span className="w-24 text-right tabular-nums">{fmt(toCents(item.price) * quantity)}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-baseline justify-between border-t border-admin-text/10 pt-3 text-admin-text">
                <span className="text-sm">Total</span>
                <span className="text-2xl font-semibold tabular-nums">{fmt(totalCents)}</span>
              </div>

              <div className="space-y-2">
                {METHODS.map((m) => (
                  <div key={m.id} className="flex items-center gap-2">
                    <label htmlFor={`pay-${m.id}`} className="w-12 text-sm text-admin-text">{m.label}</label>
                    <input
                      id={`pay-${m.id}`}
                      className={cx(inputCls, "flex-1 text-right tabular-nums")}
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={busy}
                      value={amounts[m.id]}
                      onChange={(e) => setAmounts((a) => ({ ...a, [m.id]: e.target.value }))}
                    />
                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => fillRest(m.id)}>Rest</button>
                  </div>
                ))}
              </div>

              <p className="text-sm text-admin-text" aria-live="polite">
                {split.overCharged
                  ? "Card and EFT are more than the total."
                  : split.remaining > 0
                    ? `Still to pay: ${fmt(split.remaining)}`
                    : split.change > 0
                      ? `Change to give: ${fmt(split.change)}`
                      : "Paid in full."}
              </p>
              {split.payments.some((p) => p.method !== "cash") && (
                <p className="text-xs text-admin-text/60">Check the card or EFT payment went through before you complete the sale.</p>
              )}

              <button type="button" className={cx(btn.primary, "w-full py-3")} disabled={busy || !split.ready} onClick={() => void complete()}>
                {busy ? "Saving…" : "Complete sale"}
              </button>
            </>
          )}
        </section>
      </div>

      {data.recent.length > 0 && (
        <section className={cardCls}>
          <h2 className="border-b border-admin-text/10 px-4 py-3 text-base font-medium text-admin-text">Latest sales</h2>
          <ul className="divide-y divide-admin-text/10">
            {data.recent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-admin-text">
                <span className="min-w-0 flex-1">
                  #{s.number} · <span className={s.voidReason != null ? "line-through" : undefined}>{s.summary}</span>
                  {s.voidReason != null && <span className="block text-xs text-red-600 dark:text-red-400">Voided: {s.voidReason}</span>}
                  <span className="block text-xs text-admin-text/60">
                    {new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(s.createdAt))}
                    {" · "}
                    {s.payments.map((p) => `${METHODS.find((m) => m.id === p.method)?.label ?? p.method} ${money(p.amount, currency)}`).join(" + ")}
                  </span>
                </span>
                <span className={cx("tabular-nums", s.voidReason != null && "line-through opacity-60")}>{money(s.total, currency)}</span>
                {canVoid && s.voidReason == null && voiding !== s.id && (
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setVoiding(s.id)}>Void</button>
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

function VoidForm({ sale, amount, busy, onCancel, onConfirm }: {
  sale: RecentSale
  amount: string
  busy: boolean
  onCancel: () => void
  onConfirm: (reason: string, restock: boolean) => void
}) {
  const [reason, setReason] = useState("")
  const [restock, setRestock] = useState(true)
  return (
    <div className="w-full space-y-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
      <input className={inputCls} placeholder="Why is this sale being voided?" aria-label="Reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      {sale.hasProducts && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          <span>
            Put the products back in stock
            <span className="block text-xs text-admin-text/60">Untick if they are damaged, not returned, or already counted in a stock take.</span>
          </span>
        </label>
      )}
      <p className="text-xs">Give back {amount} yourself. Voiding doesn&apos;t refund the card or EFT payment.</p>
      <div className="flex gap-2">
        <button type="button" className={btn.danger} disabled={busy || reason.trim().length < 3} onClick={() => onConfirm(reason, sale.hasProducts && restock)}>
          {busy ? "Voiding…" : `Void sale #${sale.number}`}
        </button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={onCancel}>Keep sale</button>
      </div>
    </div>
  )
}
