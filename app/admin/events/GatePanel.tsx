"use client"

// app/admin/events/GatePanel.tsx
//
// Door check-in (the Rands "Monitor" view), styled as an "express scanner":
// a dark, phone-sized scanner device on the left and a live door-status board
// on the right.
//
// The scan field keeps focus, so a hardware QR scanner (which types the code and
// presses Enter) or a person typing a ticket number both work. Every result,
// including failures, is kept in the event's scan log by the database.
//
// The viewfinder is the main stage: while idle a line sweeps up and down inside
// the brackets; when a scan comes back, a full-colour verdict takes over the
// viewfinder with a draining timer bar, then it hands back to the sweeping line.
// Tapping the verdict dismisses it early.

import { DayList } from "./DayList"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { checkInTicket, loadGate } from "./actions"
import { formatClock, formatEventDate } from "./format"
import type { CheckInResult, EventScan, EventSummary, GateSnapshot, ScanResult } from "./types"
import { EmptyState, Icon } from "./ui"

type Tone = "admit" | "warn" | "alarm" | "closed"

const VERDICT: Record<ScanResult, { label: string; note: string; icon: string; tone: Tone }> = {
  valid: { label: "ADMIT", note: "Let them through", icon: "check", tone: "admit" },
  duplicate: { label: "ALREADY USED", note: "All entries on this ticket are used", icon: "rotate-left", tone: "warn" },
  invalid: { label: "NOT FOUND", note: "No ticket matches this code", icon: "xmark", tone: "alarm" },
  wrong_day: { label: "NOT VALID TODAY", note: "This pass doesn't cover today", icon: "calendar-xmark", tone: "alarm" },
  wrong_event: { label: "WRONG EVENT", note: "This ticket is for another event", icon: "calendar-xmark", tone: "alarm" },
  cancelled: { label: "CANCELLED", note: "Ticket was cancelled or refunded", icon: "ban", tone: "alarm" },
  event_closed: { label: "GATES CLOSED", note: "Event has ended, no entry", icon: "lock", tone: "closed" },
}

const TONE: Record<Tone, { surface: string; pill: string; dot: string }> = {
  admit: { surface: "bg-[#0E7C66] text-white", pill: "bg-success-soft text-success-strong", dot: "bg-emerald-400" },
  warn: { surface: "bg-[#B45309] text-white", pill: "bg-warn-soft text-warn-strong", dot: "bg-amber-400" },
  alarm: { surface: "bg-[#C2410C] text-white", pill: "bg-danger-soft text-danger", dot: "bg-orange-500" },
  closed: { surface: "bg-zinc-700 text-white", pill: "bg-tint text-ink-soft", dot: "bg-zinc-400" },
}

/** How long a verdict stays on screen before the viewfinder returns to idle. */
const RESULT_MS_GOOD = 2_600
const RESULT_MS_BAD = 6_000

export function GatePanel({
  events,
  loadError,
  selectedId,
  onSelect,
  timezone,
  onScanned,
  onGoToEvents,
}: {
  events: EventSummary[] | null
  loadError: string | null
  selectedId: string | null
  onSelect: (id: string) => void
  timezone: string
  onScanned: () => Promise<void>
  onGoToEvents: () => void
}) {
  const open = useMemo(() => (events ?? []).filter((e) => e.status === "active"), [events])
  const event = open.find((e) => e.id === selectedId) ?? open[0] ?? null

  const [code, setCode] = useState("")
  const [gate, setGate] = useState("Main gate")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<CheckInResult | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [snap, setSnap] = useState<GateSnapshot | null>(null)
  const [online, setOnline] = useState(true)
  const [soundOn, setSoundOn] = useState(true)
  const [admittedHere, setAdmittedHere] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const audio = useRef<AudioContext | null>(null)

  const refreshSnap = useCallback(async () => {
    if (!event) return
    const res = await loadGate(event.id)
    setOnline(res.ok)
    if (res.ok) setSnap(res.data)
  }, [event])

  useEffect(() => {
    setSnap(null)
    setResult(null)
    setAdmittedHere(0)
    void refreshSnap()
    // Other gates may be scanning too, so keep the counts and feed fresh.
    const id = setInterval(() => void refreshSnap(), 10_000)
    return () => clearInterval(id)
  }, [refreshSnap])

  useEffect(() => { input.current?.focus() }, [event?.id])

  const dismiss = useCallback(() => {
    setResult(null)
    setScanError(null)
    input.current?.focus({ preventScroll: true })
  }, [])

  // Hand the viewfinder back to the sweeping line after a while.
  useEffect(() => {
    if (!result && !scanError) return
    const good = result?.success === true
    const t = setTimeout(dismiss, good ? RESULT_MS_GOOD : RESULT_MS_BAD)
    return () => clearTimeout(t)
  }, [result, scanError, dismiss])

  function feedback(ok: boolean) {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(ok ? 60 : [120, 60, 120])
    if (!soundOn) return
    try {
      audio.current ??= new AudioContext()
      const ctx = audio.current
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = ok ? "sine" : "square"
      osc.frequency.value = ok ? 1320 : 220
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (ok ? 0.15 : 0.45))
      osc.connect(gain).connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.5)
    } catch {
      // Audio is a nice-to-have; ignore browsers that block it.
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const value = code.trim().toUpperCase()
    if (!event || !value || busy) return
    setBusy(true)
    setScanError(null)
    setResult(null)
    const res = await checkInTicket(event.id, value, gate.trim() || null)
    setBusy(false)
    setCode("")
    if (res.ok) {
      setOnline(true)
      setResult(res.data)
      feedback(res.data.success)
      if (res.data.success) setAdmittedHere((n) => n + 1)
      await Promise.all([refreshSnap(), res.data.success ? onScanned() : Promise.resolve()])
    } else {
      setScanError(res.error)
      feedback(false)
    }
    input.current?.focus()
  }

  if (loadError) return <EmptyState icon="triangle-exclamation" title="Couldn't load events">{loadError}</EmptyState>
  if (events === null) return <div className="h-[720px] animate-pulse rounded-[2rem] bg-zinc-500/10" aria-busy="true" />
  if (!event) {
    return (
      <EmptyState
        icon="qrcode"
        title="No event is open for check-in"
        action={
          <button type="button" onClick={onGoToEvents} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white">
            Go to Events
          </button>
        }
      >
        The gate opens when an event is on sale.
      </EmptyState>
    )
  }

  const sold = snap?.sold ?? event.ticketTypes.reduce((n, t) => n + t.sold, 0)
  const admitted = snap?.admitted ?? 0
  const pct = sold > 0 ? Math.min(100, Math.round((admitted / sold) * 100)) : 0
  const recent = snap?.recent ?? []

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      {/* Scanner device */}
      <section
        aria-label="Gate scanner"
        className="relative mx-auto flex min-h-[720px] w-full flex-col overflow-hidden bg-zinc-900 text-white sm:max-w-sm sm:rounded-[2rem] sm:border-8 sm:border-zinc-800 sm:shadow-2xl lg:mx-0 lg:shrink-0"
      >
        <header className="flex flex-col gap-3 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label htmlFor="gate-event" className="sr-only">Event</label>
              <select
                id="gate-event"
                value={event.id}
                onChange={(e) => onSelect(e.target.value)}
                className="w-full truncate bg-transparent text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))]"
              >
                {open.map((e) => (
                  <option key={e.id} value={e.id} className="text-zinc-900">{e.name}</option>
                ))}
              </select>
              {event.days.length ? <DayList days={event.days} timezone={timezone} className="text-zinc-400" /> : <p className="text-xs text-zinc-400">{formatEventDate(event.startTime, timezone)}</p>}
            </div>
            <span
              className={`flex shrink-0 items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-medium ${online ? "text-emerald-300" : "text-orange-300"}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${online ? "animate-pulse bg-emerald-400" : "bg-orange-400"}`} aria-hidden="true" />
              {online ? "Online" : "Offline"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="gate-name" className="sr-only">This gate</label>
            <input
              id="gate-name"
              value={gate}
              onChange={(e) => setGate(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-medium text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))]"
            />
            <div className="rounded-lg bg-zinc-950 px-3 py-1.5 text-right">
              <p className="font-mono text-base font-semibold leading-tight">{admittedHere}</p>
              <p className="text-[11px] leading-tight text-zinc-400">admitted here</p>
            </div>
          </div>
        </header>

        <Viewfinder
          busy={busy}
          result={result}
          error={scanError}
          timezone={timezone}
          soundOn={soundOn}
          onToggleSound={() => setSoundOn((s) => !s)}
          onDismiss={dismiss}
        />

        <form onSubmit={submit} className="flex gap-2 px-4 pt-3" autoComplete="off">
          <label htmlFor="gate-code" className="sr-only">Scan or type a ticket number</label>
          <input
            id="gate-code"
            ref={input}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Scan or type TKT-XXXXXXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            // A scanner types fast and presses Enter; refocusing keeps the next scan ready.
            onBlur={() => setTimeout(() => { if (document.activeElement === document.body) input.current?.focus() }, 50)}
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 font-mono text-sm uppercase text-white placeholder:normal-case placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))]"
          />
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="rounded-lg bg-white px-4 text-sm font-semibold text-zinc-900 disabled:opacity-50"
          >
            {busy ? "…" : "Check"}
          </button>
        </form>

        <div className="px-4 pb-4 pt-3">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">Last scans</p>
          <ul className="flex flex-col gap-1 text-sm">
            {recent.length === 0 ? (
              <li className="text-xs text-zinc-500">Nothing scanned yet</li>
            ) : (
              recent.slice(0, 3).map((s) => <MiniRow key={s.id} scan={s} timezone={timezone} />)
            )}
          </ul>
        </div>
      </section>

      {/* Door status board */}
      <aside className="flex w-full flex-col gap-5 lg:flex-1">
        <section aria-labelledby="door-h" className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-line">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="door-h" className="text-base font-semibold text-ink">Door status</h2>
            <p className="text-xs text-ink-muted">all gates, live</p>
          </div>
          <div className="mt-4 flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-4xl font-semibold tracking-tight text-ink">
                {snap ? admitted : "–"}
                <span className="text-xl text-ink-muted"> / {sold}</span>
              </p>
              <p className="text-sm text-ink-muted">tickets checked in</p>
            </div>
            <p className="font-mono text-sm text-ink-muted">{pct}%</p>
          </div>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-tint"
            role="progressbar"
            aria-label="Checked in"
            aria-valuemin={0}
            aria-valuemax={sold}
            aria-valuenow={admitted}
          >
            <div className="h-full rounded-full bg-[var(--sb-accent,var(--color-admin-accent))] transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          <RejectionBreakdown failed={snap?.failed ?? 0} recent={recent} />
        </section>

        <section aria-labelledby="log-h" className="rounded-2xl bg-card shadow-sm ring-1 ring-line">
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 id="log-h" className="text-base font-semibold text-ink">Scan log</h2>
            <span className="text-xs text-ink-muted">refreshes every 10s</span>
          </div>
          <div className="mt-3 max-h-96 overflow-y-auto">
            {!snap ? (
              <div className="mx-5 mb-5 h-24 animate-pulse rounded-xl bg-tint" aria-busy="true" />
            ) : recent.length === 0 ? (
              <p className="px-5 pb-5 pt-2 text-sm text-ink-muted">No scans yet. Scan a ticket or type its number.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2 font-medium">Time</th>
                    <th scope="col" className="py-2 font-medium">Ticket</th>
                    <th scope="col" className="px-5 py-2 text-right font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {recent.map((s) => (
                    <tr key={s.id}>
                      <td className="px-5 py-2 font-mono text-xs text-ink-muted">{formatClock(s.scannedAt, timezone)}</td>
                      <td className="py-2 font-mono text-xs text-ink">{s.ticketNumber ?? "Unknown code"}</td>
                      <td className="px-5 py-2 text-right"><ResultPill result={s.result} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </aside>
    </div>
  )
}

/**
 * The viewfinder. Idle: brackets + a line sweeping up and down.
 * Busy: the line speeds up. Result / error: a full-colour verdict covers it.
 */
function Viewfinder({
  busy,
  result,
  error,
  timezone,
  soundOn,
  onToggleSound,
  onDismiss,
}: {
  busy: boolean
  result: CheckInResult | null
  error: string | null
  timezone: string
  soundOn: boolean
  onToggleSound: () => void
  onDismiss: () => void
}) {
  const verdict = result ? VERDICT[result.result] : null
  const showing = Boolean(error || verdict)
  const tone = error ? TONE.alarm : verdict ? TONE[verdict.tone] : null
  const duration = result?.success ? RESULT_MS_GOOD : RESULT_MS_BAD

  // Screen readers get the outcome once, without hearing the idle text change.
  const announce = error ? `Couldn't check in. ${error}` : verdict && result ? `${verdict.label}. ${result.message}` : ""

  const multiEntry = result?.entriesAllowed !== undefined && result.entriesAllowed > 1

  return (
    <div className="relative mx-4 min-h-[330px] flex-1 overflow-hidden rounded-2xl bg-zinc-950">
      <style>{`
        @keyframes gate-sweep { 0% { top: 4%; } 50% { top: 94%; } 100% { top: 4%; } }
        .gate-sweep-line { animation: gate-sweep 2.6s ease-in-out infinite; }
        .gate-sweep-line[data-busy="true"] { animation-duration: 0.8s; }
        @keyframes gate-pop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
        .gate-pop { animation: gate-pop .18s ease-out both; }
        @keyframes gate-drain { from { transform: scaleX(1); } to { transform: scaleX(0); } }
        .gate-drain { animation: gate-drain linear forwards; transform-origin: left; }
        @media (prefers-reduced-motion: reduce) {
          .gate-sweep-line { animation: none; top: 50%; }
          .gate-pop, .gate-drain { animation: none; }
        }
      `}</style>

      <div className="sr-only" role="status" aria-live="assertive" aria-atomic="true">{announce}</div>

      {/* Idle viewfinder */}
      <div aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#3f3f46_0%,#09090b_75%)] opacity-40" />
        <div className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2">
          <span className="absolute left-0 top-0 h-9 w-9 rounded-tl-xl border-l-4 border-t-4 border-white" />
          <span className="absolute right-0 top-0 h-9 w-9 rounded-tr-xl border-r-4 border-t-4 border-white" />
          <span className="absolute bottom-0 left-0 h-9 w-9 rounded-bl-xl border-b-4 border-l-4 border-white" />
          <span className="absolute bottom-0 right-0 h-9 w-9 rounded-br-xl border-b-4 border-r-4 border-white" />
          {!showing && (
            <span
              data-busy={busy}
              className="gate-sweep-line absolute left-3 right-3 h-0.5 rounded bg-emerald-400 shadow-[0_0_12px_2px_rgba(52,211,153,.6)]"
            />
          )}
        </div>
        <p className="absolute inset-x-0 bottom-4 text-center text-sm text-zinc-300">
          {busy ? "Checking…" : "Ready to scan"}
        </p>
      </div>

      <div className="absolute right-3 top-3">
        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundOn}
          aria-label={soundOn ? "Mute scan beep" : "Turn on scan beep"}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--sb-accent,var(--color-admin-accent))]"
        >
          <Icon name={soundOn ? "volume-high" : "volume-xmark"} />
        </button>
      </div>

      {/* Verdict overlay */}
      {showing && tone && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss result and scan next"
          className={`gate-pop absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center ${tone.surface}`}
        >
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/15">
            <Icon name={error ? "triangle-exclamation" : verdict!.icon} className="text-4xl" />
          </span>
          <p className="text-3xl font-bold tracking-tight">{error ? "CAN'T CHECK" : verdict!.label}</p>

          {error ? (
            <p className="text-sm text-white/85">{error}</p>
          ) : multiEntry && result!.success ? (
            <p className="rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">
              Entry {result!.entriesUsed} of {result!.entriesAllowed}
            </p>
          ) : (
            <p className="text-pretty text-sm text-white/85">{result!.message || verdict!.note}</p>
          )}

          {result && (result.ticketNumber || result.ticketType || result.holder || result.seat) && (
            <dl className="mt-2 flex w-full flex-col gap-1 rounded-xl bg-black/20 p-3 text-left text-sm">
              {result.ticketNumber && (
                <div className="flex justify-between gap-2"><dt className="text-white/70">Ticket</dt><dd className="font-mono font-medium">{result.ticketNumber}</dd></div>
              )}
              {result.ticketType && (
                <div className="flex justify-between gap-2"><dt className="text-white/70">Type</dt><dd className="font-medium">{result.ticketType}</dd></div>
              )}
              {result.holder && (
                <div className="flex justify-between gap-2"><dt className="text-white/70">Holder</dt><dd className="truncate font-medium">{result.holder}</dd></div>
              )}
              {result.seat && (
                <div className="flex justify-between gap-2"><dt className="text-white/70">Seat</dt><dd className="font-medium">{result.seat}</dd></div>
              )}
              {result.result === "duplicate" && result.lastScannedAt && (
                <div className="flex justify-between gap-2"><dt className="text-white/70">First scanned</dt><dd className="font-mono font-medium">{formatClock(result.lastScannedAt, timezone)}</dd></div>
              )}
            </dl>
          )}

          <p className="mt-1 text-xs text-white/70">Tap anywhere to scan next</p>
          <span className="absolute inset-x-0 bottom-0 h-1 bg-white/20" aria-hidden="true">
            <span
              key={`${result?.ticketNumber ?? ""}-${error ?? ""}-${result?.result ?? ""}`}
              className="gate-drain block h-full bg-white/80"
              style={{ animationDuration: `${duration}ms` }}
            />
          </span>
        </button>
      )}
    </div>
  )
}

function ResultPill({ result }: { result: ScanResult }) {
  const v = VERDICT[result]
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[v.tone].pill}`}>{v.label}</span>
  )
}

function RejectionBreakdown({ failed, recent }: { failed: number; recent: EventScan[] }) {
  const counts = recent.reduce<Partial<Record<ScanResult, number>>>((acc, s) => {
    if (s.result !== "valid") acc[s.result] = (acc[s.result] ?? 0) + 1
    return acc
  }, {})
  const entries = Object.entries(counts) as [ScanResult, number][]

  return (
    <div className="mt-5 flex flex-col gap-2 border-t border-zinc-100 pt-4">
      <p className="text-xs text-zinc-500">
        <span className={`font-mono font-semibold ${failed > 0 ? "text-danger" : "text-ink-soft"}`}>{failed}</span> refused so far
        {entries.length > 0 && " · recent breakdown"}
      </p>
      {entries.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {entries.map(([r, c]) => (
            <span key={r} className="flex items-center gap-1.5">
              <ResultPill result={r} />
              <span className="font-mono text-zinc-600">{c}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function MiniRow({ scan, timezone }: { scan: EventScan; timezone: string }) {
  const v = VERDICT[scan.result]
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950 px-3 py-2">
      <span className="flex min-w-0 items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${TONE[v.tone].dot}`} aria-hidden="true" />
        <span className="truncate font-mono text-xs">{scan.ticketNumber ?? "Unknown code"}</span>
      </span>
      <span className="shrink-0 text-xs text-zinc-400">
        {v.label.toLowerCase()} · {formatClock(scan.scannedAt, timezone)}
      </span>
    </li>
  )
}
