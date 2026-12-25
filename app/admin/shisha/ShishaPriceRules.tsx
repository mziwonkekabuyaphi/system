// app/admin/shisha/ShishaPriceRules.tsx
"use client"

/**
 * Happy hour rules editor: "20% off Mon-Thu 14:00-19:00". Lives under the Flavours list for people who
 * can manage Shisha. Prices that customers see (WhatsApp, counter, floor POS, TV) all follow these rules.
 */

import { useCallback, useEffect, useState } from "react"

import { BRAND_BG, BRAND_FOCUS_BORDER, BRAND_ON } from "@/components/admin/brand"
import type { PriceRule } from "@/lib/services/shisha-happy-hour"
import { AdminDialog } from "../AdminDialog"
import {
  archivePriceRule,
  createPriceRule,
  listPriceRules,
  setPriceRuleActive,
  updatePriceRule,
  type PriceRuleInput,
  type PriceRuleResult,
} from "./price-rule-actions"
import type { ShishaFlavour } from "./shisha-types"

const FIELD = `w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none ${BRAND_FOCUS_BORDER}`
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `rounded-md ${BRAND_BG} ${BRAND_ON} px-3 py-1.5 text-sm font-medium hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const BTN_GHOST = "rounded-md px-3 py-1.5 text-sm text-ink-muted hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"

// Monday first reads naturally for a shop; the numbers are what is stored (0 = Sunday).
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function minuteToTime(m: number): string {
  const mm = m >= 1440 ? 0 : m
  return `${String(Math.floor(mm / 60)).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}`
}
function timeToMinute(t: string, isEnd: boolean): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(t)
  if (!match) return null
  const m = Number(match[1]) * 60 + Number(match[2])
  if (m > 1439) return null
  return isEnd && m === 0 ? 1440 : m
}

function daysLabel(days: number[]): string {
  if (days.length === 7) return "Every day"
  const set = new Set(days)
  const ordered = DAY_ORDER.filter((d) => set.has(d))
  // Collapse runs like Mon-Thu.
  const parts: string[] = []
  let i = 0
  while (i < ordered.length) {
    let j = i
    while (j + 1 < ordered.length && DAY_ORDER.indexOf(ordered[j + 1]) === DAY_ORDER.indexOf(ordered[j]) + 1) j++
    parts.push(j - i >= 2 ? `${DAY_SHORT[ordered[i]]}-${DAY_SHORT[ordered[j]]}` : ordered.slice(i, j + 1).map((d) => DAY_SHORT[d]).join(", "))
    i = j + 1
  }
  return parts.join(", ")
}

const pct = (n: number) => (n % 1 === 0 ? n.toFixed(0) : String(n))

export function ShishaPriceRules({
  flavours,
  canManage,
  onChanged,
}: {
  flavours: ShishaFlavour[]
  canManage: boolean
  /** Called after any change so the screen refreshes its prices. */
  onChanged: () => void
}) {
  const [rules, setRules] = useState<PriceRule[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ item: PriceRule | null } | null>(null)

  const load = useCallback(async () => {
    const res = await listPriceRules()
    if (res.ok) {
      setRules(res.rules)
      setError(null)
    } else setError(res.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (fn: () => Promise<PriceRuleResult>): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      const res = await fn()
      if (!res.ok) {
        setError(res.error)
        return false
      }
      await load()
      onChanged()
      return true
    } finally {
      setBusy(false)
    }
  }

  const nameOf = (r: PriceRule): string => {
    if (!r.productIds) return "All flavours"
    const names = r.productIds.map((id) => flavours.find((f) => f.id === id)?.name).filter(Boolean) as string[]
    return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} +${names.length - 3} more`
  }

  return (
    <section className="space-y-3 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-[family-name:var(--font-admin-serif)] text-lg text-ink">Happy hour</h3>
          <p className="text-xs text-ink-muted">
            Take a percentage off the session price on chosen days and times. Refills keep their normal price. If two happy hours
            overlap, the bigger discount applies.
          </p>
        </div>
        {canManage && (
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setEditing({ item: null })}>
            Add happy hour
          </button>
        )}
      </div>
      {error && <p className="rounded-md bg-accent/10 px-3 py-2 text-sm text-accent">{error}</p>}
      {rules === null ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : rules.length === 0 ? (
        <p className="rounded-lg border border-line bg-card px-4 py-6 text-center text-sm text-ink-muted">
          No happy hours yet.{canManage ? " Add one, for example 20% off Monday to Thursday, 14:00 to 19:00." : ""}
        </p>
      ) : (
        <ul className="space-y-2">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">
                  {r.name} · {pct(r.percentOff)}% off
                </p>
                <p className="text-xs tabular-nums text-ink-muted">
                  {daysLabel(r.days)} · {minuteToTime(r.startMinute)}-{minuteToTime(r.endMinute)}
                  {r.endMinute <= r.startMinute ? " (next day)" : ""} · {nameOf(r)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${r.isActive ? "bg-success/10 text-success" : "bg-tint text-ink-muted"}`}
                >
                  {r.isActive ? "On" : "Paused"}
                </span>
                {canManage && (
                  <>
                    <button type="button" className={BTN} disabled={busy} onClick={() => void run(() => setPriceRuleActive(r.id, !r.isActive))}>
                      {r.isActive ? "Pause" : "Turn on"}
                    </button>
                    <button type="button" className={BTN} disabled={busy} onClick={() => setEditing({ item: r })}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className={BTN_GHOST}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Remove "${r.name}"? Past sessions keep the discount they were given.`)) void run(() => archivePriceRule(r.id))
                      }}
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AdminDialog open={editing !== null} title={editing?.item ? "Edit happy hour" : "Add happy hour"} onClose={() => !busy && setEditing(null)}>
        {editing && (
          <RuleForm
            key={editing.item?.id ?? "new"}
            initial={editing.item}
            flavours={flavours}
            busy={busy}
            onCancel={() => setEditing(null)}
            onSubmit={async (input) => {
              const item = editing.item
              const ok = await run(() => (item ? updatePriceRule(item.id, input) : createPriceRule(input)))
              if (ok) setEditing(null)
            }}
          />
        )}
      </AdminDialog>
    </section>
  )
}

function RuleForm({
  initial,
  flavours,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: PriceRule | null
  flavours: ShishaFlavour[]
  busy: boolean
  onCancel: () => void
  onSubmit: (input: PriceRuleInput) => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? "Happy hour")
  const [days, setDays] = useState<number[]>(initial?.days ?? [1, 2, 3, 4])
  const [start, setStart] = useState(minuteToTime(initial?.startMinute ?? 14 * 60))
  const [end, setEnd] = useState(minuteToTime(initial?.endMinute ?? 19 * 60))
  const [percent, setPercent] = useState(initial ? String(initial.percentOff) : "20")
  const [allFlavours, setAllFlavours] = useState(!initial?.productIds)
  const [picked, setPicked] = useState<string[]>(initial?.productIds ?? [])
  const [error, setError] = useState<string | null>(null)

  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))
  const togglePick = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))

  const submit = () => {
    const startMinute = timeToMinute(start, false)
    const endMinute = timeToMinute(end, true)
    const percentOff = percent.trim() === "" ? NaN : Number(percent)
    if (!name.trim()) return setError("Give the happy hour a name.")
    if (days.length === 0) return setError("Pick at least one day.")
    if (startMinute === null || endMinute === null) return setError("Enter the start and end time.")
    if (startMinute === endMinute) return setError("Start and end time can't be the same.")
    if (!Number.isFinite(percentOff) || percentOff <= 0 || percentOff > 100) return setError("Discount must be more than 0% and at most 100%.")
    if (!allFlavours && picked.length === 0) return setError("Pick at least one flavour, or choose all flavours.")
    setError(null)
    void onSubmit({
      name,
      days,
      startMinute,
      endMinute,
      percentOff,
      productIds: allFlavours ? null : picked,
      isActive: initial?.isActive ?? true,
    })
  }

  const overnight = (() => {
    const a = timeToMinute(start, false)
    const b = timeToMinute(end, true)
    return a !== null && b !== null && b <= a
  })()

  return (
    <div className="space-y-4">
      <label className="block space-y-1 text-sm">
        <span className="text-ink-muted">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={FIELD} autoFocus />
      </label>
      <div className="space-y-1 text-sm">
        <span className="text-ink-muted">Days it starts on</span>
        <div className="flex flex-wrap gap-2">
          {DAY_ORDER.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggleDay(d)}
              aria-pressed={days.includes(d)}
              className={`rounded-full border px-3 py-1 text-sm ${days.includes(d) ? `${BRAND_BG} ${BRAND_ON} border-transparent` : "border-line-strong bg-card text-ink"}`}
            >
              {DAY_SHORT[d]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-sm">
          <span className="text-ink-muted">From</span>
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={FIELD} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-ink-muted">Until</span>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={FIELD} />
        </label>
      </div>
      {overnight && <p className="text-xs text-ink-muted">This runs past midnight. It belongs to the day it starts on.</p>}
      <label className="block space-y-1 text-sm">
        <span className="text-ink-muted">Discount (% off the session price)</span>
        <input value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="decimal" placeholder="20" className={FIELD} />
      </label>
      <div className="space-y-2 text-sm">
        <span className="text-ink-muted">Applies to</span>
        <div className="flex gap-4">
          <label className="flex items-center gap-2">
            <input type="radio" checked={allFlavours} onChange={() => setAllFlavours(true)} /> All flavours
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={!allFlavours} onChange={() => setAllFlavours(false)} /> Only chosen flavours
          </label>
        </div>
        {!allFlavours && (
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-md border border-line p-2">
            {flavours.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => togglePick(f.id)}
                aria-pressed={picked.includes(f.id)}
                className={`rounded-full border px-3 py-1 text-xs ${picked.includes(f.id) ? `${BRAND_BG} ${BRAND_ON} border-transparent` : "border-line-strong bg-card text-ink"}`}
              >
                {f.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-accent">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={BTN}>
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={busy} className={BTN_PRIMARY}>
          {busy ? "Saving…" : "Save happy hour"}
        </button>
      </div>
    </div>
  )
}
