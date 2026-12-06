// app/admin/shisha/ShishaFloorPos.tsx
//
// Shisha mobile POS: the screen floor staff carry on a phone or tablet (converted from the old counter).
// They take the order (and the payment, if they collect it) at the table and tap Send. It does NOT start
// anything itself: every tap files a request that lands in the counter's Requests list, where one person
// approves it. Refills and closing a table work the same way.
//
// It owns no data and calls no server action itself: ShishaManager passes the snapshot and the
// handlers (see submitFloorOrder / submitFloorRefill / submitFloorEnd in ./actions.ts).
// Needs shisha.operate and the "Shisha mobile POS" add-on (the sidebar entry is hidden without both).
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
// Look (same tokens as the counter, so it follows the cream / dark admin theme)
// --------------------------------------------------------------------------
// Same brand source as the events Box Office: the shop's accent colour (--sb-accent) when it set one,
// else the theme accent. Not the sidebar colour.
const ACCENT_BG =
  "bg-[var(--sb-accent,var(--color-admin-accent))] text-[color:var(--sb-on-accent,var(--color-admin-on-accent))]"
const ACCENT_BORDER = "border-[color:var(--sb-accent,var(--color-admin-accent))]"
const ACCENT_FOCUS_BORDER = "focus:border-[color:var(--sb-accent,var(--color-admin-accent))]"

const FIELD = `h-12 w-full rounded-xl border border-line-strong bg-card px-3 text-base text-ink outline-none ${ACCENT_FOCUS_BORDER}`
const BTN =
  "min-h-[48px] rounded-xl border border-line-strong bg-card px-4 text-sm font-medium text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY = `min-h-[56px] rounded-xl ${ACCENT_BG} px-5 text-base font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const CARD = "rounded-2xl border border-line bg-card"
const CHIP =
  "min-h-[48px] rounded-xl border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
const TILE_OFF = "border-line-strong bg-card text-ink hover:bg-tint"
const TILE_ON = `${ACCENT_BORDER} ${ACCENT_BG}`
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
/** Status is never colour-only: every tile also has a text badge, and "time's up" has a dashed border. */
const TILE_LOOK: Record<ShishaDisplayStatus, string> = {
  active: "border border-line bg-card",
  refill: "border-2 border-warn bg-card",
  expired: "border-2 border-dashed border-accent bg-accent/[0.08]",
  paused: "border border-line bg-tint-2",
}
const TILE_TIME: Record<ShishaDisplayStatus, string> = {
  active: "text-ink",
  refill: "text-ink",
  expired: "text-accent",
  paused: "text-ink-soft",
}
const BAR_COLOR: Record<ShishaDisplayStatus, string> = {
  active: "text-success",
  refill: "text-warn",
  expired: "text-accent",
  paused: "text-ink-muted",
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
    // Very old browsers: still unique enough for "don't file this twice".
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  }
}

function minutesAgo(iso: string, now: number): string {
  const m = Math.max(Math.floor((now - new Date(iso).getTime()) / 60_000), 0)
  return m < 1 ? "just now" : `${m}m ago`
}

function Bar({ pct, className = "" }: { pct: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-tint-3 ${className}`} aria-hidden>
      <div className="h-full rounded-full bg-current" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

function Stat({ n, label, className = "text-ink" }: { n: number; label: string; className?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
      <span className={`font-[family-name:var(--font-admin-serif)] text-xl font-bold tabular-nums ${className}`}>{n}</span>
      <span className="text-sm text-ink-soft">{label}</span>
    </div>
  )
}

/** "Paid at the table by": Cash / Card / EFT, or "Not paid yet" (value "") = the counter collects. */
function PaymentChips({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const options = [{ value: "", label: "Not paid yet" }, ...PAYMENT_METHODS]
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((m) => (
        <button
          key={m.value || "none"}
          type="button"
          disabled={disabled}
          aria-pressed={value === m.value}
          onClick={() => onChange(m.value)}
          className={`${CHIP} ${value === m.value ? TILE_ON : TILE_OFF}`}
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
  /** The result of the last send, shown on this screen (the sheet would hide the page-level one). */
  notice: Notice | null
  onDismissNotice: () => void
  onOrder: (input: FloorOrderInput) => Promise<boolean>
  onRefill: (s: ShishaSession, clientRef: string) => Promise<boolean>
  onEnd: (s: ShishaSession, method: string | null, clientRef: string) => Promise<boolean>
}) {
  const now = useNow(1000)

  const [panel, setPanel] = useState<Panel | null>(null)
  // New order form
  const [orderStationId, setOrderStationId] = useState("")
  const [productId, setProductId] = useState("")
  const [phone, setPhone] = useState("")
  const [payment, setPayment] = useState("")
  const [flavourQuery, setFlavourQuery] = useState("")
  // Session sheet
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

  const rows = snap.sessions
    .map((s) => {
      const remaining = liveRemainingSeconds(s, now)
      const signed = signedRemainingSeconds(s, now)
      return { s, remaining, signed, status: deriveDisplayStatus(remaining, s.paused, snap.settings.refillThresholdMinutes) }
    })
    // Most overdue first.
    .sort((a, b) => a.signed - b.signed)
  const coalSeconds = Math.max(snap.settings.coalDurationMinutes * 60, 1)

  const recent: ShishaFloorRecent[] = snap.floorRecent ?? []
  const waiting = recent.filter((r) => r.status === "pending")
  const waitingOrders = waiting.filter((r) => r.requestType === "order_session")
  const rejected = recent.filter((r) => r.status === "rejected" && !dismissed.has(r.id))
  const sentFor = (sessionId: string, type: ShishaFloorRecent["requestType"]) =>
    waiting.find((r) => r.sessionId === sessionId && r.requestType === type) ?? null

  const counts = {
    active: rows.filter((r) => r.status === "active").length,
    refill: rows.filter((r) => r.status === "refill").length,
    expired: rows.filter((r) => r.status === "expired").length,
  }

  // Tables nobody is sitting at (no live session, no order on its way).
  const busyStationIds = new Set(rows.map((r) => r.s.locationId).filter(Boolean) as string[])
  const waitingStationNames = new Set(waitingOrders.map((r) => r.stationName).filter(Boolean) as string[])
  const freeStations = activeStations.filter((st) => !busyStationIds.has(st.id) && !waitingStationNames.has(st.name))
  // Orders sent for a table that has nothing live yet (or no table at all).
  const waitingTiles = waitingOrders.filter(
    (r) => !r.stationName || !activeStations.some((st) => st.name === r.stationName && busyStationIds.has(st.id)),
  )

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
  function openSession(id: string) {
    setConfirm(null)
    setEndPayment("")
    setPanel({ kind: "session", id })
  }
  function sent() {
    refRef.current = newRef()
  }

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

  const noSetup = flavours.length === 0

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Result of the last send: on this screen because the sheet covers the page-level notice. */}
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-md items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            notice.kind === "error"
              ? "border-accent/40 bg-card text-accent"
              : notice.kind === "warning"
                ? "border-warn/40 bg-card text-warn"
                : "border-success/40 bg-card text-success"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={onDismissNotice} className="shrink-0 font-medium underline underline-offset-2">
            OK
          </button>
        </div>
      )}

      {/* ================= LEFT: the floor ================= */}
      <div className="min-w-0 space-y-4">
        <div role="group" aria-label="Floor summary" className="flex flex-wrap items-center gap-2">
          <Stat n={counts.active} label="Running" className="text-success" />
          <Stat n={counts.refill} label="Refill soon" className="text-warn" />
          <Stat n={counts.expired} label="Time's up" className="text-accent" />
          <Stat n={waiting.length} label="Waiting at counter" />
          <button
            type="button"
            onClick={() => openOrder("")}
            disabled={noSetup}
            className={`${BTN_PRIMARY} ml-auto !min-h-[52px]`}
          >
            + New order
          </button>
        </div>

        {rejected.length > 0 && (
          <ul className="space-y-2" aria-label="Rejected requests">
            {rejected.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 rounded-xl border border-accent/40 bg-accent/[0.08] px-4 py-3">
                <p className="text-sm text-ink">
                  <span className="font-semibold text-accent">Rejected by the counter</span>
                  {" · "}
                  {r.requestType === "order_session" ? "Order" : r.requestType === "maintenance" ? "Refill" : "Close table"}
                  {r.stationName ? ` · ${r.stationName}` : ""}
                  {r.flavourName ? ` · ${r.flavourName}` : ""}
                  {r.rejectionReason ? `: ${r.rejectionReason}` : ""}
                </p>
                <button
                  type="button"
                  onClick={() => setDismissed((d) => new Set(d).add(r.id))}
                  className="shrink-0 text-sm font-medium text-ink underline underline-offset-2"
                >
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        )}

        <section aria-label="Tables" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ s, remaining, signed, status }) => {
            const isSel = selected?.s.id === s.id
            const refillSent = sentFor(s.id, "maintenance")
            const endSent = sentFor(s.id, "end_session")
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={isSel}
                onClick={() => openSession(s.id)}
                className={`flex h-40 flex-col gap-1.5 rounded-2xl p-4 text-left transition-colors hover:bg-tint ${TILE_LOOK[status]} ${
                  isSel ? "outline outline-2 outline-offset-2 outline-ink" : ""
                }`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className={`min-w-0 truncate text-base font-semibold ${HEADING}`}>{s.stationName ?? s.deviceCode}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[status]}`}>
                    {STATUS_LABEL[status]}
                  </span>
                </span>
                <span className="truncate text-xs text-ink-soft">
                  {s.stationName ? `${s.deviceCode} · ` : ""}
                  {s.flavourName}
                  {s.refillCount > 0 ? ` · ${s.refillCount} refill${s.refillCount === 1 ? "" : "s"}` : ""}
                </span>
                {(refillSent || endSent) && (
                  <span className="truncate text-xs font-semibold text-ink">
                    {endSent ? "Close sent to counter" : "Refill sent to counter"}
                  </span>
                )}
                <span
                  className={`mt-auto font-bold leading-none tabular-nums ${HEADING} ${TILE_TIME[status]} ${
                    status === "expired" ? "text-2xl" : "text-4xl"
                  }`}
                >
                  {status === "expired" ? `${formatCountdown(-signed)} over` : formatCountdown(remaining)}
                </span>
                <Bar className={BAR_COLOR[status]} pct={status === "expired" ? 100 : (remaining / coalSeconds) * 100} />
              </button>
            )
          })}

          {waitingTiles.map((r) => (
            <div
              key={r.id}
              className="flex h-40 flex-col gap-1.5 rounded-2xl border-2 border-dashed border-line-strong bg-tint-2 p-4"
            >
              <span className="flex items-start justify-between gap-2">
                <span className={`min-w-0 truncate text-base font-semibold ${HEADING}`}>{r.stationName ?? "No table"}</span>
                <span className="shrink-0 rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold text-ink-soft">
                  Order sent
                </span>
              </span>
              <span className="truncate text-xs text-ink-soft">{r.flavourName ?? "Order"}</span>
              <span className="mt-auto text-sm font-medium text-ink-soft">
                Waiting at the counter · {minutesAgo(r.createdAt, now)}
              </span>
            </div>
          ))}

          {freeStations.map((st) => (
            <button
              key={st.id}
              type="button"
              disabled={noSetup}
              onClick={() => openOrder(st.id)}
              className="flex h-40 flex-col gap-1.5 rounded-2xl border border-dashed border-line-strong bg-canvas p-4 text-left transition-colors hover:bg-tint disabled:opacity-50"
            >
              <span className="flex items-start justify-between gap-2">
                <span className={`min-w-0 truncate text-base font-semibold ${HEADING}`}>{st.name}</span>
                <span className="shrink-0 rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold text-ink-soft">Free</span>
              </span>
              <span className="text-xs text-ink-muted">No session</span>
              <span className="mt-auto text-sm font-medium text-ink-soft">Tap to take an order</span>
            </button>
          ))}

          {rows.length === 0 && waitingTiles.length === 0 && freeStations.length === 0 && (
            <div className={`${CARD} col-span-full px-4 py-10 text-center text-sm text-ink-muted`}>
              No tables yet. Tap “New order” to take one.
            </div>
          )}
        </section>
      </div>

      {/* ================= RIGHT: order / table sheet ================= */}
      {sheet && (
        <button
          type="button"
          aria-label="Close"
          onClick={closePanel}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}
      <aside
        aria-label={sheet === "order" ? "New order" : sheet === "session" ? "Table" : "Floor POS"}
        className={`${
          sheet
            ? "fixed inset-x-0 bottom-0 z-40 max-h-[90vh] overflow-y-auto rounded-t-3xl border-t border-line bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
            : "hidden"
        } min-w-0 lg:sticky lg:top-4 lg:z-auto lg:block lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:rounded-2xl lg:border lg:p-5 lg:shadow-none ${
          sheet ? "" : "lg:border-line lg:bg-card"
        }`}
      >
        {sheet === null && (
          <div className="py-10 text-center">
            <p className={`${HEADING} text-lg font-bold`}>Floor POS</p>
            <p className="mx-auto mt-2 max-w-[16rem] text-sm text-ink-muted">
              Tap a free table to take an order, or a running table to ask for a refill or to close it. Everything you send
              goes to the counter to approve.
            </p>
          </div>
        )}

        {/* ---------- New order ---------- */}
        {sheet === "order" && (
          <section className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className={`${HEADING} text-xl font-bold`}>New order</h3>
              <button type="button" onClick={closePanel} className={`${BTN} lg:hidden`}>
                Close
              </button>
            </div>

            {noSetup ? (
              <p className="text-sm text-ink-muted">No flavours are in stock. Ask a manager to add one.</p>
            ) : (
              <>
                {activeStations.length > 0 && (
                  <div className="space-y-2">
                    <p className={LABEL}>
                      Table
                      {stationRequired && (
                        <>
                          {" "}
                          <span className="font-semibold normal-case tracking-normal text-accent" aria-hidden>
                            · required
                          </span>
                          <span className="sr-only">(required)</span>
                        </>
                      )}
                    </p>
                    <div role="group" aria-label="Table" className="flex flex-wrap gap-2">
                      {activeStations.map((st) => {
                        const sel = orderStationId === st.id
                        return (
                          <button
                            key={st.id}
                            type="button"
                            aria-pressed={sel}
                            onClick={() => setOrderStationId(sel ? "" : st.id)}
                            className={`${CHIP} ${sel ? TILE_ON : TILE_OFF}`}
                          >
                            {st.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <p className={LABEL}>Flavour</p>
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
                  <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1">
                    {shownFlavours.length === 0 && <p className="col-span-full text-sm text-ink-muted">No flavour matches.</p>}
                    {shownFlavours.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={flavour?.id === f.id}
                        onClick={() => setProductId(f.id)}
                        className={`min-h-[60px] rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                          flavour?.id === f.id ? TILE_ON : TILE_OFF
                        }`}
                      >
                        <span className="block truncate font-semibold">{f.name}</span>
                        <span className="block text-xs opacity-80">{formatMoney(f.price, snap.currency)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className={LABEL}>Paid at the table by</p>
                  <PaymentChips value={payment} onChange={setPayment} disabled={busy} />
                  <p className="text-xs text-ink-muted">
                    {payment ? "The counter sees this and just approves." : "The counter will collect payment when it approves."}
                  </p>
                </div>

                <label className="block space-y-2">
                  <span className={LABEL}>Customer cellphone (optional)</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    placeholder="Leave empty for a walk-in"
                    className={FIELD}
                  />
                </label>

                <div className="space-y-2 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => void sendOrder()}
                    disabled={busy || !flavour || stationMissing}
                    className={`${BTN_PRIMARY} w-full`}
                  >
                    {busy
                      ? "Sending…"
                      : !flavour
                        ? "Pick a flavour"
                        : stationMissing
                          ? "Pick a table"
                          : `Send to counter · ${formatMoney(flavour.price, snap.currency)}`}
                  </button>
                  <p className="text-center text-xs text-ink-muted">
                    The session starts once the counter approves it and picks a hookah.
                  </p>
                </div>
              </>
            )}
          </section>
        )}

        {/* ---------- Running table ---------- */}
        {sheet === "session" &&
          selected &&
          (() => {
            const { s, remaining, signed, status } = selected
            const refillSent = sentFor(s.id, "maintenance")
            const endSent = sentFor(s.id, "end_session")
            const sessionPrice = Math.max(s.totalAmount - s.refillTotal, 0)
            return (
              <section className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className={`${HEADING} truncate text-2xl font-bold`}>{s.stationName ?? s.deviceCode}</h3>
                    <p className="mt-0.5 truncate text-sm text-ink-soft">
                      Hookah {s.deviceCode} · started {startedAt(s.startTime)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[status]}`}>
                      {STATUS_LABEL[status]}
                    </span>
                    <button type="button" onClick={closePanel} className={`${BTN} !min-h-[40px] lg:hidden`}>
                      Close
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-line bg-canvas p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`${HEADING} text-5xl font-bold leading-none tabular-nums ${TILE_TIME[status]}`}>
                      {status === "expired" ? formatCountdown(-signed) : formatCountdown(remaining)}
                    </span>
                    <span className="text-sm text-ink-soft">
                      {status === "expired" ? "over time" : s.paused ? "paused" : "left on coal"}
                    </span>
                  </div>
                  <Bar className={`mt-3 ${BAR_COLOR[status]}`} pct={status === "expired" ? 100 : (remaining / coalSeconds) * 100} />
                </div>

                {(refillSent || endSent) && (
                  <p className="rounded-xl bg-tint px-3 py-2 text-sm text-ink">
                    {endSent ? "Close request" : "Refill request"} sent {minutesAgo((endSent ?? refillSent)!.createdAt, now)}. Waiting for the
                    counter.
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
                    className={`${BTN_PRIMARY} !min-h-[52px] !px-3 !text-sm`}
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
                  <div className="space-y-3 rounded-xl bg-tint p-3">
                    <p className="text-sm text-ink">
                      A refill adds {formatMoney(s.refillPrice, snap.currency)} to this table (total becomes{" "}
                      {formatMoney(s.totalAmount + s.refillPrice, snap.currency)}). Collect it from the customer.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setConfirm(null)} disabled={busy} className={BTN}>
                        Cancel
                      </button>
                      <button type="button" onClick={() => void sendRefill(s)} disabled={busy} className={`${BTN_PRIMARY} !min-h-[48px] !px-4 !text-sm`}>
                        {busy ? "Sending…" : "Send to counter"}
                      </button>
                    </div>
                  </div>
                )}

                {confirm === "end" && (
                  <div className="space-y-3 rounded-xl bg-tint p-3">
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
                      <button type="button" onClick={() => void sendEnd(s)} disabled={busy} className={`${BTN_PRIMARY} !min-h-[48px] !px-4 !text-sm`}>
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
              </section>
            )
          })()}
      </aside>
    </div>
  )
}
