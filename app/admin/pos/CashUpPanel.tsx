"use client"

// app/admin/pos/CashUpPanel.tsx
//
// End of day: what the till took, count the cash drawer, save the difference. Also the day's sales,
// so a sale older than the "Latest sales" list can still be voided.

import { useCallback, useEffect, useState } from "react"

import { EmptyState, btn, cardCls, cx, inputCls, money, useNotice } from "../orders/ui"
import { closeDay, getCashUp, voidSale } from "./actions"
import { VoidForm } from "./VoidForm"
import type { CashUp, RecentSale } from "./types"

const amount = (v: string) => {
  const t = v.trim().replace(",", ".")
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null
}

export function CashUpPanel({ currency, timezone, canVoid, onBack }: {
  currency: string
  timezone: string
  canVoid: boolean
  onBack: () => void
}) {
  const { show, node } = useNotice()
  const [day, setDay] = useState<string | null>(null) // null = today
  const [data, setData] = useState<CashUp | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [float, setFloat] = useState("")
  const [counted, setCounted] = useState("")
  const [note, setNote] = useState("")
  const [redo, setRedo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [voiding, setVoiding] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await getCashUp(day).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }))
    if (res.ok) {
      setData(res.data)
      setError(null)
    } else setError(res.error)
  }, [day])
  useEffect(() => {
    setData(null)
    setFloat("")
    setCounted("")
    setNote("")
    setRedo(false)
    setVoiding(null)
    void load()
  }, [load])

  const fmt = (n: number) => money(n, currency)
  const when = (iso: string) => new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, timeStyle: "short" }).format(new Date(iso))

  async function run(task: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    setBusy(true)
    try {
      const res = await task()
      if (!res.ok) show(res.error, true)
      else {
        show(done)
        setRedo(false)
        setVoiding(null)
      }
      await load()
    } catch {
      show("Couldn't reach the server. Check the figures before trying again.", true)
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={btn.ghost} onClick={onBack}>← Back to the till</button>
      <input
        type="date"
        className={cx(inputCls, "h-11 w-auto")}
        aria-label="Day"
        value={day ?? data?.today ?? ""}
        max={data?.today}
        onChange={(e) => setDay(e.target.value || null)}
      />
    </div>
  )

  if (!data) {
    return (
      <div className="space-y-4">
        {header}
        <div className={cx(cardCls, "p-8 text-center text-sm text-admin-text/60")}>
          {error ? (
            <div className="space-y-3">
              <p>{error}</p>
              <button type="button" className={btn.ghost} onClick={() => void load()}>Try again</button>
            </div>
          ) : "Loading…"}
        </div>
      </div>
    )
  }

  const r = data.report
  const saved = data.saved
  const movement = Number(r.cash_in) - Number(r.cash_back)
  const openingFloat = amount(float)
  const cashCounted = amount(counted)
  const difference = openingFloat != null && cashCounted != null
    ? Math.round((cashCounted - openingFloat - movement) * 100) / 100
    : null
  const diffText = (d: number) => (d === 0 ? "Balanced" : d > 0 ? `${fmt(d)} over` : `${fmt(-d)} short`)
  const changed = saved && Math.round((saved.openingFloat + movement - saved.expectedCash) * 100) !== 0

  const row = (label: string, value: string, strong = false) => (
    <p className={cx("flex justify-between gap-3 text-sm text-admin-text", strong && "border-t border-admin-text/10 pt-2 font-bold")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </p>
  )

  return (
    <div className="space-y-4">
      {header}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cx(cardCls, "space-y-2 self-start p-5")} aria-label="Takings">
          <h2 className="text-lg font-bold text-admin-text">Takings</h2>
          {row("Cash", fmt(Number(r.cash)))}
          {row("Card", fmt(Number(r.card)))}
          {row("EFT", fmt(Number(r.eft)))}
          {Number(r.paid_online) > 0 && row("Paid online before the visit", fmt(Number(r.paid_online)))}
          {row(`Total, ${r.sales} ${Number(r.sales) === 1 ? "sale" : "sales"}`, fmt(Number(r.total)), true)}
          {Number(r.voided_count) > 0 && (
            <p className="text-xs text-admin-text/60">{r.voided_count} voided, worth {fmt(Number(r.voided_total))}.</p>
          )}
          {Number(r.cash_back) > 0 && <p className="text-xs text-admin-text/60">Cash given back for voids: {fmt(Number(r.cash_back))}.</p>}
        </section>

        <section className={cx(cardCls, "space-y-3 self-start p-5")} aria-label="Cash drawer">
          <h2 className="text-lg font-bold text-admin-text">Cash drawer</h2>
          {saved && !redo ? (
            <>
              {row("Starting float", fmt(saved.openingFloat))}
              {row("Expected", fmt(saved.expectedCash))}
              {row("Counted", fmt(saved.countedCash))}
              {row("Result", diffText(Math.round((saved.countedCash - saved.expectedCash) * 100) / 100), true)}
              {saved.note && <p className="text-sm text-admin-text/70">{saved.note}</p>}
              <p className="text-xs text-admin-text/60">Closed at {when(saved.closedAt)}.</p>
              {changed && (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  Cash sales or voids changed after this was closed. Expected is now {fmt(saved.openingFloat + movement)}.
                </p>
              )}
              {canVoid && <button type="button" className={btn.ghost} onClick={() => setRedo(true)}>Count again</button>}
            </>
          ) : (
            <>
              <label className="block text-sm text-admin-text">
                Starting float (cash in the drawer before the first sale)
                <input className={cx(inputCls, "mt-1 h-11 text-right tabular-nums")} inputMode="decimal" placeholder="0.00" value={float} onChange={(e) => setFloat(e.target.value)} />
              </label>
              <label className="block text-sm text-admin-text">
                Cash counted now
                <input className={cx(inputCls, "mt-1 h-11 text-right tabular-nums")} inputMode="decimal" placeholder="0.00" value={counted} onChange={(e) => setCounted(e.target.value)} />
              </label>
              <label className="block text-sm text-admin-text">
                Note (optional)
                <input className={cx(inputCls, "mt-1")} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              {difference != null && openingFloat != null && (
                <p className="text-sm font-bold text-admin-text" aria-live="polite">
                  Expected {fmt(openingFloat + movement)}. {diffText(difference)}.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn.primary}
                  disabled={busy || difference == null}
                  onClick={() => void run(() => closeDay({ day: data.day, openingFloat: openingFloat!, countedCash: cashCounted!, note, redo }), "Day closed.")}
                >
                  {busy ? "Saving…" : "Close day"}
                </button>
                {redo && <button type="button" className={btn.ghost} onClick={() => setRedo(false)}>Keep the saved count</button>}
              </div>
            </>
          )}
        </section>
      </div>

      <section className={cx(cardCls, "overflow-hidden")} aria-label="Sales on this day">
        {data.sales.length === 0 ? (
          <EmptyState title="No sales on this day" />
        ) : (
          <ul className="divide-y divide-admin-text/10">
            {data.sales.map((s: RecentSale) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm text-admin-text">
                <span className="min-w-0 flex-1">
                  #{s.number} · {when(s.createdAt)} · <span className={cx(s.voidReason != null && "line-through opacity-60")}>{s.summary}</span>
                  {s.voidReason != null && <span className="block text-xs text-red-600 dark:text-red-400">Voided: {s.voidReason}</span>}
                </span>
                <span className={cx("tabular-nums font-medium", s.voidReason != null && "line-through opacity-50")}>{fmt(s.total)}</span>
                {canVoid && s.voidReason == null && voiding !== s.id && (
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setVoiding(s.id)}>Void</button>
                )}
                {voiding === s.id && (
                  <VoidForm
                    sale={s}
                    amount={fmt(s.total - s.paidOnline)}
                    busy={busy}
                    onCancel={() => setVoiding(null)}
                    onConfirm={(reason, restock) => void run(() => voidSale({ saleId: s.id, reason, restock }), `Sale #${s.number} voided.`)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {node}
    </div>
  )
}
