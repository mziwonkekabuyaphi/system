// app/admin/shisha/CoalControl.tsx
//
// The "Coal" button for the Shisha tab plus its right-hand panel: coal stock,
// usage (today / 7 days / 30 days), cost, settings and recent activity. Loads its
// own data when opened, so ShishaManager needs no new props. Shown to people with
// shisha.manage only (the server actions check this again).
"use client"

import { BRAND_BG, BRAND_FOCUS_BORDER, BRAND_ON } from "@/components/admin/brand"
import { SettingsSwitch } from "@/components/admin/SettingsSwitch"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { addCoalStock, loadCoal, loadCoalStockStatus, saveCoalSettings, setCoalStockCount } from "./coal-actions"
import {
  COAL_KIND_LABEL,
  COAL_NOTE_MAX,
  DEFAULT_COAL_SETTINGS,
  EMPTY_COAL_SUMMARY,
  coalStockState,
  type CoalEntry,
  type CoalSettings,
  type CoalSummary,
} from "./coal-types"

type Message = { kind: "success" | "error"; text: string }

const FIELD = `w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none ${BRAND_FOCUS_BORDER} disabled:bg-tint`
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `rounded-md ${BRAND_BG} ${BRAND_ON} px-3 py-1.5 text-sm font-medium hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

function whenText(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
}

const intOrNaN = (raw: string): number => (raw.trim() === "" ? Number.NaN : Number(raw))
const shown = (n: number): string | number => (Number.isNaN(n) ? "" : n)

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
    </label>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-line bg-card px-3 py-2.5">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-ink">{value}</p>
      {sub && <p className="text-xs text-ink-muted">{sub}</p>}
    </div>
  )
}

// ---- the button (with a low-stock dot) + panel --------------------------------

export function CoalControl() {
  const [open, setOpen] = useState(false)
  const [warn, setWarn] = useState<"low" | "out" | null>(null)

  const refreshBadge = useCallback(async () => {
    try {
      const res = await loadCoalStockStatus()
      if (!res.ok || !res.enabled) return setWarn(null)
      const state = coalStockState(res.stock, res.threshold)
      setWarn(state === "ok" ? null : state)
    } catch {
      setWarn(null)
    }
  }, [])

  useEffect(() => {
    void refreshBadge()
  }, [refreshBadge])

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${BTN} inline-flex items-center gap-2`}>
        Coal
        {warn && (
          <span
            className={`inline-block h-2 w-2 rounded-full ${warn === "out" ? "bg-danger" : "bg-accent"}`}
            title={warn === "out" ? "Out of coals" : "Coals running low"}
          />
        )}
      </button>
      <CoalDrawer
        open={open}
        onClose={() => {
          setOpen(false)
          void refreshBadge()
        }}
      />
    </>
  )
}

function CoalDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mounted, setMounted] = useState(open)
  const [shownPanel, setShownPanel] = useState(false)
  const panelRef = useRef<HTMLElement>(null)

  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [summary, setSummary] = useState<CoalSummary>(EMPTY_COAL_SUMMARY)
  const [entries, setEntries] = useState<CoalEntry[]>([])
  const [currency, setCurrency] = useState("ZAR")
  const [loaded, setLoaded] = useState(false)

  const [baseline, setBaseline] = useState<CoalSettings>(DEFAULT_COAL_SETTINGS)
  const [draft, setDraft] = useState<CoalSettings>(DEFAULT_COAL_SETTINGS)
  // Text while typing, so "" and "2." don't fight the number inputs.
  const [costText, setCostText] = useState("")
  const [perSession, setPerSession] = useState<number>(3)
  const [perRefill, setPerRefill] = useState<number>(3)
  const [threshold, setThreshold] = useState<number>(30)

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  // stock forms
  const [addQty, setAddQty] = useState("")
  const [boxes, setBoxes] = useState("")
  const [perBox, setPerBox] = useState("")
  const [addNote, setAddNote] = useState("")
  const [counted, setCounted] = useState("")

  useEffect(() => {
    if (open) {
      setMounted(true)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShownPanel(true)))
      return () => cancelAnimationFrame(id)
    }
    setShownPanel(false)
    const t = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(t)
  }, [open])

  const applySettings = useCallback((s: CoalSettings) => {
    setBaseline(s)
    setDraft(s)
    setCostText(s.unitCost === null ? "" : String(s.unitCost))
    setPerSession(s.coalsPerSession)
    setPerRefill(s.coalsPerRefill)
    setThreshold(s.lowStockThreshold)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await loadCoal()
      if (res.ok) {
        setSummary(res.summary)
        setEntries(res.entries)
        setCurrency(res.currency)
        applySettings(res.settings)
        setLoaded(true)
      } else {
        setLoadError(res.error)
      }
    } catch {
      setLoadError("Couldn't reach the server.")
    } finally {
      setLoading(false)
    }
  }, [applySettings])

  useEffect(() => {
    if (!open) return
    setMessage(null)
    void load()
  }, [open, load])

  // The settings being edited, as the server will receive them.
  const costValue = costText.trim() === "" ? null : Number(costText)
  const current: CoalSettings = useMemo(
    () => ({ ...draft, coalsPerSession: perSession, coalsPerRefill: perRefill, lowStockThreshold: threshold, unitCost: costValue }),
    [draft, perSession, perRefill, threshold, costValue],
  )
  const intOk = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max
  const settingsInvalid =
    !intOk(perSession, 50) ||
    !intOk(perRefill, 50) ||
    !intOk(threshold, 100_000) ||
    (costValue !== null && (!Number.isFinite(costValue) || costValue < 0 || costValue > 10_000))
  const dirty = JSON.stringify(current) !== JSON.stringify(baseline)

  const requestClose = useCallback(() => {
    if (saving) return
    if (dirty && !window.confirm("Discard your unsaved changes?")) return
    onClose()
  }, [dirty, saving, onClose])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && requestClose()
    document.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    panelRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [open, requestClose])

  async function saveSettings() {
    if (!dirty || saving || settingsInvalid) return
    setSaving(true)
    setMessage(null)
    try {
      const res = await saveCoalSettings(current)
      if (res.ok) {
        setBaseline(current)
        setDraft(current)
        setMessage({ kind: "success", text: "Saved. It applies to sessions and refills from now on." })
      } else {
        setMessage({ kind: "error", text: res.error })
      }
    } catch {
      setMessage({ kind: "error", text: "Something went wrong reaching the server. Please try again." })
    } finally {
      setSaving(false)
    }
  }

  async function runStock(action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string, reset: () => void) {
    if (saving) return
    setSaving(true)
    setMessage(null)
    try {
      const res = await action()
      if (res.ok) {
        reset()
        setMessage({ kind: "success", text: done })
        const fresh = await loadCoal()
        if (fresh.ok) {
          setSummary(fresh.summary)
          setEntries(fresh.entries)
        }
      } else {
        setMessage({ kind: "error", text: res.error })
      }
    } catch {
      setMessage({ kind: "error", text: "Something went wrong reaching the server. Please try again." })
    } finally {
      setSaving(false)
    }
  }

  const boxesTotal = Number(boxes) * Number(perBox)
  const boxesValid = Number.isInteger(Number(boxes)) && Number(boxes) > 0 && Number.isInteger(Number(perBox)) && Number(perBox) > 0
  const addQtyNum = addQty.trim() === "" ? (boxesValid ? boxesTotal : Number.NaN) : Number(addQty)
  const addValid = Number.isInteger(addQtyNum) && addQtyNum >= 1 && addQtyNum <= 100_000
  const countedNum = Number(counted)
  const countedValid = counted.trim() !== "" && Number.isInteger(countedNum) && countedNum >= 0 && countedNum <= 1_000_000

  const state = coalStockState(summary.stock, baseline.lowStockThreshold)
  const stateText = !baseline.trackingEnabled ? "Tracking is off" : state === "out" ? "Out of coals" : state === "low" ? "Running low" : "In stock"
  const stateClass =
    !baseline.trackingEnabled || state === "ok" ? "bg-tint text-ink-muted" : state === "out" ? "bg-danger text-on-color" : "bg-accent text-on-color"
  const showCost = baseline.unitCost !== null
  const perSessionCost = summary.sessions30d > 0 && showCost ? summary.cost30d / summary.sessions30d : null

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <div
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 motion-reduce:transition-none ${shownPanel ? "opacity-100" : "opacity-0"}`}
        onClick={requestClose}
      />

      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shisha-coal-title"
        className={`absolute right-0 top-0 flex h-full w-full max-w-[560px] flex-col bg-panel shadow-2xl outline-none transition-transform duration-200 ease-out motion-reduce:transition-none ${
          shownPanel ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="shisha-coal-title" className="font-[family-name:var(--font-admin-serif)] text-lg text-ink">
              Coal
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">Stock, usage and cost of the coals you burn.</p>
          </div>
          <button type="button" onClick={requestClose} aria-label="Close" className="rounded-md px-2 py-1 text-lg leading-none text-ink-muted hover:bg-tint">
            ×
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {!loaded ? (
            loadError ? (
              <div className="space-y-3 rounded-lg border border-line bg-card px-4 py-6 text-center">
                <p className="text-sm text-accent">{loadError}</p>
                <button type="button" onClick={() => void load()} className={BTN}>
                  Try again
                </button>
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-ink-muted">{loading ? "Loading…" : ""}</p>
            )
          ) : (
            <>
              <Group title="Stock">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3">
                  <div>
                    <p className="text-3xl font-semibold text-ink">{summary.stock}</p>
                    <p className="text-xs text-ink-muted">coals on hand</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${stateClass}`}>{stateText}</span>
                </div>
                {baseline.trackingEnabled && summary.stock < 0 && (
                  <p className="text-xs text-accent">
                    Stock is below zero because coals were used before any were added. Add your stock, or enter a count below.
                  </p>
                )}

                <div className="space-y-3 rounded-lg border border-line bg-card px-4 py-3">
                  <p className="text-sm font-medium text-ink">Add stock</p>
                  <Field label="Coals received">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      className={FIELD}
                      value={addQty}
                      onChange={(e) => setAddQty(e.target.value)}
                      placeholder="e.g. 240"
                      disabled={saving}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Or boxes" hint={boxesValid ? `= ${boxesTotal} coals` : undefined}>
                      <input type="number" inputMode="numeric" min={1} className={FIELD} value={boxes} onChange={(e) => setBoxes(e.target.value)} disabled={saving || addQty.trim() !== ""} />
                    </Field>
                    <Field label="Coals per box">
                      <input type="number" inputMode="numeric" min={1} className={FIELD} value={perBox} onChange={(e) => setPerBox(e.target.value)} disabled={saving || addQty.trim() !== ""} />
                    </Field>
                  </div>
                  <Field label="Note (optional)">
                    <input className={FIELD} value={addNote} onChange={(e) => setAddNote(e.target.value)} maxLength={COAL_NOTE_MAX} placeholder="e.g. Delivery from supplier" disabled={saving} />
                  </Field>
                  <button
                    type="button"
                    className={BTN_PRIMARY}
                    disabled={saving || !addValid}
                    onClick={() =>
                      void runStock(
                        () => addCoalStock({ quantity: addQtyNum, note: addNote }),
                        `Added ${addQtyNum} coals.`,
                        () => {
                          setAddQty("")
                          setBoxes("")
                          setPerBox("")
                          setAddNote("")
                        },
                      )
                    }
                  >
                    Add to stock
                  </button>
                </div>

                <div className="space-y-3 rounded-lg border border-line bg-card px-4 py-3">
                  <p className="text-sm font-medium text-ink">Count the shelf</p>
                  <Field label="Coals counted" hint="Sets the stock to what you actually have. The difference is logged as a correction.">
                    <input type="number" inputMode="numeric" min={0} className={FIELD} value={counted} onChange={(e) => setCounted(e.target.value)} disabled={saving} />
                  </Field>
                  <button
                    type="button"
                    className={BTN}
                    disabled={saving || !countedValid}
                    onClick={() => void runStock(() => setCoalStockCount({ counted: countedNum }), `Stock set to ${countedNum}.`, () => setCounted(""))}
                  >
                    Set stock
                  </button>
                </div>
              </Group>

              <Group title="Usage" hint="Every session start and every refill is counted automatically.">
                <div className="grid grid-cols-3 gap-3">
                  <Stat label="Today" value={`${summary.usedToday}`} sub={showCost ? money(summary.costToday, currency) : "coals"} />
                  <Stat label="Last 7 days" value={`${summary.used7d}`} sub={showCost ? money(summary.cost7d, currency) : "coals"} />
                  <Stat label="Last 30 days" value={`${summary.used30d}`} sub={showCost ? money(summary.cost30d, currency) : "coals"} />
                </div>
                <p className="text-xs text-ink-muted">
                  Last 30 days: {summary.sessions30d} {summary.sessions30d === 1 ? "session" : "sessions"} and {summary.refills30d}{" "}
                  {summary.refills30d === 1 ? "refill" : "refills"}.
                  {perSessionCost !== null && ` About ${money(perSessionCost, currency)} of coal per session, refills included.`}
                  {!showCost && " Set a cost per coal below to see what they cost."}
                </p>
              </Group>

              <Group title="Settings" hint="Changes apply from now on. Past usage keeps the numbers it was recorded with.">
                <div className="rounded-lg border border-line bg-card px-4">
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">Track coals</p>
                      <p className="mt-0.5 text-xs text-ink-muted">Turn off to stop counting coals for new sessions and refills.</p>
                    </div>
                    <div className="mt-0.5">
                      <SettingsSwitch checked={draft.trackingEnabled} disabled={saving} onChange={(v) => setDraft((d) => ({ ...d, trackingEnabled: v }))} label="Track coals" />
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Coals per session" hint={!intOk(perSession, 50) ? "Whole number, 0 to 50." : undefined}>
                    <input type="number" inputMode="numeric" min={0} max={50} className={FIELD} value={shown(perSession)} onChange={(e) => setPerSession(intOrNaN(e.target.value))} disabled={saving || !draft.trackingEnabled} />
                  </Field>
                  <Field label="Coals per refill" hint={!intOk(perRefill, 50) ? "Whole number, 0 to 50." : undefined}>
                    <input type="number" inputMode="numeric" min={0} max={50} className={FIELD} value={shown(perRefill)} onChange={(e) => setPerRefill(intOrNaN(e.target.value))} disabled={saving || !draft.trackingEnabled} />
                  </Field>
                  <Field label={`Cost per coal (${currency})`} hint="Leave empty if you don't want costs shown.">
                    <input type="number" inputMode="decimal" min={0} step="0.01" className={FIELD} value={costText} onChange={(e) => setCostText(e.target.value)} disabled={saving} placeholder="e.g. 1.50" />
                  </Field>
                  <Field label="Warn me at or below" hint={!intOk(threshold, 100_000) ? "Whole number." : "Coals left before the low-stock warning."}>
                    <input type="number" inputMode="numeric" min={0} className={FIELD} value={shown(threshold)} onChange={(e) => setThreshold(intOrNaN(e.target.value))} disabled={saving} />
                  </Field>
                </div>
                <button type="button" className={BTN_PRIMARY} disabled={!dirty || saving || settingsInvalid} onClick={() => void saveSettings()}>
                  {saving ? "Saving…" : "Save settings"}
                </button>
              </Group>

              <Group title="Recent activity">
                {entries.length === 0 ? (
                  <p className="rounded-lg border border-line bg-card px-4 py-6 text-center text-sm text-ink-muted">
                    Nothing yet. The next session or refill will show up here.
                  </p>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                    {entries.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="text-ink">{COAL_KIND_LABEL[e.kind]}</p>
                          <p className="truncate text-xs text-ink-muted">
                            {whenText(e.occurredAt)}
                            {e.note ? ` · ${e.note}` : ""}
                            {e.unitCost !== null && e.quantity < 0 ? ` · ${money(-e.quantity * e.unitCost, currency)}` : ""}
                          </p>
                        </div>
                        <span className={`shrink-0 font-semibold tabular-nums ${e.quantity < 0 ? "text-ink" : "text-success"}`}>
                          {e.quantity > 0 ? `+${e.quantity}` : e.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Group>
            </>
          )}
        </div>

        {message && (
          <div className="border-t border-line px-5 py-3" role="status">
            <p className={`text-sm ${message.kind === "success" ? "text-success" : "text-accent"}`}>{message.text}</p>
          </div>
        )}
      </aside>
    </div>
  )
}
