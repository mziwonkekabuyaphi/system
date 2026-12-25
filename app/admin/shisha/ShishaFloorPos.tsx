// app/admin/shisha/ShishaFloorPos.tsx
//
// Shisha mobile POS ("runner" layout): one scrolling list for floor staff on a phone or tablet,
// sorted by what needs them next (time's up, refill soon), then what is waiting at the counter,
// then what is simply running. Each row has a ring timer and one big action. New orders open a
// full-screen flow: table, flavour, then a bottom bar with the total, payment taken at the table
// and Send.
//
// It does NOT start anything itself: every tap files a request that lands in the counter's Requests
// list, where one person approves it. It owns no data and calls no server action itself:
// ShishaManager passes the snapshot and the handlers (submitFloorOrder / submitFloorRefill /
// submitFloorEnd in ./actions.ts). Needs shisha.operate and the "Shisha mobile POS" add-on.
//
// Two layouts from one set of parts: on a phone the order flow is a full-screen sheet and a table opens
// as a bottom sheet; on a tablet in landscape (lg and up) the list sits on the left and the order /
// table panel stays on the right, so nothing ever covers the floor.
"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import {
  PAYMENT_METHODS,
  deriveDisplayStatus,
  liveRemainingSeconds,
  paymentMethodLabel,
  signedRemainingSeconds,
  type ShishaDisplayStatus,
  type ShishaFloorRecent,
  type ShishaSession,
  type ShishaSnapshot,
} from "./shisha-types"

export interface FloorOrderInput {
  productId: string
  /** "" = no station (only possible when the shop doesn't require one) */
  locationId: string
  customerPhone: string
  /** Method taken at the table, or "" = the counter collects. */
  paymentMethod: string
  /** One id per tap, so a retry after a dropped connection can't file the order twice. */
  clientRef: string
}

type Notice = { kind: "success" | "error" | "warning"; text: string }

// --------------------------------------------------------------------------
// Look (admin tokens, so it follows the cream / dark theme; accent = Box Office accent)
// --------------------------------------------------------------------------
const ACCENT_BG =
  "bg-[var(--sb-accent,var(--color-admin-accent))] text-[color:var(--sb-on-accent,var(--color-admin-on-accent))]"
const ACCENT_BORDER = "border-[color:var(--sb-accent,var(--color-admin-accent))]"
const ACCENT_FOCUS_BORDER = "focus:border-[color:var(--sb-accent,var(--color-admin-accent))]"

const FIELD = `h-12 w-full rounded-xl border border-line-strong bg-card px-3 text-base text-ink outline-none ${ACCENT_FOCUS_BORDER}`
const BTN =
  "min-h-[48px] rounded-xl border border-line-strong bg-card px-4 text-sm font-semibold text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `min-h-[48px] rounded-xl ${ACCENT_BG} px-4 text-sm font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const BTN_BIG = `min-h-[60px] w-full rounded-2xl ${ACCENT_BG} px-5 text-lg font-bold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const CHIP =
  "min-h-[48px] rounded-full border px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40"
const CHIP_OFF = "border-line-strong bg-card text-ink hover:bg-tint"
const CHIP_ON = "border-ink bg-ink text-canvas"
const LABEL = "text-xs font-semibold uppercase tracking-wider text-ink-muted"
const HEADING = "font-[family-name:var(--font-admin-serif)] text-ink"

const STATUS_LABEL: Record<ShishaDisplayStatus, string> = {
  active: "Running",
  refill: "Refill soon",
  paused: "Paused",
  expired: "Time's up",
}
const STATUS_BADGE: Record<ShishaDisplayStatus, string> = {
  active: "bg-success/10 text-success",
  refill: "bg-warn/10 text-warn",
  paused: "bg-ink/[0.07] text-ink-soft",
  expired: "bg-accent/10 text-accent",
}
const RING_COLOR: Record<ShishaDisplayStatus, string> = {
  active: "text-success",
  refill: "text-warn",
  expired: "text-accent",
  paused: "text-ink-muted",
}
/** Status is never colour-only: every row also says it in words, and "time's up" has a dashed border. */
const ROW_LOOK: Record<ShishaDisplayStatus, string> = {
  active: "border border-line bg-card",
  refill: "border-2 border-warn bg-card",
  expired: "border-2 border-dashed border-accent bg-accent/[0.08]",
  paused: "border border-line bg-tint-2",
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

function formatCountdown(totalSeconds: number): string {
  const s = Math.max(totalSeconds, 0)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, "0")
  const ss = String(sec).padStart(2, "0")
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

function newRef(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  }
}

function minutesAgo(iso: string, now: number): string {
  const m = Math.max(Math.floor((now - new Date(iso).getTime()) / 60_000), 0)
  return m < 1 ? "just now" : `${m}m ago`
}

const RING_C = 2 * Math.PI * 22

/** Round timer: the arc is the share of coal time left. */
function Ring({ pct, label, className }: { pct: number; label: string; className: string }) {
  const dash = (Math.min(100, Math.max(0, pct)) / 100) * RING_C
  return (
    <div className={`relative h-14 w-14 shrink-0 ${className}`} aria-hidden>
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90">
        <circle cx="26" cy="26" r="22" fill="none" strokeWidth="5" className="stroke-tint-3" />
        <circle
          cx="26"
          cy="26"
          r="22"
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          stroke="currentColor"
          strokeDasharray={`${dash} ${RING_C}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums text-ink">
        {label}
      </span>
    </div>
  )
}

function SectionTitle({ children, count }: { children: string; count?: number }) {
  return (
    <h3 className={`${LABEL} mb-2 mt-6 px-1`}>
      {children}
      {count !== undefined && <span className="ml-1.5 font-medium normal-case tracking-normal">({count})</span>}
    </h3>
  )
}

/** "Paid at the table by": Cash / Card / EFT, or "Not yet" (value "") = the counter collects. */
function PaymentChips({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const options = [{ value: "", label: "Not yet" }, ...PAYMENT_METHODS]
  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="Paid at the table by">
      {options.map((m) => (
        <button
          key={m.value || "none"}
          type="button"
          disabled={disabled}
          aria-pressed={value === m.value}
          onClick={() => onChange(m.value)}
          className={`${CHIP} !px-0 ${value === m.value ? CHIP_ON : CHIP_OFF}`}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

type Panel = { kind: "order" } | { kind: "session"; id: string }

// --------------------------------------------------------------------------
// The screen
// --------------------------------------------------------------------------
export function ShishaFloorPos({
  snap,
  timezone,
  busy,
  notice,
  onDismissNotice,
  onOrder,
  onRefill,
  onEnd,
}: {
  snap: ShishaSnapshot
  timezone: string
  busy: boolean
  /** The result of the last send, shown on this screen (the sheets would hide the page-level one). */
  notice: Notice | null
  onDismissNotice: () => void
  onOrder: (input: FloorOrderInput) => Promise<boolean>
  onRefill: (s: ShishaSession, clientRef: string) => Promise<boolean>
  onEnd: (s: ShishaSession, method: string | null, clientRef: string) => Promise<boolean>
}) {
  const now = useNow(1000)

  const [panel, setPanel] = useState<Panel | null>(null)
  // New order
  const [orderStationId, setOrderStationId] = useState("")
  const [productId, setProductId] = useState("")
  const [phone, setPhone] = useState("")
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [payment, setPayment] = useState("")
  const [flavourQuery, setFlavourQuery] = useState("")
  // Table sheet
  const [confirm, setConfirm] = useState<"refill" | "end" | null>(null)
  const [endPayment, setEndPayment] = useState("")
  // One id per tap; a new one only after a send went through (so a retry of the same tap is safe).
  const refRef = useRef<string>(newRef())
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())

  const startedAt = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-ZA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false })

  const flavours = useMemo(() => snap.flavours.filter((f) => f.isAvailable), [snap.flavours])
  const activeStations = useMemo(() => snap.stations.filter((st) => st.isActive), [snap.stations])
  const stationRequired = snap.settings.requireStation && activeStations.length > 0
  const shownFlavours = useMemo(() => {
    const q = flavourQuery.trim().toLowerCase()
    return q ? flavours.filter((f) => f.name.toLowerCase().includes(q)) : flavours
  }, [flavours, flavourQuery])
  const flavour = flavours.find((f) => f.id === productId) ?? null
  const orderStation = activeStations.find((st) => st.id === orderStationId) ?? null
  const stationMissing = stationRequired && !orderStation
  const noSetup = flavours.length === 0
  const coalSeconds = Math.max(snap.settings.coalDurationMinutes * 60, 1)

  const rows = snap.sessions
    .map((s) => {
      const remaining = liveRemainingSeconds(s, now)
      const signed = signedRemainingSeconds(s, now)
      return { s, remaining, signed, status: deriveDisplayStatus(remaining, s.paused, snap.settings.refillThresholdMinutes) }
    })
    // Most overdue first.
    .sort((a, b) => a.signed - b.signed)

  const recent: ShishaFloorRecent[] = snap.floorRecent ?? []
  const waiting = recent.filter((r) => r.status === "pending")
  const waitingOrders = waiting.filter((r) => r.requestType === "order_session")
  const rejected = recent.filter((r) => r.status === "rejected" && !dismissed.has(r.id))
  const sentFor = (sessionId: string, type: ShishaFloorRecent["requestType"]) =>
    waiting.find((r) => r.sessionId === sessionId && r.requestType === type) ?? null

  // The three lists of the home screen.
  const needsYou = rows.filter((r) => (r.status === "expired" || r.status === "refill") && !sentFor(r.s.id, "maintenance") && !sentFor(r.s.id, "end_session"))
  const sentRows = rows.filter((r) => sentFor(r.s.id, "maintenance") || sentFor(r.s.id, "end_session"))
  const runningRows = rows.filter((r) => !needsYou.includes(r) && !sentRows.includes(r))

  // Tables nobody is sitting at and no order is on its way for.
  const busyStationIds = new Set(rows.map((r) => r.s.locationId).filter(Boolean) as string[])
  const waitingStationNames = new Set(waitingOrders.map((r) => r.stationName).filter(Boolean) as string[])
  const freeStations = activeStations.filter((st) => !busyStationIds.has(st.id) && !waitingStationNames.has(st.name))

  const selected = panel?.kind === "session" ? (rows.find((r) => r.s.id === panel.id) ?? null) : null
  // A session that ended while its sheet was open just closes the sheet.
  const sheet: "order" | "session" | null = panel?.kind === "order" ? "order" : selected ? "session" : null

  function closePanel() {
    setPanel(null)
    setConfirm(null)
  }
  function openOrder(stationId: string) {
    setOrderStationId(stationId)
    setConfirm(null)
    setPanel({ kind: "order" })
  }
  function openSession(id: string, ask: "refill" | "end" | null = null) {
    setConfirm(ask)
    setEndPayment("")
    setPanel({ kind: "session", id })
  }
  function sent() {
    refRef.current = newRef()
  }

  // Esc closes whichever sheet is open.
  useEffect(() => {
    if (!sheet) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePanel()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sheet])

  async function sendOrder() {
    if (!flavour || stationMissing || busy) return
    const ok = await onOrder({
      productId: flavour.id,
      locationId: orderStation?.id ?? "",
      customerPhone: phone,
      paymentMethod: payment,
      clientRef: refRef.current,
    })
    if (ok) {
      sent()
      setProductId("")
      setPhone("")
      setPhoneOpen(false)
      setPayment("")
      setFlavourQuery("")
      closePanel()
    }
  }

  async function sendRefill(s: ShishaSession) {
    if (busy) return
    const ok = await onRefill(s, refRef.current)
    if (ok) {
      sent()
      closePanel()
    }
  }

  async function sendEnd(s: ShishaSession) {
    if (busy) return
    const ok = await onEnd(s, s.paymentMethod ? null : endPayment || null, refRef.current)
    if (ok) {
      sent()
      closePanel()
    }
  }

  /** One table in the list: ring timer, name, status, and (when it needs you) one big action.
   *  A plain function, not a component: the screen re-renders every second for the timers, and a
   *  component defined here would remount its buttons each time and could swallow a tap. */
  function renderRow(r: (typeof rows)[number], action?: "refill" | "end") {
    const { s, remaining, signed, status } = r
    const refillSent = sentFor(s.id, "maintenance")
    const endSent = sentFor(s.id, "end_session")
    const sub = endSent
      ? `Close sent · ${minutesAgo(endSent.createdAt, now)}`
      : refillSent
        ? `Refill sent · ${minutesAgo(refillSent.createdAt, now)}`
        : `${STATUS_LABEL[status]} · ${s.flavourName}${s.refillCount > 0 ? ` · ${s.refillCount} refill${s.refillCount === 1 ? "" : "s"}` : ""}`
    return (
      <li
        key={s.id}
        className={`flex min-h-[76px] items-center gap-2 rounded-2xl p-3 ${ROW_LOOK[status]} ${
          selected?.s.id === s.id ? "outline outline-2 outline-offset-2 outline-ink" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => openSession(s.id)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={`${s.stationName ?? s.deviceCode}, ${STATUS_LABEL[status]}. Open`}
        >
          <Ring
            className={RING_COLOR[status]}
            pct={status === "expired" ? 100 : (remaining / coalSeconds) * 100}
            label={status === "expired" ? `+${formatCountdown(-signed)}` : formatCountdown(remaining)}
          />
          <span className="min-w-0">
            <span className={`block truncate text-base font-semibold ${HEADING}`}>{s.stationName ?? s.deviceCode}</span>
            <span className={`block truncate text-xs ${status === "expired" ? "font-semibold text-accent" : "text-ink-soft"}`}>
              {s.stationName ? `${s.deviceCode} · ` : ""}
              {sub}
            </span>
          </span>
        </button>
        {action ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (action === "end") openSession(s.id, "end")
              else if (s.refillPrice > 0) openSession(s.id, "refill")
              else void sendRefill(s)
            }}
            className={`${BTN_PRIMARY} shrink-0`}
          >
            {action === "end" ? "Close table" : `Refill${s.refillPrice > 0 ? ` ${formatMoney(s.refillPrice, snap.currency)}` : ""}`}
          </button>
        ) : (
          <span aria-hidden className="pr-1 text-xl text-ink-muted">
            ›
          </span>
        )}
      </li>
    )
  }

  const empty = rows.length === 0 && waitingOrders.length === 0 && freeStations.length === 0

  return (
    <div className="mx-auto w-full max-w-2xl pb-32 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6 lg:pb-8 xl:grid-cols-[minmax(0,1fr)_420px]">
      {/* Result of the last send: shown here because the sheets cover the page-level notice. */}
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`fixed inset-x-3 top-3 z-[70] mx-auto flex max-w-md items-start justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg ${
            notice.kind === "error"
              ? "border-accent/40 text-accent"
              : notice.kind === "warning"
                ? "border-warn/40 text-warn"
                : "border-success/40 text-success"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={onDismissNotice} className="shrink-0 font-semibold underline underline-offset-2">
            OK
          </button>
        </div>
      )}

      {/* ================= Left: the floor ================= */}
      <div className="min-w-0">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className={`${HEADING} text-2xl font-bold`}>Floor</h2>
          <p className="text-sm text-ink-soft">
            {needsYou.length > 0 ? `${needsYou.length} need${needsYou.length === 1 ? "s" : ""} you now` : "Nothing needs you right now"}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-soft" aria-label="Summary">
          <span className="rounded-full border border-line bg-card px-3 py-1.5">{rows.length} running</span>
          <span className="rounded-full border border-line bg-card px-3 py-1.5">{waiting.length} waiting</span>
          <button
            type="button"
            disabled={noSetup}
            onClick={() => openOrder("")}
            className={`${BTN_PRIMARY} ml-1 hidden lg:inline-flex lg:items-center`}
          >
            + New order
          </button>
        </div>
      </div>

      {rejected.length > 0 && (
        <ul className="mt-4 space-y-2" aria-label="Rejected requests">
          {rejected.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 rounded-2xl border border-accent/40 bg-accent/[0.08] px-4 py-3">
              <p className="text-sm text-ink">
                <span className="font-semibold text-accent">Rejected</span>
                {" · "}
                {r.stationName ? `${r.stationName} · ` : ""}
                {r.requestType === "order_session" ? (r.flavourName ?? "Order") : r.requestType === "maintenance" ? "Refill" : "Close table"}
                {r.rejectionReason ? `: ${r.rejectionReason}` : ""}
              </p>
              <button
                type="button"
                onClick={() => setDismissed((d) => new Set(d).add(r.id))}
                className="min-h-[44px] shrink-0 text-sm font-semibold text-ink underline underline-offset-2"
              >
                Dismiss
              </button>
            </li>
          ))}
        </ul>
      )}

      {needsYou.length > 0 && (
        <section aria-label="Needs you now">
          <SectionTitle count={needsYou.length}>Needs you now</SectionTitle>
          <ul className="grid gap-2 xl:grid-cols-2">
            {needsYou.map((r) => renderRow(r, r.status === "expired" ? "end" : "refill"))}
          </ul>
        </section>
      )}

      {(waitingOrders.length > 0 || sentRows.length > 0) && (
        <section aria-label="Waiting at the counter">
          <SectionTitle count={waitingOrders.length + sentRows.length}>Waiting at the counter</SectionTitle>
          <ul className="grid gap-2 xl:grid-cols-2">
            {waitingOrders.map((r) => (
              <li key={r.id} className="flex min-h-[68px] items-center gap-3 rounded-2xl border-2 border-dashed border-line-strong bg-tint-2 p-3">
                <span className="w-14 shrink-0 text-center text-xs text-ink-soft">{minutesAgo(r.createdAt, now)}</span>
                <span className="min-w-0">
                  <span className={`block truncate text-base font-semibold ${HEADING}`}>{r.stationName ?? "No table"}</span>
                  <span className="block truncate text-xs text-ink-soft">Order sent · {r.flavourName ?? "Order"}</span>
                </span>
              </li>
            ))}
            {sentRows.map((r) => renderRow(r))}
          </ul>
        </section>
      )}

      {runningRows.length > 0 && (
        <section aria-label="Running">
          <SectionTitle count={runningRows.length}>Running</SectionTitle>
          <ul className="grid gap-2 xl:grid-cols-2">
            {runningRows.map((r) => renderRow(r))}
          </ul>
        </section>
      )}

      {freeStations.length > 0 && (
        <section aria-label="Free tables">
          <SectionTitle count={freeStations.length}>Free tables</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {freeStations.map((st) => (
              <button key={st.id} type="button" disabled={noSetup} onClick={() => openOrder(st.id)} className={`${CHIP} border-dashed ${sheet === "order" && orderStationId === st.id ? CHIP_ON : CHIP_OFF}`}>
                {st.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {empty && (
        <div className="mt-8 rounded-2xl border border-line bg-card px-4 py-10 text-center text-sm text-ink-muted">
          No tables yet. Tap “New order” to take one.
        </div>
      )}

      {/* The one big button, always in thumb reach */}
      {!sheet && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center pb-[env(safe-area-inset-bottom)] lg:hidden">
          <button
            type="button"
            disabled={noSetup}
            onClick={() => openOrder("")}
            className={`pointer-events-auto h-[60px] rounded-full px-8 text-base font-bold shadow-xl ${ACCENT_BG} hover:opacity-90 disabled:opacity-50`}
          >
            + New order
          </button>
        </div>
      )}

      </div>

      {/* ================= Right: order / table panel =================
          Phone: the order flow is a full-screen sheet and a table is a bottom sheet.
          Tablet (lg+): the same content sits in a column beside the list and never covers it. */}
      {sheet === "session" && (
        <button type="button" aria-label="Close" onClick={closePanel} className="fixed inset-0 z-40 bg-black/50 lg:hidden" />
      )}
      <aside
        aria-label={sheet === "order" ? "New order" : sheet === "session" ? "Table" : "Floor POS"}
        className={
          sheet === "order"
            ? "fixed inset-0 z-50 flex flex-col bg-canvas lg:sticky lg:top-4 lg:z-auto lg:max-h-[calc(100vh-2rem)] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-line lg:bg-card"
            : sheet === "session"
              ? "fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl lg:sticky lg:top-4 lg:z-auto lg:mx-0 lg:max-h-[calc(100vh-2rem)] lg:max-w-none lg:rounded-2xl lg:pb-5 lg:shadow-none"
              : "hidden lg:sticky lg:top-4 lg:block lg:rounded-2xl lg:border lg:border-line lg:bg-card lg:p-6"
        }
      >
        {sheet === null && (
          <div className="py-8 text-center">
            <p className={`${HEADING} text-lg font-bold`}>Ready when you are</p>
            <p className="mx-auto mt-2 max-w-[18rem] text-sm text-ink-muted">
              Tap a free table or “New order” to take an order, or a running table to ask for a refill or close it. Everything you
              send goes to the counter to approve.
            </p>
          </div>
        )}

        {/* ---------- New order ---------- */}
        {sheet === "order" && (
          <>
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top))] lg:pt-4">
              <button type="button" onClick={closePanel} className={`${BTN} !px-4`}>
                ‹ Back
              </button>
              <h3 className={`${HEADING} text-xl font-bold`}>New order</h3>
              <span className="w-[72px]" aria-hidden />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
              {noSetup ? (
                <p className="mt-6 text-sm text-ink-muted">No flavours are in stock. Ask a manager to add one.</p>
              ) : (
                <>
                  {activeStations.length > 0 && (
                    <section aria-label="Table">
                      <p className={`${LABEL} mb-2 mt-4`}>
                        1 · Table
                        {stationRequired && (
                          <>
                            {" "}
                            <span className="normal-case tracking-normal text-accent" aria-hidden>
                              · required
                            </span>
                            <span className="sr-only">(required)</span>
                          </>
                        )}
                      </p>
                      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
                        {activeStations.map((st) => {
                          const sel = orderStationId === st.id
                          return (
                            <button
                              key={st.id}
                              type="button"
                              aria-pressed={sel}
                              onClick={() => setOrderStationId(sel ? "" : st.id)}
                              className={`${CHIP} shrink-0 ${sel ? CHIP_ON : CHIP_OFF}`}
                            >
                              {st.name}
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  )}

                  <section aria-label="Flavour">
                    <div className="mb-2 mt-5 flex items-center justify-between gap-3">
                      <p className={LABEL}>{activeStations.length > 0 ? "2 · Flavour" : "1 · Flavour"}</p>
                      {flavours.length > 8 && (
                        <input
                          value={flavourQuery}
                          onChange={(e) => setFlavourQuery(e.target.value)}
                          placeholder="Search…"
                          aria-label="Search flavours"
                          className={`${FIELD} !h-10 !w-40`}
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {shownFlavours.length === 0 && <p className="col-span-full text-sm text-ink-muted">No flavour matches.</p>}
                      {shownFlavours.map((f) => {
                        const on = flavour?.id === f.id
                        return (
                          <button
                            key={f.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setProductId(f.id)}
                            className={`min-h-[84px] rounded-2xl border p-3.5 text-left transition-colors ${
                              on ? "border-ink bg-ink text-canvas" : "border-line-strong bg-card text-ink hover:bg-tint"
                            }`}
                          >
                            <span className={`block truncate text-base font-semibold ${on ? "" : HEADING}`}>{f.name}</span>
                            <span className="mt-1 block text-sm opacity-80">{formatMoney(f.currentPrice, snap.currency)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                </>
              )}
            </div>

            {/* Bottom bar: total, payment, phone, send */}
            {!noSetup && (
              <div className="space-y-3 rounded-t-3xl border-t border-line bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 lg:rounded-none lg:pb-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs text-ink-soft">{orderStation ? orderStation.name : "No table picked"}</p>
                    <p className={`${HEADING} truncate text-base font-semibold`}>{flavour ? `${flavour.name} × 1` : "Pick a flavour"}</p>
                  </div>
                  <p className={`${HEADING} shrink-0 text-2xl font-bold tabular-nums`}>{flavour ? formatMoney(flavour.currentPrice, snap.currency) : "–"}</p>
                </div>

                <div className="space-y-2">
                  <p className={LABEL}>Paid at the table by</p>
                  <PaymentChips value={payment} onChange={setPayment} disabled={busy} />
                </div>

                {phoneOpen || phone ? (
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    autoComplete="off"
                    placeholder="Customer cellphone (optional)"
                    aria-label="Customer cellphone (optional)"
                    className={FIELD}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setPhoneOpen(true)}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-line px-3 text-sm text-ink-soft"
                  >
                    <span>Customer cellphone</span>
                    <span>Optional ›</span>
                  </button>
                )}

                <button type="button" onClick={() => void sendOrder()} disabled={busy || !flavour || stationMissing} className={BTN_BIG}>
                  {busy
                    ? "Sending…"
                    : !flavour
                      ? "Pick a flavour"
                      : stationMissing
                        ? "Pick a table"
                        : `Send to counter · ${formatMoney(flavour.currentPrice, snap.currency)}`}
                </button>
                <p className="text-center text-xs text-ink-muted">
                  {payment ? "The counter sees the payment and just approves." : "The counter collects payment when it approves."}
                </p>
              </div>
            )}
          </>
        )}

        {/* ---------- Table ---------- */}
        {sheet === "session" &&
          selected &&
          (() => {
            const { s, remaining, signed, status } = selected
            const refillSent = sentFor(s.id, "maintenance")
            const endSent = sentFor(s.id, "end_session")
            const sessionPrice = Math.max(s.totalAmount - s.refillTotal, 0)
            return (
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className={`${HEADING} truncate text-2xl font-bold`}>{s.stationName ?? s.deviceCode}</h3>
                    <p className="mt-0.5 truncate text-sm text-ink-soft">
                      Hookah {s.deviceCode} · started {startedAt(s.startTime)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[status]}`}>{STATUS_LABEL[status]}</span>
                    <button type="button" onClick={closePanel} className={`${BTN} !min-h-[44px]`}>
                      Close
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-line bg-canvas p-4">
                  <Ring
                    className={RING_COLOR[status]}
                    pct={status === "expired" ? 100 : (remaining / coalSeconds) * 100}
                    label={status === "expired" ? "over" : s.paused ? "II" : "left"}
                  />
                  <div>
                    <p className={`${HEADING} text-4xl font-bold leading-none tabular-nums ${status === "expired" ? "text-accent" : ""}`}>
                      {status === "expired" ? formatCountdown(-signed) : formatCountdown(remaining)}
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {status === "expired" ? "over time" : s.paused ? "paused" : "left on coal"}
                    </p>
                  </div>
                </div>

                {(refillSent || endSent) && (
                  <p className="rounded-xl bg-tint px-3 py-2 text-sm text-ink">
                    {endSent ? "Close request" : "Refill request"} sent {minutesAgo((endSent ?? refillSent)!.createdAt, now)}. Waiting for the counter.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || s.paused || Boolean(refillSent) || Boolean(endSent)}
                    onClick={() => {
                      if (s.refillPrice > 0) setConfirm(confirm === "refill" ? null : "refill")
                      else void sendRefill(s)
                    }}
                    className={`${BTN_PRIMARY} !min-h-[52px]`}
                  >
                    Ask for refill{s.refillPrice > 0 ? ` · ${formatMoney(s.refillPrice, snap.currency)}` : ""}
                  </button>
                  <button
                    type="button"
                    disabled={busy || Boolean(endSent)}
                    onClick={() => setConfirm(confirm === "end" ? null : "end")}
                    className={`${BTN} !min-h-[52px]`}
                  >
                    Close table…
                  </button>
                  <button
                    type="button"
                    disabled={busy || noSetup}
                    onClick={() => openOrder(s.locationId ?? "")}
                    className={`${BTN} col-span-2`}
                  >
                    + Another hookah{s.stationName ? ` at ${s.stationName}` : ""}
                  </button>
                </div>
                {s.paused && <p className="text-xs text-warn">Paused: the counter has to resume it before a refill.</p>}

                {confirm === "refill" && (
                  <div className="space-y-3 rounded-2xl bg-tint p-3">
                    <p className="text-sm text-ink">
                      A refill adds {formatMoney(s.refillPrice, snap.currency)} to this table (total becomes{" "}
                      {formatMoney(s.totalAmount + s.refillPrice, snap.currency)}). Collect it from the customer.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setConfirm(null)} disabled={busy} className={BTN}>
                        Cancel
                      </button>
                      <button type="button" onClick={() => void sendRefill(s)} disabled={busy} className={BTN_PRIMARY}>
                        {busy ? "Sending…" : "Send to counter"}
                      </button>
                    </div>
                  </div>
                )}

                {confirm === "end" && (
                  <div className="space-y-3 rounded-2xl bg-tint p-3">
                    {s.paymentMethod ? (
                      <p className="text-sm text-ink">
                        Already paid by {paymentMethodLabel(s.paymentMethod)}.
                        {s.refillTotal > 0
                          ? ` Refills added since (${formatMoney(s.refillTotal, snap.currency)}): make sure that was collected.`
                          : ""}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className={LABEL}>Paid at the table by</p>
                        <PaymentChips value={endPayment} onChange={setEndPayment} disabled={busy} />
                      </div>
                    )}
                    <p className="text-xs text-ink-muted">The counter ends the session and frees the hookah.</p>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setConfirm(null)} disabled={busy} className={BTN}>
                        Keep running
                      </button>
                      <button type="button" onClick={() => void sendEnd(s)} disabled={busy} className={BTN_PRIMARY}>
                        {busy ? "Sending…" : "Send to counter"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="border-t border-line pt-2">
                  <div className="flex justify-between py-2 text-sm text-ink">
                    <span>{s.flavourName} × 1</span>
                    <span className="tabular-nums">{formatMoney(sessionPrice, snap.currency)}</span>
                  </div>
                  {s.refillCount > 0 && (
                    <div className="flex justify-between py-2 text-sm text-ink">
                      <span>Refill × {s.refillCount}</span>
                      <span className="tabular-nums">{formatMoney(s.refillTotal, snap.currency)}</span>
                    </div>
                  )}
                  <div className={`${HEADING} flex justify-between border-t border-line pt-3 text-xl font-bold`}>
                    <span>Total</span>
                    <span className="tabular-nums">{formatMoney(s.totalAmount, snap.currency)}</span>
                  </div>
                </div>

                <div className="space-y-1 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-ink-soft">Customer</span>
                    <span className="truncate text-ink">{s.customerName || s.customerPhone || "Walk-in"}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-ink-soft">Payment</span>
                    <span className={s.paymentMethod ? "text-ink" : "text-warn"}>
                      {s.paymentMethod ? `Paid by ${paymentMethodLabel(s.paymentMethod)}` : "Not recorded"}
                    </span>
                  </div>
                </div>
              </div>
            )
          })()}
      </aside>
    </div>
  )
}
