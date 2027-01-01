"use client"

// COPY of app/admin/monitor/MonitorView.tsx for the public demo: same screen, stand-in data.

// app/admin/monitor/MonitorView.tsx
//
// The tenant Monitor: one live board for everything the shop runs.
// ------------------------------------------------------------------
// This component draws only what the server sent. loadMonitor() builds a section only when
// its module is effectively on for the shop and the caller holds that module's view
// permission, so a Shisha-and-Events venue gets those two, a barber with Booking and Queue
// gets those two, and a shop with Orders gets the order board. Nothing here decides who may
// see what; it just renders `snapshot.available`.
//
// It polls every 15 seconds while the tab is visible, catches up the moment the tab comes
// back, keeps showing the last good data if a refresh fails, and ticks a 1-second clock so
// shisha timers and "x minutes ago" stay live between refreshes. Fullscreen is for the
// wall TV at the bar.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { loadMonitor } from "./demoActions"
import {
  MONITOR_SECTION_LABEL,
  type MonitorBooking,
  type MonitorEvents,
  type MonitorOrders,
  type MonitorQueue,
  type MonitorScan,
  type MonitorSectionKey,
  type MonitorShisha,
  type MonitorSnapshot,
  type MonitorVvip,
  type MonitorWallet,
} from "../../../admin/monitor/monitor-types"
import { deriveDisplayStatus, liveRemainingSeconds } from "../../../admin/shisha/shisha-types"
import { formatMoney } from "../../../admin/events/format"
import { BTN_GHOST, Chip, EmptyState, FOCUS, Icon, PANEL, ProgressBar, WELL } from "../../../admin/events/ui"

const POLL_MS = 15_000
/** After this long without a good refresh the board says so instead of looking live. */
const STALE_MS = 35_000

type Tone = "neutral" | "good" | "warn" | "bad" | "accent"

const SECTION_ICON: Record<MonitorSectionKey, string> = {
  events: "ticket",
  vvip: "crown",
  shisha: "smoking",
  orders: "bag-shopping",
  queue: "hourglass-half",
  booking: "calendar-check",
  wallet: "wallet",
}

// ---------------------------------------------------------------------------
// Small formatting helpers
// ---------------------------------------------------------------------------

function clock(iso: string | number | Date, tz: string, seconds = false): string {
  try {
    return new Intl.DateTimeFormat("en-ZA", {
      hour: "2-digit",
      minute: "2-digit",
      ...(seconds ? { second: "2-digit" } : {}),
      hourCycle: "h23",
      timeZone: tz,
    }).format(new Date(iso))
  } catch {
    return "--:--"
  }
}

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000))
  if (s < 10) return "just now"
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m ago`
}

function mmss(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
}

const label = (s: string): string => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())

// ---------------------------------------------------------------------------
// Layout pieces
// ---------------------------------------------------------------------------

function Kpi({ title, value, sub, tone = "neutral", icon }: { title: string; value: string; sub?: string; tone?: Tone; icon: string }) {
  const accent: Record<Tone, string> = {
    neutral: "text-stone-400",
    good: "text-emerald-500",
    warn: "text-amber-500",
    bad: "text-red-500",
    accent: "text-[color:var(--sb-accent,var(--color-admin-accent))]",
  }
  return (
    <div className={`${PANEL} relative overflow-hidden p-4`}>
      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-stone-500">{title}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums leading-tight text-stone-900 [font-family:var(--font-space-grotesk)]">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
      <Icon name={icon} className={`absolute right-4 top-4 text-lg ${accent[tone]}`} />
    </div>
  )
}

function Card({
  id,
  section,
  scope,
  right,
  error,
  children,
}: {
  id: string
  section: MonitorSectionKey
  scope: string
  right?: ReactNode
  error?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`${PANEL} scroll-mt-4 p-5`} aria-label={MONITOR_SECTION_LABEL[section]}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-stone-900 [font-family:var(--font-space-grotesk)]">
            <Icon name={SECTION_ICON[section]} className="text-[color:var(--sb-accent,var(--color-admin-accent))]" />
            {MONITOR_SECTION_LABEL[section]}
          </h3>
          <p className="text-[0.7rem] text-stone-500">{scope}</p>
        </div>
        {right}
      </header>
      {error ? (
        <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-600" role="alert">
          {error} The rest of the monitor is unaffected; it will retry on the next refresh.
        </p>
      ) : (
        children
      )}
    </section>
  )
}

function Mini({ value, title, tone = "neutral" }: { value: string | number; title: string; tone?: Tone }) {
  const color: Record<Tone, string> = {
    neutral: "text-stone-900",
    good: "text-emerald-600",
    warn: "text-amber-600",
    bad: "text-red-600",
    accent: "text-[color:var(--sb-accent,var(--color-admin-accent))]",
  }
  return (
    <div className={`${WELL} px-3 py-2.5 text-center`}>
      <p className={`text-xl font-bold tabular-nums ${color[tone]}`}>{value}</p>
      <p className="text-[0.68rem] font-medium uppercase tracking-wide text-stone-500">{title}</p>
    </div>
  )
}

function Row({ left, mid, right }: { left: ReactNode; mid?: ReactNode; right?: ReactNode }) {
  return (
    <li className={`${WELL} flex items-center justify-between gap-3 px-3 py-2 text-sm`}>
      <div className="min-w-0 flex-1">{left}</div>
      {mid && <div className="shrink-0 text-xs text-stone-500">{mid}</div>}
      {right && <div className="shrink-0">{right}</div>}
    </li>
  )
}

const Primary = ({ children }: { children: ReactNode }) => <p className="truncate font-medium text-stone-900">{children}</p>
const Secondary = ({ children }: { children: ReactNode }) => <p className="truncate text-xs text-stone-500">{children}</p>
const Quiet = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-stone-500">{children}</p>

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

const SCAN_TONE: Record<MonitorScan["result"], { tone: Tone; text: string }> = {
  valid: { tone: "good", text: "Admitted" },
  duplicate: { tone: "warn", text: "Already used" },
  invalid: { tone: "bad", text: "Not found" },
  wrong_event: { tone: "bad", text: "Wrong event" },
  cancelled: { tone: "bad", text: "Cancelled" },
  event_closed: { tone: "neutral", text: "Gates closed" },
}

function EventsBody({ data, snap, now }: { data: MonitorEvents; snap: MonitorSnapshot; now: number }) {
  if (!data.event) {
    return <EmptyState icon="calendar-xmark" title="No event to monitor">Create or activate an event and it will appear here.</EmptyState>
  }
  const { currency, timezone } = snap
  const pctSold = data.capacity > 0 ? Math.round((data.sold / data.capacity) * 100) : 0
  const inside = data.admitted
  const toGo = Math.max(0, data.sold - data.admitted)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={inside} title="Checked in" tone="good" />
        <Mini value={toGo} title="Still to arrive" />
        <Mini value={data.scansLast15Min} title="Scans / 15 min" tone="accent" />
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between text-xs text-stone-500">
          <span>Arrived</span>
          <span className="tabular-nums">{data.sold > 0 ? Math.round((inside / data.sold) * 100) : 0}% of {data.sold} sold</span>
        </div>
        <ProgressBar value={inside} max={Math.max(data.sold, 1)} label="Guests checked in" />
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between text-xs text-stone-500">
          <span>Tickets sold</span>
          <span className="tabular-nums">{data.sold} / {data.capacity} ({pctSold}%)</span>
        </div>
        <ProgressBar value={data.sold} max={Math.max(data.capacity, 1)} label="Tickets sold" />
      </div>

      {data.tiers.length > 0 && (
        <ul className="space-y-1.5">
          {data.tiers.map((t) => (
            <Row
              key={t.id}
              left={
                <>
                  <Primary>{t.name}</Primary>
                  <Secondary>{formatMoney(t.price, currency)}{!t.isActive ? " · inactive" : ""}</Secondary>
                </>
              }
              mid={<span className="tabular-nums">{t.sold} / {t.capacity}</span>}
              right={t.capacity > 0 && t.sold >= t.capacity ? <Chip tone="bad">Sold out</Chip> : undefined}
            />
          ))}
        </ul>
      )}

      {data.recentScans && (
        <div>
          <p className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-stone-500">
            <span>Live scan feed</span>
            {data.failedScans > 0 && <span className="text-amber-600">{data.failedScans} refused in total</span>}
          </p>
          {data.recentScans.length === 0 ? (
            <Quiet>No scans yet.</Quiet>
          ) : (
            <ul className="space-y-1.5">
              {data.recentScans.slice(0, 8).map((s) => (
                <Row
                  key={s.id}
                  left={<Primary>{s.ticketNumber ?? "Unknown code"}</Primary>}
                  mid={`${clock(s.scannedAt, timezone, true)}${s.gate ? ` · ${s.gate}` : ""}`}
                  right={<Chip tone={SCAN_TONE[s.result].tone}>{SCAN_TONE[s.result].text}</Chip>}
                />
              ))}
            </ul>
          )}
          {data.lastScanAt && <p className="mt-1.5 text-right text-[0.7rem] text-stone-500">Last scan {ago(data.lastScanAt, now)}</p>}
        </div>
      )}
    </div>
  )
}

function VvipBody({ data, currency }: { data: MonitorVvip; currency: string }) {
  if (data.tablesTotal === 0) return <Quiet>No VVIP tables are set up for this event.</Quiet>
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={data.seated} title="Seated" tone="good" />
        <Mini value={data.checkedIn} title="Arrived" tone="accent" />
        <Mini value={data.confirmed} title="Confirmed" />
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between text-xs text-stone-500">
          <span>Tables booked</span>
          <span className="tabular-nums">{data.tablesBooked} / {data.tablesTotal} · {formatMoney(data.tabOutstanding, currency)} on open tabs</span>
        </div>
        <ProgressBar value={data.tablesBooked} max={Math.max(data.tablesTotal, 1)} label="VVIP tables booked" />
      </div>
      {data.rows.length === 0 ? (
        <Quiet>No open table bookings.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {data.rows.map((r) => (
            <Row
              key={r.id}
              left={
                <>
                  <Primary>{r.tableLabel ?? "Table"} · {r.customerName ?? "Guest"}</Primary>
                  <Secondary>{r.packageName}</Secondary>
                </>
              }
              mid={`Tab ${formatMoney(r.tabBalance, currency)}`}
              right={<Chip tone={r.status === "seated" ? "good" : r.status === "checked_in" ? "accent" : "neutral"}>{label(r.status)}</Chip>}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function ShishaBody({ data, currency, now }: { data: MonitorShisha; currency: string; now: number }) {
  const sessions = useMemo(
    () =>
      data.sessions
        .map((s) => {
          const remaining = liveRemainingSeconds(s, now)
          return { ...s, remaining, status: deriveDisplayStatus(remaining, s.paused, data.refillThresholdMinutes) }
        })
        .sort((a, b) => a.remaining - b.remaining),
    [data.sessions, data.refillThresholdMinutes, now],
  )
  const attention = sessions.filter((s) => s.status === "refill" || s.status === "expired").length
  const tone: Record<string, Tone> = { active: "good", refill: "warn", expired: "bad", paused: "neutral" }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={`${data.devicesInUse}/${data.devicesTotal}`} title="Hookahs in use" tone="accent" />
        <Mini value={attention} title="Need attention" tone={attention > 0 ? "warn" : "neutral"} />
        <Mini value={data.requestsOpen} title="Open requests" tone={data.requestsWaiting > 0 ? "warn" : "neutral"} />
      </div>
      <p className="text-xs text-stone-500">
        {data.todaySessions} session{data.todaySessions === 1 ? "" : "s"} today · {formatMoney(data.todayRevenue, currency)}
        {data.devicesMaintenance > 0 ? ` · ${data.devicesMaintenance} in maintenance` : ""}
      </p>
      {sessions.length === 0 ? (
        <Quiet>No live sessions.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {sessions.slice(0, 12).map((s) => (
            <Row
              key={s.id}
              left={
                <>
                  <Primary>{s.deviceCode} · {s.flavourName}</Primary>
                  <Secondary>{[s.stationName, s.customerName].filter(Boolean).join(" · ") || "Walk-in"}</Secondary>
                </>
              }
              mid={<span className="font-mono text-sm tabular-nums text-stone-900">{s.status === "expired" ? "Time up" : mmss(s.remaining)}</span>}
              right={<Chip tone={tone[s.status]}>{s.status === "refill" ? "Refill due" : label(s.status)}</Chip>}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

const ORDER_TONE: Record<string, Tone> = {
  awaiting_acceptance: "warn",
  scheduled: "neutral",
  placed: "accent",
  preparing: "accent",
  ready: "good",
  out_for_delivery: "good",
}

function OrdersBody({ data, currency, now, timezone }: { data: MonitorOrders; currency: string; now: number; timezone: string }) {
  const tiles: Array<[string, string, Tone]> = [
    ["awaiting_acceptance", "To accept", "warn"],
    ["preparing", "Preparing", "accent"],
    ["ready", "Ready", "good"],
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {tiles.map(([key, title, tone]) => (
          <Mini key={key} value={data.byStatus[key] ?? 0} title={title} tone={(data.byStatus[key] ?? 0) > 0 ? tone : "neutral"} />
        ))}
      </div>
      <p className="text-xs text-stone-500">
        {data.todayCount} order{data.todayCount === 1 ? "" : "s"} today · {formatMoney(data.todayValue, currency)}
        {data.oldestWaitingMinutes !== null ? ` · longest wait ${data.oldestWaitingMinutes} min` : ""}
      </p>
      {data.rows.length === 0 ? (
        <Quiet>No open orders.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {data.rows.map((o) => (
            <Row
              key={o.id}
              left={
                <>
                  <Primary>{o.orderNumber} · {o.customerName ?? "Customer"}</Primary>
                  <Secondary>{label(o.fulfilment)}{o.tableLabel ? ` · ${o.tableLabel}` : ""} · {formatMoney(o.total, currency)}</Secondary>
                </>
              }
              mid={o.status === "scheduled" && o.scheduledFor ? `for ${clock(o.scheduledFor, timezone)}` : ago(o.createdAt, now)}
              right={<Chip tone={ORDER_TONE[o.status] ?? "neutral"}>{label(o.status === "awaiting_acceptance" ? "to accept" : o.status)}</Chip>}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function QueueBody({ data, now }: { data: MonitorQueue; now: number }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={data.waiting} title="Waiting" tone={data.waiting > 0 ? "accent" : "neutral"} />
        <Mini value={data.called} title="Being served" tone="good" />
        <Mini value={data.doneToday} title="Done today" />
      </div>
      {data.longestWaitMinutes !== null && <p className="text-xs text-stone-500">Longest wait {data.longestWaitMinutes} min</p>}
      {data.rows.length === 0 ? (
        <Quiet>Nobody in the queue.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {data.rows.map((e) => (
            <Row
              key={e.id}
              left={
                <>
                  <Primary>{e.label} · {e.customerName ?? "Customer"}</Primary>
                  <Secondary>{e.serviceName}</Secondary>
                </>
              }
              mid={ago(e.joinedAt, now)}
              right={<Chip tone={e.status === "called" ? "good" : "neutral"}>{e.status === "called" ? "Called" : "Waiting"}</Chip>}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function BookingBody({ data, timezone }: { data: MonitorBooking; timezone: string }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={data.upcoming} title="Still to come" tone="accent" />
        <Mini value={data.completed} title="Completed" tone="good" />
        <Mini value={data.needsAttention} title="Needs action" tone={data.needsAttention > 0 ? "warn" : "neutral"} />
      </div>
      <p className="text-xs text-stone-500">{data.total} booked today{data.cancelled > 0 ? ` · ${data.cancelled} cancelled` : ""}</p>
      {data.rows.length === 0 ? (
        <Quiet>No more appointments today.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {data.rows.map((b) => (
            <Row
              key={b.id}
              left={
                <>
                  <Primary>{b.customerName ?? "Customer"}</Primary>
                  <Secondary>{b.serviceName} · {b.staffName}</Secondary>
                </>
              }
              right={<span className="font-mono text-sm tabular-nums text-stone-900">{clock(b.startTime, timezone)}</span>}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function WalletBody({ data, currency, now }: { data: MonitorWallet; currency: string; now: number }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Mini value={formatMoney(data.loadedToday, currency)} title="Loaded today" tone="good" />
        <Mini value={formatMoney(data.spentToday, currency)} title="Spent today" tone="accent" />
        <Mini value={formatMoney(data.inWallets, currency)} title="In wallets" />
      </div>
      {data.rows.length === 0 ? (
        <Quiet>No wallet activity yet.</Quiet>
      ) : (
        <ul className="space-y-1.5">
          {data.rows.map((r) => (
            <Row
              key={r.id}
              left={
                <>
                  <Primary>{r.customerName}</Primary>
                  <Secondary>{r.description ?? label(r.entryType)}</Secondary>
                </>
              }
              mid={ago(r.createdAt, now)}
              right={
                <span className={`text-sm font-semibold tabular-nums ${r.direction === "credit" ? "text-emerald-600" : "text-stone-900"}`}>
                  {r.direction === "credit" ? "+" : "−"}
                  {formatMoney(r.amount, currency)}
                </span>
              }
            />
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// The monitor
// ---------------------------------------------------------------------------

export function MonitorView() {
  const [snap, setSnap] = useState<MonitorSnapshot | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [paused, setPaused] = useState(false)
  const [eventId, setEventId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [fullscreen, setFullscreen] = useState(false)
  const [lastOkAt, setLastOkAt] = useState<number | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  /** A refresh was asked for while one was running (e.g. the viewer switched event): run once more when it ends. */
  const rerun = useRef(false)
  const eventIdRef = useRef<string | null>(null)
  eventIdRef.current = eventId

  const refresh = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      rerun.current = true
      return
    }
    inFlight.current = true
    setLoading(true)
    try {
      const res = await loadMonitor(eventIdRef.current)
      if (res.ok) {
        setSnap(res.snapshot)
        setFatal(null)
        setRefreshFailed(false)
        setLastOkAt(Date.now())
      } else if (!snap) {
        setFatal(res.error)
      } else {
        setRefreshFailed(true)
      }
    } catch {
      // Network drop or a deploy in flight: keep the last good board and say so.
      setRefreshFailed(true)
    } finally {
      inFlight.current = false
      setLoading(false)
      if (rerun.current) {
        rerun.current = false
        void refresh()
      }
    }
    // `snap` is only read to choose between "first load failed" and "keep showing the old board".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // First load, and a reload whenever the viewer picks a different event.
  useEffect(() => {
    void refresh()
  }, [eventId, refresh])

  // Poll while visible and not paused; catch up the moment the tab returns.
  useEffect(() => {
    if (paused) return
    const tick = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    const id = setInterval(tick, POLL_MS)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [paused, refresh])

  // 1-second clock for timers and "x ago".
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen?.()
  }

  const tz = snap?.timezone ?? "Africa/Johannesburg"
  const stale = lastOkAt !== null && now - lastOkAt > STALE_MS

  // ---- KPI strip: built only from the sections that exist --------------------------------
  const kpis = useMemo(() => {
    if (!snap) return []
    const out: Array<{ key: string; title: string; value: string; sub?: string; tone?: Tone; icon: string }> = []
    const { events, vvip, shisha, orders, queue, booking, wallet, currency } = snap
    if (events?.event) {
      out.push({ key: "ev-in", title: "Checked in", value: String(events.admitted), sub: `of ${events.sold} sold`, tone: "good", icon: "user-check" })
      if (events.gross !== null) out.push({ key: "ev-rev", title: "Ticket sales", value: formatMoney(events.gross - (events.refunded ?? 0), currency), sub: events.event.name, icon: "ticket" })
    }
    if (vvip && vvip.tablesTotal > 0) out.push({ key: "vv", title: "VVIP seated", value: `${vvip.seated}/${vvip.tablesBooked}`, sub: "booked tables", icon: "crown" })
    if (shisha) out.push({ key: "sh", title: "Hookahs live", value: `${shisha.devicesInUse}/${shisha.devicesTotal}`, sub: `${shisha.requestsOpen} open request${shisha.requestsOpen === 1 ? "" : "s"}`, icon: "smoking" })
    if (orders) out.push({ key: "or", title: "Open orders", value: String(orders.open), sub: orders.oldestWaitingMinutes !== null ? `oldest ${orders.oldestWaitingMinutes} min` : "all clear", tone: orders.byStatus.awaiting_acceptance ? "warn" : "neutral", icon: "bag-shopping" })
    if (queue) out.push({ key: "qu", title: "In queue", value: String(queue.waiting), sub: queue.longestWaitMinutes !== null ? `longest ${queue.longestWaitMinutes} min` : `${queue.called} being served`, icon: "hourglass-half" })
    if (booking) out.push({ key: "bk", title: "Still to come", value: String(booking.upcoming), sub: `${booking.total} booked today`, icon: "calendar-check" })
    if (wallet) out.push({ key: "wa", title: "Wallet spend today", value: formatMoney(wallet.spentToday, currency), sub: `${formatMoney(wallet.loadedToday, currency)} loaded`, icon: "wallet" })
    return out
  }, [snap])

  if (!snap) {
    return fatal ? (
      <EmptyState icon="chart-line" title="Nothing to monitor yet">{fatal}</EmptyState>
    ) : (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${PANEL} h-24 animate-pulse`} />
          ))}
        </div>
        <div className={`${PANEL} h-64 animate-pulse`} />
      </div>
    )
  }

  const { available, errors, currency } = snap
  const showPicker = available.includes("events") && (snap.events?.choices.length ?? 0) > 1

  const body = (key: MonitorSectionKey): ReactNode => {
    switch (key) {
      case "events":
        return snap.events && <EventsBody data={snap.events} snap={snap} now={now} />
      case "vvip":
        return snap.vvip && <VvipBody data={snap.vvip} currency={currency} />
      case "shisha":
        return snap.shisha && <ShishaBody data={snap.shisha} currency={currency} now={now} />
      case "orders":
        return snap.orders && <OrdersBody data={snap.orders} currency={currency} now={now} timezone={tz} />
      case "queue":
        return snap.queue && <QueueBody data={snap.queue} now={now} />
      case "booking":
        return snap.booking && <BookingBody data={snap.booking} timezone={tz} />
      case "wallet":
        return snap.wallet && <WalletBody data={snap.wallet} currency={currency} now={now} />
    }
  }

  const scope = (key: MonitorSectionKey): string =>
    key === "events" || key === "vvip" ? (snap.events?.event ? `This event: ${snap.events.event.name}` : "Event") : "Venue-wide, all day"

  const live = !refreshFailed && !stale && !paused

  return (
    <div ref={rootRef} className={`space-y-5 ${fullscreen ? "min-h-screen overflow-auto bg-admin-body p-5" : ""}`}>
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-stone-900 [font-family:var(--font-space-grotesk)]">
            {snap.tenantName || "Monitor"}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.68rem] font-semibold ${
                live ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"
              }`}
              role="status"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-amber-500"}`} />
              {paused ? "Paused" : refreshFailed || stale ? "Connection lost" : "Live"}
            </span>
          </h2>
          <p className="text-xs tabular-nums text-stone-500">
            {clock(now, tz, true)} · updated {lastOkAt ? ago(new Date(lastOkAt).toISOString(), now) : "…"}
            {refreshFailed ? " · showing the last good data" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showPicker && snap.events && (
            <select
              aria-label="Event to monitor"
              value={snap.events.event?.id ?? ""}
              onChange={(e) => setEventId(e.target.value)}
              className={`rounded-full border border-stone-200 bg-transparent px-3 py-1.5 text-xs font-semibold text-stone-700 ${FOCUS}`}
            >
              {snap.events.choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button type="button" className={BTN_GHOST} onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
            <Icon name={paused ? "play" : "pause"} /> {paused ? "Resume" : "Pause"}
          </button>
          <button type="button" className={BTN_GHOST} onClick={() => void refresh()} disabled={loading}>
            <Icon name="rotate" className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button type="button" className={BTN_GHOST} onClick={toggleFullscreen}>
            <Icon name={fullscreen ? "compress" : "expand"} /> {fullscreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>

      {/* ---- Event strip ---- */}
      {snap.events?.event && (
        <div className={`${WELL} flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2.5 text-sm text-stone-600`}>
          <span className="font-semibold text-stone-900">{snap.events.event.name}</span>
          {snap.events.event.location && (
            <span><Icon name="location-dot" className="mr-1.5 text-stone-400" />{snap.events.event.location}</span>
          )}
          <span>
            <Icon name="clock" className="mr-1.5 text-stone-400" />
            {clock(snap.events.event.startTime, tz)}
            {snap.events.event.endTime ? ` – ${clock(snap.events.event.endTime, tz)}` : ""}
          </span>
          <EventPhase start={snap.events.event.startTime} end={snap.events.event.endTime} status={snap.events.event.status} now={now} />
        </div>
      )}

      {/* ---- KPIs ---- */}
      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <Kpi key={k.key} title={k.title} value={k.value} sub={k.sub} tone={k.tone} icon={k.icon} />
          ))}
        </div>
      )}

      {/* ---- Jump links, only when there is more than one section ---- */}
      {available.length > 2 && !fullscreen && (
        <nav aria-label="Monitor sections" className="flex flex-wrap gap-2">
          {available.map((k) => (
            <a key={k} href={`#monitor-${k}`} className={`${BTN_GHOST} no-underline`}>
              <Icon name={SECTION_ICON[k]} /> {MONITOR_SECTION_LABEL[k]}
            </a>
          ))}
        </nav>
      )}

      {/* ---- Sections ---- */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {available.map((key) => (
          <Card key={key} id={`monitor-${key}`} section={key} scope={scope(key)} error={errors[key]}>
            {body(key)}
          </Card>
        ))}
      </div>
    </div>
  )
}

function EventPhase({ start, end, status, now }: { start: string; end: string | null; status: string; now: number }) {
  const s = new Date(start).getTime()
  const e = end ? new Date(end).getTime() : s + 12 * 3_600_000
  if (status === "ended" || now > e) return <Chip>Ended</Chip>
  if (now < s) {
    const mins = Math.ceil((s - now) / 60_000)
    return <Chip tone="accent">{mins >= 120 ? `Starts in ${Math.floor(mins / 60)}h` : `Starts in ${mins} min`}</Chip>
  }
  return <Chip tone="good">Happening now</Chip>
}
