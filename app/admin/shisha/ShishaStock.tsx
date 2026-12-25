// app/admin/shisha/ShishaStock.tsx
"use client"

/**
 * Flavour stock pieces used by the Flavours screen: the stock fields inside the add/edit form, the
 * Restock / Count dialog, and the little stock badge. Stock is kept in GRAMS; tins are just a way to
 * type them (tins x tin size).
 */

import { useState } from "react"

import { BRAND_BG, BRAND_FOCUS_BORDER, BRAND_ON } from "@/components/admin/brand"
import type { FlavourStockInput } from "./actions"
import { flavourStockState, formatGrams, type ShishaFlavour } from "./shisha-types"

const FIELD = `w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none ${BRAND_FOCUS_BORDER}`
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `rounded-md ${BRAND_BG} ${BRAND_ON} px-3 py-1.5 text-sm font-medium hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`

// ---- badge ------------------------------------------------------------------

export function StockBadge({ flavour }: { flavour: ShishaFlavour }) {
  const state = flavourStockState(flavour)
  if (state === "untracked") return null
  const style = state === "ok" ? "bg-success/10 text-success" : state === "low" ? "bg-warning/15 text-warning" : "bg-accent/10 text-accent"
  const text = state === "out" ? "Sold out" : `${formatGrams(flavour.stockGrams)} left${state === "low" ? " · low" : ""}`
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{text}</span>
}

/** "3 flavours running low" strip above the list. */
export function LowStockNotice({ flavours }: { flavours: ShishaFlavour[] }) {
  const live = flavours.filter((f) => f.trackStock)
  const out = live.filter((f) => flavourStockState(f) === "out")
  const low = live.filter((f) => flavourStockState(f) === "low")
  if (out.length === 0 && low.length === 0) return null
  const names = (list: ShishaFlavour[]) => list.map((f) => f.name).join(", ")
  return (
    <div className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-ink" role="status">
      {out.length > 0 && (
        <p>
          <strong>Sold out:</strong> {names(out)}
        </p>
      )}
      {low.length > 0 && (
        <p>
          <strong>Running low:</strong> {low.map((f) => `${f.name} (${formatGrams(f.stockGrams)})`).join(", ")}
        </p>
      )}
    </div>
  )
}

// ---- form fields --------------------------------------------------------------

export interface StockForm {
  track: boolean
  gramsPerSession: string
  tinGrams: string
  costPerTin: string
  low: string
  starting: string
}

export function stockFormFrom(initial: ShishaFlavour | null): StockForm {
  return {
    track: initial?.trackStock ?? false,
    gramsPerSession: String(initial?.gramsPerSession ?? 20),
    tinGrams: initial?.tinGrams ? String(initial.tinGrams) : "250",
    costPerTin: initial?.costPerTin != null ? String(initial.costPerTin) : "",
    low: String(initial?.lowStockGrams ?? 200),
    starting: "",
  }
}

const num = (s: string): number => (s.trim() === "" ? NaN : Number(s))

/** Turns the form into the server input, or an error message to show. */
export function stockFormToInput(f: StockForm, isNew: boolean): { ok: true; input: FlavourStockInput } | { ok: false; error: string } {
  if (!f.track) return { ok: true, input: { trackStock: false } }
  const perSession = num(f.gramsPerSession)
  if (!Number.isFinite(perSession) || perSession <= 0 || perSession > 1000) return { ok: false, error: "Grams per session must be more than 0." }
  const low = num(f.low)
  if (!Number.isFinite(low) || low < 0) return { ok: false, error: "Low-stock warning must be 0 or more." }
  const tin = f.tinGrams.trim() === "" ? null : num(f.tinGrams)
  if (tin !== null && (!Number.isFinite(tin) || tin <= 0)) return { ok: false, error: "Tin size must be more than 0 grams." }
  const cost = f.costPerTin.trim() === "" ? null : num(f.costPerTin)
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return { ok: false, error: "Cost per tin must be 0 or more." }
  const input: FlavourStockInput = { trackStock: true, gramsPerSession: perSession, lowStockGrams: low, tinGrams: tin, costPerTin: cost }
  if (isNew) {
    const start = f.starting.trim() === "" ? 0 : num(f.starting)
    if (!Number.isFinite(start) || start < 0) return { ok: false, error: "Starting stock must be 0 or more grams." }
    input.startingGrams = start
  }
  return { ok: true, input }
}

export function StockFields({ value, onChange, isNew }: { value: StockForm; onChange: (v: StockForm) => void; isNew: boolean }) {
  const set = (patch: Partial<StockForm>) => onChange({ ...value, ...patch })
  return (
    <fieldset className="space-y-3 rounded-lg border border-line p-3">
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" checked={value.track} onChange={(e) => set({ track: e.target.checked })} className="mt-1" />
        <span>
          Track tobacco stock for this flavour
          <span className="block text-xs text-ink-muted">
            Each session takes its grams off the shelf. At zero the flavour flips to Sold out by itself, and you get profit figures.
          </span>
        </span>
      </label>
      {value.track && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">Grams per session</span>
            <input value={value.gramsPerSession} onChange={(e) => set({ gramsPerSession: e.target.value })} inputMode="decimal" className={FIELD} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">Low-stock warning (g)</span>
            <input value={value.low} onChange={(e) => set({ low: e.target.value })} inputMode="decimal" className={FIELD} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">Tin size (g)</span>
            <input value={value.tinGrams} onChange={(e) => set({ tinGrams: e.target.value })} inputMode="decimal" className={FIELD} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">Cost per tin</span>
            <input value={value.costPerTin} onChange={(e) => set({ costPerTin: e.target.value })} inputMode="decimal" placeholder="e.g. 180" className={FIELD} />
          </label>
          {isNew && (
            <label className="col-span-2 block space-y-1 text-sm">
              <span className="text-ink-muted">Grams on the shelf now</span>
              <input value={value.starting} onChange={(e) => set({ starting: e.target.value })} inputMode="decimal" placeholder="0" className={FIELD} />
            </label>
          )}
          <p className="col-span-2 text-xs text-ink-muted">Fill in tin size and cost to see profit per flavour. You can restock from the flavour list.</p>
        </div>
      )}
    </fieldset>
  )
}

// ---- restock / count dialog -------------------------------------------------------

export function RestockForm({
  flavour,
  busy,
  onCancel,
  onSubmit,
}: {
  flavour: ShishaFlavour
  busy: boolean
  onCancel: () => void
  onSubmit: (input: { mode: "restock" | "count"; grams: number; costPerTin: number | null }) => Promise<void>
}) {
  const [mode, setMode] = useState<"restock" | "count">("restock")
  const [tins, setTins] = useState("1")
  const [grams, setGrams] = useState("")
  const [cost, setCost] = useState(flavour.costPerTin != null ? String(flavour.costPerTin) : "")
  const [error, setError] = useState<string | null>(null)

  const tinSize = flavour.tinGrams ?? 0
  const addGrams = grams.trim() !== "" ? num(grams) : tinSize > 0 ? num(tins) * tinSize : NaN

  const submit = () => {
    if (mode === "restock") {
      if (!Number.isFinite(addGrams) || addGrams <= 0) return setError(tinSize > 0 ? "Enter how many tins (or grams) you are adding." : "Enter the grams you are adding.")
      const c = cost.trim() === "" ? null : num(cost)
      if (c !== null && (!Number.isFinite(c) || c < 0)) return setError("Cost per tin must be 0 or more.")
      setError(null)
      void onSubmit({ mode, grams: addGrams, costPerTin: c })
    } else {
      const g = num(grams)
      if (!Number.isFinite(g) || g < 0) return setError("Enter the grams on the shelf (0 or more).")
      setError(null)
      void onSubmit({ mode, grams: g, costPerTin: null })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        {flavour.name} · now {formatGrams(flavour.stockGrams)} on the shelf
      </p>
      <div className="flex gap-2">
        {(["restock", "count"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m)
              setError(null)
            }}
            aria-pressed={mode === m}
            className={`rounded-full border px-3 py-1 text-sm ${mode === m ? `${BRAND_BG} ${BRAND_ON} border-transparent` : "border-line-strong bg-card text-ink"}`}
          >
            {m === "restock" ? "Add stock" : "Stock count"}
          </button>
        ))}
      </div>
      {mode === "restock" ? (
        <>
          {tinSize > 0 && (
            <label className="block space-y-1 text-sm">
              <span className="text-ink-muted">Tins added ({tinSize} g each)</span>
              <input value={tins} onChange={(e) => { setTins(e.target.value); setGrams("") }} inputMode="decimal" className={FIELD} autoFocus />
            </label>
          )}
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">{tinSize > 0 ? "…or type grams instead" : "Grams added"}</span>
            <input value={grams} onChange={(e) => setGrams(e.target.value)} inputMode="decimal" className={FIELD} autoFocus={tinSize <= 0} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-ink-muted">Cost per tin (this delivery)</span>
            <input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" placeholder="same as before" className={FIELD} />
          </label>
          {Number.isFinite(addGrams) && addGrams > 0 && (
            <p className="text-xs text-ink-muted">New total: {formatGrams(flavour.stockGrams + addGrams)}</p>
          )}
        </>
      ) : (
        <label className="block space-y-1 text-sm">
          <span className="text-ink-muted">Grams actually on the shelf</span>
          <input value={grams} onChange={(e) => setGrams(e.target.value)} inputMode="decimal" className={FIELD} autoFocus />
          <span className="block text-xs text-ink-muted">Use this after weighing what is left. The difference is recorded as an adjustment.</span>
        </label>
      )}
      {error && <p className="text-sm text-accent">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={BTN}>
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={busy} className={BTN_PRIMARY}>
          {busy ? "Saving…" : mode === "restock" ? "Add stock" : "Save count"}
        </button>
      </div>
    </div>
  )
}
