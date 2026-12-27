"use client"

// app/scan/[slug]/ExpressScanner.tsx
//
// The Express scanner: camera first, built for queues. Chosen per tenant in
// Settings > Event settings > Scanner. The Classic scanner (ScannerApp.tsx) is untouched in spirit:
// both go through the same server actions, so a check-in is counted by the same database function.
//
// Why it is fast:
//   - the camera is already open when the page loads and STAYS open between tickets
//   - the phone's native QR decoder is used when it has one (camera.ts)
//   - a different ticket scanned while a green result is still showing takes over at once
//   - the numbers and the feed update from the check-in's own answer; nothing waits on a refresh
//   - the server reuses the tenant lookup for a few seconds (data.ts authorizeScan)
// A refusal (duplicate, cancelled, invalid...) stays on screen until tapped, unless the tenant sets a timer.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react"
import { loadScanEvents, loadScanSnapshot, submitScan } from "./actions"
import { startCamera, preloadQrLibrary, type CameraHandle } from "@/lib/scanner/camera"
import { audioContext, feedback, pickDefault, store, tick, TITLES, unlockAudio, windowOf, type EventWindow } from "./shared"
import { clockTime, eventStamp } from "./time"
import type { ScanEvent, ScanOutcome, ScanSnapshot, ScanTenant } from "./types"
import { NOT_PAIRED } from "./types"
import "./express.css"

const SNAPSHOT_EVERY_MS = 8_000
const EVENTS_EVERY_MS = 30_000
const SAME_CODE_BLOCK_MS = 2_500

type Tab = "scan" | "activity" | "gate"
type Tone = "ok" | "used" | "err"

interface ResultView {
  /** Changes on every result so the sheet and its timer bar restart. */
  id?: number
  tone: Tone
  title: string
  message: string
  holder: string | null
  chip: string | null
  rows: Array<[string, string]>
  /** null = stays until tapped */
  ms: number | null
}

const TONE_ICON: Record<Tone, string> = {
  ok: "M5 12l5 5L20 7",
  used: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  err: "M6 6l12 12M18 6 6 18",
}

function Svg({ d, size = 20, width = 2 }: { d: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

const P = {
  scan: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10",
  clock: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  gate: "M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2 21h16M12 12h.01M16 8h4v13",
  keyboard: "M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
  torch: "M8 2h8l-1 6H9zM9 8v12a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1V8",
  flip: "M20 7h-3l-2-2H9L7 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1zM9 13a3 3 0 0 1 5-2M15 13a3 3 0 0 1-5 2",
  chevron: "m6 9 6 6 6-6",
  refresh: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5",
}

function describe(o: ScanOutcome, eventName: string, tz: string, showHolder: boolean, successMs: number, refusalMs: number): ResultView {
  const tone: Tone = o.success ? "ok" : o.result === "duplicate" ? "used" : "err"
  const rows: ResultView["rows"] = []
  if (o.seat) rows.push(["Seat", o.seat])
  if (o.ticketNumber) rows.push(["Ticket", o.ticketNumber])
  if (o.entriesAllowed && o.entriesAllowed > 1 && o.entriesUsed !== undefined) rows.push(["Entries", `${o.entriesUsed} of ${o.entriesAllowed}`])
  if (o.result === "duplicate" && o.lastScannedAt) rows.push(["Last scan", clockTime(o.lastScannedAt, tz)])
  if (rows.length > 0) rows.push(["Event", eventName])
  const chip = o.ticketType ? o.ticketType + (o.ticketCount && o.ticketCount > 1 ? ` ×${o.ticketCount}` : "") : null
  return {
    tone,
    title: TITLES[o.result],
    message: o.message || (o.success ? "Welcome!" : "Check-in refused"),
    holder: showHolder ? (o.holder ?? null) : null,
    chip,
    rows,
    ms: o.success ? successMs : refusalMs > 0 ? refusalMs : null,
  }
}

function failView(message: string, title = "CHECK-IN FAILED"): ResultView {
  return { tone: "err", title, message, holder: null, chip: null, rows: [], ms: null }
}

export function ExpressScanner({ tenant, initialEvents }: { tenant: ScanTenant; initialEvents: ScanEvent[] }) {
  const { slug, timezone, scanner } = tenant
  const opensBeforeMs = scanner.gateOpensMinutes * 60_000

  const [events, setEvents] = useState(initialEvents)
  const [eventId, setEventId] = useState("")
  const [gate, setGate] = useState(scanner.defaultGate ?? "Main Gate")
  const [forced, setForced] = useState(false)
  const [now, setNow] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>("scan")

  const [snap, setSnap] = useState<ScanSnapshot | null>(null)
  const [snapFailed, setSnapFailed] = useState(false)
  const [online, setOnline] = useState(true)
  const [visible, setVisible] = useState(true)

  const [result, setResult] = useState<ResultView | null>(null)
  const [checking, setChecking] = useState(false)
  const [cameraState, setCameraState] = useState<"starting" | "on" | "error">("starting")
  const [cameraError, setCameraError] = useState("")
  const [facing, setFacing] = useState<"environment" | "user">(scanner.camera === "front" ? "user" : "environment")
  const [torch, setTorch] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [manual, setManual] = useState("")
  const [feedFilter, setFeedFilter] = useState<"all" | "bad">("all")
  const [sound, setSound] = useState(scanner.sound)
  const [toast, setToast] = useState("")
  const [retry, setRetry] = useState(0)

  const hostRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<CameraHandle | null>(null)
  const busyRef = useRef(false)
  const stickyRef = useRef(false) // a refusal is waiting to be tapped
  const manualOpenRef = useRef(false)
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 })
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const snapRequest = useRef(0)
  const resultSeq = useRef(0)
  const processRef = useRef<(raw: string) => Promise<void>>(async () => {})
  const manualInput = useRef<HTMLInputElement>(null)

  const event = events.find((e) => e.id === eventId) ?? null
  const win: EventWindow = event && now !== null ? windowOf(event, now, opensBeforeMs) : "live"
  const canScan = event !== null && (win === "live" || forced)

  const flash = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(""), 2600)
  }, [])

  // ---- clock, remembered choices --------------------------------------------------------------
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const savedGate = store.get(`ndi-scan:${slug}:gate`)
    if (savedGate) setGate(savedGate)
  }, [slug])
  useEffect(() => {
    store.set(`ndi-scan:${slug}:gate`, gate)
  }, [slug, gate])

  useEffect(() => {
    if (now === null || events.some((e) => e.id === eventId)) return
    const saved = store.get(`ndi-scan:${slug}:event`)
    setEventId(saved && events.some((e) => e.id === saved) ? saved : pickDefault(events, now, opensBeforeMs))
    setForced(false)
  }, [events, eventId, now, slug, opensBeforeMs])

  const chooseEvent = (id: string) => {
    setEventId(id)
    setForced(false)
    setSnap(null)
    store.set(`ndi-scan:${slug}:event`, id)
  }

  // ---- numbers + feed (polled; each check-in also updates them straight away) -------------------
  const wantsSnapshot = scanner.showCounts || scanner.showFeed
  const refreshSnapshot = useCallback(async () => {
    if (!eventId || !wantsSnapshot) return
    const request = ++snapRequest.current
    try {
      const res = await loadScanSnapshot(slug, eventId)
      if (!res.ok && res.error === NOT_PAIRED) return window.location.reload()
      if (request !== snapRequest.current) return
      if (res.ok) {
        setSnap(res.data)
        setSnapFailed(false)
      } else setSnapFailed(true)
    } catch {
      if (request === snapRequest.current) setSnapFailed(true)
    }
  }, [slug, eventId, wantsSnapshot])

  useEffect(() => {
    setSnap(null)
    if (!eventId || !wantsSnapshot) return
    void refreshSnapshot()
    const id = setInterval(() => {
      if (!document.hidden) void refreshSnapshot()
    }, SNAPSHOT_EVERY_MS)
    return () => clearInterval(id)
  }, [eventId, refreshSnapshot, wantsSnapshot])

  const refreshEvents = useCallback(async () => {
    try {
      const res = await loadScanEvents(slug)
      if (res.ok) setEvents(res.data)
    } catch {
      /* keep what we have */
    }
  }, [slug])
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) void refreshEvents()
    }, EVENTS_EVERY_MS)
    return () => clearInterval(id)
  }, [refreshEvents])

  // ---- network, visibility, wake lock -----------------------------------------------------------
  useEffect(() => {
    setOnline(navigator.onLine)
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    const vis = () => setVisible(!document.hidden)
    window.addEventListener("online", up)
    window.addEventListener("offline", down)
    document.addEventListener("visibilitychange", vis)
    return () => {
      window.removeEventListener("online", up)
      window.removeEventListener("offline", down)
      document.removeEventListener("visibilitychange", vis)
    }
  }, [])

  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false
    const request = async () => {
      try {
        if (!("wakeLock" in navigator) || document.hidden) return
        const s = await navigator.wakeLock.request("screen")
        if (cancelled) void s.release()
        else sentinel = s
      } catch {
        /* optional */
      }
    }
    void request()
    const onVisible = () => {
      if (!document.hidden) void request()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisible)
      void sentinel?.release().catch(() => {})
    }
  }, [])

  // The first tap anywhere unlocks sound and vibration on phones that need a gesture.
  useEffect(() => {
    const unlock = () => {
      audioContext()
      unlockAudio()
    }
    document.addEventListener("pointerdown", unlock, { once: true })
    return () => document.removeEventListener("pointerdown", unlock)
  }, [])

  // ---- result sheet -------------------------------------------------------------------------------
  const dismissResult = useCallback(() => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current)
    dismissTimer.current = null
    stickyRef.current = false
    lastRef.current = { ...lastRef.current, at: Date.now() }
    setResult(null)
  }, [])

  const showResult = useCallback(
    (view: ResultView) => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current)
      stickyRef.current = view.ms === null
      lastRef.current = { ...lastRef.current, at: Date.now() }
      setResult({ ...view, id: ++resultSeq.current })
      dismissTimer.current = view.ms === null ? null : setTimeout(dismissResult, view.ms)
    },
    [dismissResult],
  )

  useEffect(
    () => () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current)
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    [],
  )

  // ---- the check-in ---------------------------------------------------------------------------------
  const processScan = useCallback(
    async (raw: string) => {
      if (!event) {
        busyRef.current = false
        showResult(failView("Choose an event before scanning.", "NO EVENT SELECTED"))
        return
      }
      setChecking(true)
      try {
        const res = await submitScan(slug, event.id, raw, gate)
        if (!res.ok && res.error === NOT_PAIRED) return window.location.reload()
        if (res.ok) {
          const o = res.data
          feedback(o.success, sound, scanner.vibrate)
          showResult(describe(o, event.name, timezone, scanner.showHolder, scanner.successMs, scanner.refusalMs))
          // Update the numbers and the feed from this answer; the next poll confirms them.
          const firstEntry = o.success && (o.entriesUsed === undefined || o.entriesUsed <= 1)
          const added = firstEntry ? Math.max(1, o.ticketCount ?? 1) : 0
          setSnap((s) =>
            s
              ? {
                  ...s,
                  admitted: s.admitted + added,
                  refused: s.refused + (o.success ? 0 : 1),
                  recent: [
                    { id: `local-${Date.now()}`, ticketNumber: o.ticketNumber ?? null, result: o.result, ticketType: o.ticketType ?? null, gate, scannedAt: new Date().toISOString() },
                    ...s.recent,
                  ].slice(0, 20),
                }
              : s,
          )
        } else {
          feedback(false, sound, scanner.vibrate)
          showResult(failView(res.error))
        }
      } catch {
        feedback(false, sound, scanner.vibrate)
        showResult(
          navigator.onLine
            ? failView("Couldn't reach the server. Scan that ticket again.")
            : failView("You appear to be offline. Check your connection and scan again.", "NETWORK ERROR"),
        )
      } finally {
        busyRef.current = false
        setChecking(false)
      }
    },
    [event, slug, gate, sound, timezone, scanner.vibrate, scanner.showHolder, scanner.successMs, scanner.refusalMs, showResult],
  )
  useEffect(() => {
    processRef.current = processScan
  })

  /** Camera reads and typed entries both end up here. */
  const handleCode = useCallback(
    (text: string) => {
      const code = text.trim()
      if (!code || busyRef.current || stickyRef.current || manualOpenRef.current) return
      const last = lastRef.current
      if (code === last.code && Date.now() - last.at < SAME_CODE_BLOCK_MS) return
      busyRef.current = true
      lastRef.current = { code, at: Date.now() }
      tick(scanner.vibrate)
      if (dismissTimer.current) clearTimeout(dismissTimer.current)
      setResult(null) // a green result still showing gives way to the next ticket at once
      void processRef.current(code)
    },
    [scanner.vibrate],
  )

  // ---- camera: open on load, stay open, pause when hidden or off the Scan tab -----------------------------
  const cameraWanted = tab === "scan" && canScan && visible && !!event
  useEffect(() => {
    void (window.BarcodeDetector ? Promise.resolve() : preloadQrLibrary().catch(() => {}))
  }, [])

  useEffect(() => {
    if (!cameraWanted) return
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    setCameraState("starting")
    startCamera({ host, hostId: "xs-reader", facing, onCode: (t) => handleCode(t) })
      .then(async (handle) => {
        if (cancelled) {
          await handle.stop()
          return
        }
        cameraRef.current = handle
        setCameraState("on")
        setTorch(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const name = err instanceof Error ? err.name : ""
        setCameraError(
          name === "NotAllowedError" || name === "SecurityError"
            ? "Camera permission is off. Allow the camera for this site in your browser settings, then try again."
            : err instanceof Error && err.message
              ? err.message
              : "Couldn't start the camera.",
        )
        setCameraState("error")
      })
    return () => {
      cancelled = true
      const handle = cameraRef.current
      cameraRef.current = null
      if (handle) void handle.stop()
    }
  }, [cameraWanted, facing, handleCode, retry])

  const toggleTorch = async () => {
    const next = !torch
    const ok = (await cameraRef.current?.setTorch(next)) ?? false
    if (ok) setTorch(next)
    else flash("Flash isn't available on this camera")
  }

  const retryCamera = () => {
    setCameraState("starting")
    setRetry((n) => n + 1)
  }

  // ---- manual entry --------------------------------------------------------------------------------------
  const openManual = () => {
    if (!canScan || !scanner.allowManual) return
    manualOpenRef.current = true
    setManualOpen(true)
    setTimeout(() => manualInput.current?.focus(), 80)
  }
  const closeManual = () => {
    manualOpenRef.current = false
    setManualOpen(false)
    setManual("")
  }
  const submitManual = (e: FormEvent) => {
    e.preventDefault()
    const value = manual.trim()
    closeManual()
    if (value) handleCode(value)
  }

  // ---- keyboard (tablet with a keyboard) -------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA")) {
        if (e.key === "Escape") closeManual()
        return
      }
      if (result && (e.key === " " || e.key === "Enter" || e.key === "Escape")) {
        e.preventDefault()
        dismissResult()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  // ---- view values ---------------------------------------------------------------------------------------------
  const sold = snap?.sold ?? 0
  const admitted = snap?.admitted ?? 0
  const percent = sold > 0 ? Math.min(100, Math.round((admitted / sold) * 100)) : 0
  const syncLabel = !online ? "Offline" : snapFailed ? "Reconnecting" : "Live"
  const syncClass = !online ? "off" : snapFailed ? "rec" : ""
  const initials = useMemo(() => tenant.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "•", [tenant.name])
  const feedRows = (snap?.recent ?? []).filter((r) => feedFilter === "all" || r.result !== "valid")
  const opensLabel = scanner.gateOpensMinutes === 0 ? "when the event starts" : `${scanner.gateOpensMinutes % 60 === 0 ? `${scanner.gateOpensMinutes / 60} hour${scanner.gateOpensMinutes === 60 ? "" : "s"}` : `${scanner.gateOpensMinutes} minutes`} before the event starts`
  const tabs: Array<{ id: Tab; label: string; path: string }> = [
    { id: "scan", label: "Scan", path: P.scan },
    ...(scanner.showFeed ? [{ id: "activity" as const, label: "Activity", path: P.clock }] : []),
    { id: "gate", label: "Gate", path: P.gate },
  ]
  const refusedCount = snap?.refused ?? 0

  return (
    <div className="ndi-xs" style={tenant.brandVars as CSSProperties}>
      {/* ============ SCAN ============ */}
      <section className={`xs-tab${tab === "scan" ? " on" : ""}`} aria-label="Scan tickets">
        <div className="xs-cam" id="xs-reader" ref={hostRef} key={retry} />
        <div className="xs-cam-fallback" aria-hidden="true" />

        <header className="xs-top">
          <button type="button" className="xs-pill xs-chip" onClick={() => setTab("gate")} aria-label="Change event or gate">
            <span className="xs-av">
              {tenant.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={tenant.logoUrl} alt="" />
              ) : (
                initials
              )}
            </span>
            <span className="xs-chip-text">
              <b>{event?.name ?? tenant.name}</b>
              <small>{gate}</small>
            </span>
            <Svg d={P.chevron} size={14} />
          </button>
          <div className={`xs-pill xs-sync ${syncClass}`} role="status">
            <i />
            {syncLabel}
          </div>
        </header>

        {scanner.showCounts && (
          <div className="xs-count">
            <div>
              <small>Checked in</small>
              <b>
                {admitted}
                <span> / {sold}</span>
              </b>
            </div>
            <div className="xs-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <i style={{ width: `${percent}%` }} />
            </div>
            <div className="xs-count-foot">
              <span>Refused {refusedCount}</span>
              <span>{percent}%</span>
            </div>
          </div>
        )}

        {event && !canScan && now !== null && (
          <div className="xs-banner" role="status">
            <span>{win === "upcoming" ? `Gate isn't open yet. Check-in opens ${opensLabel}.` : "This event has finished."}</span>
            {scanner.allowScanAnyway && (
              <button type="button" onClick={() => setForced(true)}>
                Scan anyway
              </button>
            )}
          </div>
        )}

        {events.length === 0 && (
          <div className="xs-empty">
            <b>No event is open for check-in</b>
            <span>An event shows up here once it is on sale (status Active).</span>
            <button type="button" onClick={() => void refreshEvents()}>
              Refresh
            </button>
          </div>
        )}

        {canScan && cameraState !== "error" && (
          <div className={`xs-frame${checking ? " busy" : ""}`} aria-hidden="true">
            <i className="a" />
            <i className="b" />
            <i className="c" />
            <i className="d" />
            {!checking && <em className="xs-laser" />}
            {checking && <span className="xs-checking">Checking…</span>}
          </div>
        )}

        {canScan && cameraState === "error" && (
          <div className="xs-empty">
            <b>Camera unavailable</b>
            <span>{cameraError}</span>
            <button type="button" onClick={retryCamera}>
              Try again
            </button>
          </div>
        )}

        {canScan && cameraState !== "error" && <p className="xs-hint">{cameraState === "starting" ? "Starting camera…" : "Point at the QR code on the ticket"}</p>}

        <div className="xs-spacer" />

        <div className="xs-tools">
          <button type="button" className="xs-round" aria-pressed={torch} onClick={() => void toggleTorch()} aria-label="Torch" disabled={!canScan}>
            <Svg d={P.torch} />
          </button>
          {scanner.allowManual && (
            <button type="button" className="xs-manual" onClick={openManual} disabled={!canScan}>
              <Svg d={P.keyboard} size={18} />
              Enter code
            </button>
          )}
          <button type="button" className="xs-round" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} aria-label="Flip camera" disabled={!canScan}>
            <Svg d={P.flip} />
          </button>
        </div>

        {scanner.showFeed && snap?.recent[0] && (
          <button type="button" className="xs-last" onClick={() => setTab("activity")} aria-label="Open scan activity">
            <s className={snap.recent[0].result === "valid" ? "ok" : snap.recent[0].result === "duplicate" ? "used" : "err"} />
            <span>
              <b>{snap.recent[0].ticketNumber ?? "Unknown code"}</b>
              <small>
                {snap.recent[0].result === "valid" ? "Checked in" : TITLES[snap.recent[0].result].toLowerCase()}
                {snap.recent[0].ticketType ? ` · ${snap.recent[0].ticketType}` : ""}
              </small>
            </span>
            <time>{clockTime(snap.recent[0].scannedAt, timezone)}</time>
          </button>
        )}
      </section>

      {/* ============ ACTIVITY ============ */}
      {scanner.showFeed && (
        <section className={`xs-tab xs-page${tab === "activity" ? " on" : ""}`} aria-label="Activity">
          <div className="xs-page-head">
            <div>
              <h2>Live activity</h2>
              <p>{event ? `${event.name} · ${eventStamp(event.startTime, timezone)}` : ""}</p>
            </div>
            <div className="xs-seg" role="tablist" aria-label="Filter">
              <button type="button" className={feedFilter === "all" ? "on" : ""} onClick={() => setFeedFilter("all")}>
                All
              </button>
              <button type="button" className={feedFilter === "bad" ? "on" : ""} onClick={() => setFeedFilter("bad")}>
                Refused
              </button>
            </div>
          </div>
          <div className="xs-list" aria-live="polite">
            {feedRows.length === 0 ? (
              <p className="xs-none">{snap ? "No scans yet" : "Loading…"}</p>
            ) : (
              feedRows.map((r) => {
                const tone: Tone = r.result === "valid" ? "ok" : r.result === "duplicate" ? "used" : "err"
                return (
                  <div className="xs-row" key={r.id}>
                    <span className={`xs-dot ${tone}`}>
                      <Svg d={TONE_ICON[tone]} size={16} width={3} />
                    </span>
                    <span className="xs-row-main">
                      <b>{r.ticketNumber ?? "Unknown code"}</b>
                      <small>
                        {r.ticketType ?? "–"}
                        {r.result !== "valid" && ` · ${TITLES[r.result].toLowerCase()}`}
                      </small>
                    </span>
                    <span className="xs-row-meta">
                      <time>{clockTime(r.scannedAt, timezone)}</time>
                      <small>{r.gate ?? "–"}</small>
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </section>
      )}

      {/* ============ GATE ============ */}
      <section className={`xs-tab xs-page${tab === "gate" ? " on" : ""}`} aria-label="Gate">
        <div className="xs-band">
          <span className="xs-av xs-av-lg">
            {tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tenant.logoUrl} alt="" />
            ) : (
              initials
            )}
          </span>
          <div>
            <h2>{tenant.name}</h2>
            <p>Gate scanner</p>
          </div>
        </div>
        <div className="xs-body">
          {scanner.showCounts && (
            <div className="xs-tiles">
              <div><b>{admitted}</b><small>Checked in</small></div>
              <div><b>{Math.max(0, sold - admitted)}</b><small>Remaining</small></div>
              <div><b>{refusedCount}</b><small>Refused</small></div>
            </div>
          )}
          <div className="xs-card">
            <h3>Event</h3>
            {events.length === 0 ? (
              <p className="xs-muted">No event is open for check-in.</p>
            ) : (
              events.map((e) => {
                const w = now !== null ? windowOf(e, now, opensBeforeMs) : "live"
                return (
                  <button type="button" key={e.id} className={`xs-opt${e.id === eventId ? " sel" : ""}`} onClick={() => { chooseEvent(e.id); setTab("scan") }}>
                    <span>
                      <b>{e.name}</b>
                      <small>{eventStamp(e.startTime, timezone)}</small>
                    </span>
                    <span className={`xs-badge ${w}`}>{w === "live" ? "ACTIVE NOW" : w === "upcoming" ? "NOT OPEN YET" : "FINISHED"}</span>
                    <i className="xs-ck" />
                  </button>
                )
              })
            )}
          </div>
          <div className="xs-card">
            <h3>This gate</h3>
            <input className="xs-input" value={gate} maxLength={40} placeholder="Main Gate" aria-label="Gate name" onChange={(e) => setGate(e.target.value)} />
          </div>
          <div className="xs-card">
            <div className="xs-switch-row">
              <span>Sound</span>
              <button type="button" role="switch" aria-checked={sound} className="xs-switch" onClick={() => setSound((v) => !v)} />
            </div>
            <button type="button" className="xs-refresh" onClick={() => { void refreshEvents(); void refreshSnapshot() }}>
              <Svg d={P.refresh} size={16} /> Refresh numbers
            </button>
          </div>
          <p className="xs-powered">
            Secure live validation
            {tenant.showPoweredBy && (
              <>
                {" · Powered by "}
                <b>Ndithini</b>
              </>
            )}
          </p>
        </div>
      </section>

      {/* ============ NAV ============ */}
      <nav className="xs-nav" aria-label="Main">
        {tabs.map((t) => (
          <button type="button" key={t.id} className={tab === t.id ? "on" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
            <Svg d={t.path} />
            {t.label}
            {t.id === "activity" && refusedCount > 0 && <em>{refusedCount}</em>}
          </button>
        ))}
      </nav>

      {/* ============ RESULT ============ */}
      {result && (
        <div
          className={`xs-result ${result.tone}`}
          role="alertdialog"
          aria-live="assertive"
          aria-label={result.title}
          key={result.id}
          onClick={dismissResult}
        >
          <div className="xs-result-head">
            <span className="xs-result-icon">
              <Svg d={TONE_ICON[result.tone]} size={34} width={3} />
            </span>
            <div>
              <h2>{result.title}</h2>
              <p>{result.message}</p>
            </div>
          </div>
          {(result.holder || result.chip || result.rows.length > 0) && (
            <div className="xs-result-card">
              {(result.holder || result.chip) && (
                <div className="xs-result-who">
                  <div>
                    <small>Guest</small>
                    <b>{result.holder ?? "–"}</b>
                  </div>
                  {result.chip && <span className="xs-result-chip">{result.chip}</span>}
                </div>
              )}
              {result.rows.map(([label, value]) => (
                <div className="xs-result-row" key={label}>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </div>
          )}
          <div className="xs-spacer" />
          {result.ms !== null && (
            <div className="xs-timer">
              <i style={{ animationDuration: `${result.ms}ms` }} />
            </div>
          )}
          <button type="button" className="xs-next" autoFocus onClick={dismissResult}>
            {result.ms === null ? "Got it, scan next" : "Scan next ticket"}
          </button>
        </div>
      )}

      {/* ============ MANUAL ============ */}
      <div className={`xs-sheet${manualOpen ? " on" : ""}`} role="dialog" aria-label="Manual check-in" onClick={(e) => e.target === e.currentTarget && closeManual()}>
        <form onSubmit={submitManual}>
          <span className="xs-grip" />
          <h3>Manual check-in</h3>
          <input
            ref={manualInput}
            className="xs-input"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Ticket number, phone, or email…"
            aria-label="Ticket number, phone, or email"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <button type="submit" className="xs-go">
            VERIFY TICKET
          </button>
          <button type="button" className="xs-cancel" onClick={closeManual}>
            Cancel
          </button>
        </form>
      </div>

      <div className={`xs-toast${toast ? " on" : ""}`} role="status">
        {toast}
      </div>
    </div>
  )
}
