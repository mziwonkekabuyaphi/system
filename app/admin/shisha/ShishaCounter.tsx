// app/admin/shisha/ShishaCounter.tsx
//
// Staff counter screen (ported from the old Rands shisha-pos.html): pick a
// flavour, pick or SCAN a device, take payment, start, print a receipt. Live
// sessions sit beside it with one-tap Refill / Pause / End.
//
// It owns no data and calls no server action itself: ShishaManager passes the
// snapshot and the (permission-checked) handlers, so every rule stays in
// ./actions.ts. Needs shisha.operate (the Counter tab is hidden without it).
//
// v2 polish: cleaner visual hierarchy, attention filter, optional sound alert
// on "Time's up", stronger expired/refill states, tighter ticket panel.
"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import {
  DEFAULT_PAYMENT_METHOD,
  PAYMENT_METHODS,
  deriveDisplayStatus,
  paymentMethodLabel,
  liveRemainingSeconds,
  signedRemainingSeconds,
  type ShishaDisplayStatus,
  type ShishaSession,
  type ShishaSnapshot,
  type ShishaTipInput,
} from "./shisha-types"
import { NO_TIP, TipPicker, type TipState } from "./ShishaTip"
import { CounterQrDialog } from "./CounterQrDialog"
import { startCounterQr } from "./qr-actions"

export interface CounterStartInput {
  deviceId: string
  productId: string
  /** "" = no station (only possible when the shop doesn't require one) */
  locationId: string
  customerPhone: string
  paymentMethod: string
}

// --------------------------------------------------------------------------
// Small shared bits (same look as ShishaManager)
// --------------------------------------------------------------------------
// Same brand source as the events Box Office (app/admin/events/ui.tsx): the shop's accent colour
// (--sb-accent) when it set one, else the theme accent (red in the dark theme). Not the sidebar colour.
const ACCENT_BG =
  "bg-[var(--sb-accent,var(--color-admin-accent))] text-[color:var(--sb-on-accent,var(--color-admin-on-accent))]"
const ACCENT_BORDER = "border-[color:var(--sb-accent,var(--color-admin-accent))]"
const ACCENT_FOCUS_BORDER = "focus:border-[color:var(--sb-accent,var(--color-admin-accent))]"

const FIELD =
  `h-12 w-full rounded-xl border border-line-strong bg-card px-3 text-sm text-ink outline-none ${ACCENT_FOCUS_BORDER}`
const BTN =
  "min-h-[44px] rounded-xl border border-line-strong bg-card px-4 text-sm font-medium text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY =
  `min-h-[56px] rounded-xl ${ACCENT_BG} px-5 text-base font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
const BTN_DANGER =
  "min-h-[44px] rounded-xl bg-accent px-4 text-sm font-semibold text-on-color hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
const CARD = "rounded-2xl border border-line bg-card shadow-sm"
const TILE_SM =
  "min-h-[52px] rounded-xl border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40"
const CHIP =
  "min-h-[44px] rounded-xl border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
const TILE_OFF = "border-line-strong bg-card text-ink hover:bg-tint"
const TILE_ON = `${ACCENT_BORDER} ${ACCENT_BG}`
const LABEL = "text-xs font-semibold uppercase tracking-wider text-ink-muted"
const HEADING = "font-[family-name:var(--font-admin-serif)] text-ink"

/** Floor-board tile look per live status. Status is never colour-only: every tile also has a
 *  text badge, and the "time's up" tile has a dashed border + subtle pulse. */
const TILE_LOOK: Record<ShishaDisplayStatus, string> = {
  active: "border border-line bg-card hover:border-line-strong",
  refill: "border-2 border-warn bg-warn/[0.04] hover:bg-warn/[0.07]",
  expired: "border-2 border-dashed border-accent bg-accent/[0.08] animate-pulse-soft",
  paused: "border border-line bg-tint-2 opacity-90",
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

const STATUS_LABEL: Record<ShishaDisplayStatus, string> = {
  active: "Running",
  refill: "Refill soon",
  paused: "Paused",
  expired: "Time's up",
}
const STATUS_BADGE: Record<ShishaDisplayStatus, string> = {
  active: "bg-success/15 text-success",
  refill: "bg-warn/15 text-warn",
  paused: "bg-ink/[0.07] text-ink-soft",
  expired: "bg-accent/15 text-accent",
}

type FloorFilter = "all" | "active" | "refill" | "expired" | "paused"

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

const paymentLabel = paymentMethodLabel

/** Where a session is sitting, shown bold next to the device code. A session
 *  with no station (older ones, or shops that don't require it) shows a muted
 *  "No station" so the gap is visible rather than silently blank. */
export function StationTag({ name, className = "" }: { name: string | null; className?: string }) {
  return name ? (
    <span className={`font-semibold text-ink ${className}`}> · {name}</span>
  ) : (
    <span className={`font-normal text-ink-muted ${className}`}> · No station</span>
  )
}

// --------------------------------------------------------------------------
// Receipts (80mm thermal, printed through the browser like the old POS)
// --------------------------------------------------------------------------
interface ReceiptData {
  shopName: string
  deviceCode: string
  station: string | null
  flavour: string
  durationMinutes: number
  payment: string | null
  /** Grand total (session + refills). */
  amount: number
  currency: string
  at: Date
  timezone: string
  /** Refills charged on this session so far; shown as their own line when present. */
  refills?: { count: number; amount: number }
}

/** Flavour / shop / station names are typed by staff: never trust them in HTML. */
function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string)
}

/** en-ZA formatting uses non-breaking spaces, which thermal printers print as junk. */
const plain = (v: string) => v.replace(/[\u00a0\u202f]/g, " ")

function receiptWhen(r: ReceiptData): string {
  return plain(
    r.at.toLocaleString("en-ZA", {
      timeZone: r.timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
  )
}

function buildReceiptHtml(r: ReceiptData): string {
  const when = receiptWhen(r)
  const row = (label: string, value: string) => `<div class="row"><span>${esc(label)}</span><span>${esc(value)}</span></div>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  body { margin: 0; width: 72mm; padding: 4mm; font: 12px/1.4 "Courier New", monospace; color: #000; }
  h1 { font-size: 16px; text-align: center; margin: 0 0 2px; text-transform: uppercase; }
  .center { text-align: center; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .total { font-weight: bold; font-size: 14px; }
  .foot { text-align: center; margin-top: 6px; }
</style></head><body>
  <h1>${esc(r.shopName || "Shisha")}</h1>
  ${r.shopName ? '<div class="center">Shisha</div>' : ""}
  <hr>
  ${row("Hookah", r.deviceCode)}
  ${r.station ? row("Station", r.station) : ""}
  ${row("Flavour", r.flavour)}
  ${row("Duration", `${r.durationMinutes} min`)}
  ${r.refills && r.refills.count > 0 ? row("Session", formatMoney(r.amount - r.refills.amount, r.currency)) : ""}
  ${r.refills && r.refills.count > 0 ? row(`Refills (${r.refills.count})`, formatMoney(r.refills.amount, r.currency)) : ""}
  ${r.payment ? row("Payment", r.payment) : ""}
  <hr>
  <div class="row total"><span>TOTAL</span><span>${esc(formatMoney(r.amount, r.currency))}</span></div>
  <hr>
  <div class="center">${esc(when)}</div>
  <div class="foot">Enjoy your session.<br>Ask staff for a refill anytime.</div>
</body></html>`
}

/** FALLBACK ONLY (PCs with no print agent): prints through a hidden iframe so
 *  no page styles leak into the receipt. This always shows the browser's print
 *  dialog. Returns false if the browser blocked it. */
function printHtml(html: string): boolean {
  const iframe = document.createElement("iframe")
  iframe.setAttribute("aria-hidden", "true")
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" })
  document.body.appendChild(iframe)
  const win = iframe.contentWindow
  const doc = iframe.contentDocument
  if (!win || !doc) {
    iframe.remove()
    return false
  }
  doc.open()
  doc.write(html)
  doc.close()
  const cleanup = () => {
    if (iframe.isConnected) iframe.remove()
  }
  win.onafterprint = () => setTimeout(cleanup, 500)
  setTimeout(() => {
    try {
      win.focus()
      win.print()
    } catch {
      cleanup()
    }
    setTimeout(cleanup, 60_000) // fallback for browsers that never fire afterprint
  }, 150)
  return true
}

// Silent printing: the same local print agent the kiosk uses (runs on the PC
// the receipt printer is plugged into, listens on 127.0.0.1:4000). Only works
// when this page is opened in a browser ON that PC and from the origin the
// agent allows (CORS).
const PRINT_AGENT_URL = "http://127.0.0.1:4000"
const AGENT_TIMEOUT_MS = 25_000 // the very first print after an agent restart can be slow

type AgentResult = "printed" | "unreachable" | "timeout" | "failed"

function newJobId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function printViaAgent(r: ReceiptData): Promise<AgentResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS)
  try {
    const res = await fetch(`${PRINT_AGENT_URL}/print-shisha`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        shopName: r.shopName,
        receipt: {
          // Fresh id per print: a retry of the SAME job is never printed twice by
          // the agent, while "Reprint last receipt" (new id) prints again.
          jobId: newJobId(),
          deviceCode: r.deviceCode,
          station: r.station,
          flavour: r.flavour,
          durationText: `${r.durationMinutes} min`,
          payment: r.payment,
          amountText: plain(formatMoney(r.amount, r.currency)),
          // Only sent when the session has refills. A print agent that predates these
          // fields just ignores them and prints the grand total as before.
          sessionText: r.refills && r.refills.count > 0 ? plain(formatMoney(r.amount - r.refills.amount, r.currency)) : undefined,
          refillsText:
            r.refills && r.refills.count > 0
              ? `${r.refills.count} x refill ${plain(formatMoney(r.refills.amount, r.currency))}`
              : undefined,
          dateText: receiptWhen(r),
        },
      }),
    })
    return res.ok ? "printed" : "failed"
  } catch (e) {
    // Aborted = the agent may still be printing: don't fall back to a second print.
    if (e instanceof DOMException && e.name === "AbortError") return "timeout"
    return "unreachable" // refused / blocked: no agent on this PC
  } finally {
    clearTimeout(timer)
  }
}

// --------------------------------------------------------------------------
// QR scanning of device stickers
// --------------------------------------------------------------------------
type JsQrFn = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null
type Detect = (video: HTMLVideoElement, canvas: HTMLCanvasElement) => Promise<string | null>

// Pinned version + integrity hash: the browser refuses the file if it differs.
const JSQR_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"
const JSQR_SRI = "sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx"

function loadJsQr(): Promise<JsQrFn> {
  const w = window as unknown as { jsQR?: JsQrFn }
  if (typeof w.jsQR === "function") return Promise.resolve(w.jsQR)
  return new Promise((resolve, reject) => {
    const s = document.createElement("script")
    s.src = JSQR_URL
    s.integrity = JSQR_SRI
    s.crossOrigin = "anonymous"
    s.async = true
    s.onload = () =>
      typeof w.jsQR === "function" ? resolve(w.jsQR) : reject(new Error("The QR scanner didn't start."))
    s.onerror = () => reject(new Error("Couldn't load the QR scanner. Pick the hookah from the list instead."))
    document.head.appendChild(s)
  })
}

/** Native BarcodeDetector where the browser has it (Chrome / Android), jsQR otherwise (Safari / iOS). */
async function makeDetector(): Promise<Detect> {
  const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector
  if (BD) {
    try {
      const detector = new BD({ formats: ["qr_code"] })
      return async (video) => (await detector.detect(video))[0]?.rawValue ?? null
    } catch {
      /* fall through to jsQR */
    }
  }
  const jsQR = await loadJsQr()
  return async (video, canvas) => {
    const w = video.videoWidth
    const h = video.videoHeight
    if (!w || !h) return null
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, w, h)
    const img = ctx.getImageData(0, 0, w, h)
    return jsQR(img.data, w, h)?.data ?? null
  }
}

/** Accepts whatever the stickers were printed with: a plain code ("SH-003"),
 *  a small JSON payload, or a URL carrying the code in its query string. */
function extractDeviceCode(raw: string): string {
  try {
    const obj = JSON.parse(raw)
    if (obj && (obj.device_code || obj.deviceCode)) return String(obj.device_code || obj.deviceCode)
  } catch {
    /* not JSON */
  }
  try {
    const url = new URL(raw)
    const fromQuery = url.searchParams.get("device_code") || url.searchParams.get("device") || url.searchParams.get("code")
    if (fromQuery) return fromQuery
  } catch {
    /* not a URL */
  }
  return raw
}

function QrScanner({ onResult, onClose }: { onResult: (raw: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | null = null

    const stopAll = () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("This browser can't use the camera here (it needs a secure https page).")
        }
        const detect = await makeDetector()
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop())
          return
        }
        stream = media
        const video = videoRef.current
        if (!video) return
        video.srcObject = media
        await video.play()
        const canvas = document.createElement("canvas")

        const tick = async () => {
          if (cancelled) return
          if (video.readyState >= 2) {
            try {
              const raw = await detect(video, canvas)
              if (raw && !cancelled) {
                stopAll()
                onResultRef.current(raw.trim())
                return
              }
            } catch {
              /* a bad frame: just try the next one */
            }
          }
          timer = setTimeout(() => void tick(), 150)
        }
        void tick()
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Camera access failed.")
      }
    }

    void start()
    return stopAll
  }, [])

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan hookah QR code" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/85 p-4">
      <p className="text-sm text-on-color">Point the camera at the QR code on the hookah.</p>
      <video ref={videoRef} playsInline muted className="max-h-[60vh] w-full max-w-md rounded-lg bg-black object-cover" />
      {error && <p className="max-w-md rounded-md bg-accent px-3 py-2 text-center text-sm text-on-color">{error}</p>}
      <button type="button" onClick={onClose} className={BTN}>
        Cancel
      </button>
    </div>
  )
}

// --------------------------------------------------------------------------
// Small presentational pieces for the counter layout
// --------------------------------------------------------------------------
function Bar({ pct, className = "" }: { pct: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-tint-3 ${className}`} aria-hidden>
      <div className="h-full rounded-full bg-current transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

function Stat({
  n,
  label,
  className = "text-ink",
  active = false,
  onClick,
}: {
  n: number
  label: string
  className?: string
  active?: boolean
  onClick?: () => void
}) {
  const base =
    "flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors min-h-[44px]"
  const look = active
    ? "border-[color:var(--sb-accent,var(--color-admin-accent))] bg-[var(--sb-accent,var(--color-admin-accent))]/10"
    : "border-line bg-card hover:bg-tint"

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${base} ${look}`} aria-pressed={active}>
        <span className={`font-[family-name:var(--font-admin-serif)] text-xl font-bold tabular-nums ${className}`}>{n}</span>
        <span className="text-sm text-ink-soft">{label}</span>
      </button>
    )
  }

  return (
    <div className={`${base} ${look}`}>
      <span className={`font-[family-name:var(--font-admin-serif)] text-xl font-bold tabular-nums ${className}`}>{n}</span>
      <span className="text-sm text-ink-soft">{label}</span>
    </div>
  )
}

/** Soft pulse for expired tiles (no extra CSS file needed). */
const pulseStyle = `
@keyframes shisha-pulse-soft {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.82; }
}
.animate-pulse-soft {
  animation: shisha-pulse-soft 2.2s ease-in-out infinite;
}
`

// --------------------------------------------------------------------------
// The counter
// --------------------------------------------------------------------------
const AUTOPRINT_KEY = "shishaCounterAutoPrint"
const SOUND_KEY = "shishaCounterSoundAlert"

export function ShishaCounter({
  snap,
  timezone,
  busy,
  occupiedDeviceIds,
  requestsSlot,
  onQrPaid,
  onStart,
  onPause,
  onResume,
  onRefill,
  onEnd,
  phone: onPhone = false,
  noPrinter = false,
}: {
  snap: ShishaSnapshot
  timezone: string
  busy: boolean
  occupiedDeviceIds: Set<string>
  /** Customer requests waiting for staff: shown at the top of the Live now list, above the running sessions. */
  requestsSlot?: ReactNode
  /** Starts the session once a QR payment is confirmed. Only given where "Pay by QR" is offered. */
  onQrPaid?: (requestId: string, deviceId: string, locationId: string) => Promise<boolean>
  onStart: (input: CounterStartInput) => Promise<boolean>
  onPause: (s: ShishaSession) => void
  onResume: (s: ShishaSession) => void
  onRefill: (s: ShishaSession) => void
  onEnd: (s: ShishaSession, method: string | null, tip: ShishaTipInput | null) => Promise<boolean>
  /** A staff phone: no printing (the printer is on the shop PC), and picking something scrolls to it. */
  phone?: boolean
  /** The public demo: never talk to a printer. */
  noPrinter?: boolean
}) {
  const now = useNow(1000)

  const [productId, setProductId] = useState("")
  const [deviceId, setDeviceId] = useState("")
  const [stationId, setStationId] = useState("")
  const [phone, setPhone] = useState("")
  const [payment, setPayment] = useState<string>(PAYMENT_METHODS[0].value)
  const [scanOpen, setScanOpen] = useState(false)
  const [qr, setQr] = useState<{ requestId: string; url: string; amount: number; testMode: boolean; deviceId: string; locationId: string; receipt: ReceiptData } | null>(null)
  const [qrBusy, setQrBusy] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [flavourQuery, setFlavourQuery] = useState("")
  const [flash, setFlash] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const [autoPrint, setAutoPrint] = useState(true)
  const [soundAlert, setSoundAlert] = useState(false)
  const [lastReceipt, setLastReceipt] = useState<ReceiptData | null>(null)
  const [printing, setPrinting] = useState(false)
  const printingRef = useRef(false)

  const [endingId, setEndingId] = useState<string | null>(null)
  const [endMethod, setEndMethod] = useState<string>(DEFAULT_PAYMENT_METHOD)
  const [tipState, setTipState] = useState<TipState>(NO_TIP)
  const [refillConfirmId, setRefillConfirmId] = useState<string | null>(null)
  /** Session shown in the right-hand ticket panel. null = the New session form. */
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [floorFilter, setFloorFilter] = useState<FloorFilter>("all")
  const [stockOpen, setStockOpen] = useState(false)

  const panelRef = useRef<HTMLElement>(null)
  const prevExpiredIds = useRef<Set<string>>(new Set())
  const audioCtxRef = useRef<AudioContext | null>(null)

  const revealPanel = () => {
    if (onPhone) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  // Preferences live in this browser (one counter terminal, one setting).
  useEffect(() => {
    try {
      if (localStorage.getItem(AUTOPRINT_KEY) === "false") setAutoPrint(false)
      if (localStorage.getItem(SOUND_KEY) === "true") setSoundAlert(true)
    } catch {
      /* storage blocked: keep the default */
    }
  }, [])

  function changeAutoPrint(value: boolean) {
    setAutoPrint(value)
    try {
      localStorage.setItem(AUTOPRINT_KEY, String(value))
    } catch {
      /* ignore */
    }
  }

  function changeSoundAlert(value: boolean) {
    setSoundAlert(value)
    try {
      localStorage.setItem(SOUND_KEY, String(value))
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (flash?.kind !== "ok") return
    const t = setTimeout(() => setFlash(null), 3500)
    return () => clearTimeout(t)
  }, [flash])

  const flavours = useMemo(() => snap.flavours.filter((f) => f.isAvailable), [snap.flavours])
  const freeDevices = useMemo(
    () => snap.devices.filter((d) => d.status !== "maintenance" && !occupiedDeviceIds.has(d.id)),
    [snap.devices, occupiedDeviceIds],
  )
  const stationName = useCallback(
    (id: string | null) => snap.stations.find((st) => st.id === id)?.name ?? null,
    [snap.stations],
  )

  // A selection that became invalid after a refresh (device taken, flavour sold out) just drops out.
  const flavour = flavours.find((f) => f.id === productId) ?? null
  const explicitDevice = freeDevices.find((d) => d.id === deviceId) ?? null
  const freeSorted = useMemo(
    () => [...freeDevices].sort((a, b) => a.deviceCode.localeCompare(b.deviceCode, undefined, { numeric: true })),
    [freeDevices],
  )
  const shownFlavours = useMemo(() => {
    const q = flavourQuery.trim().toLowerCase()
    return q ? flavours.filter((f) => f.name.toLowerCase().includes(q)) : flavours
  }, [flavours, flavourQuery])

  // Station = where the customer sits, picked per session. A device's own
  // station only pre-selects when staff haven't picked one.
  const activeStations = useMemo(() => snap.stations.filter((st) => st.isActive), [snap.stations])
  const pickedStation = activeStations.find((st) => st.id === stationId) ?? null
  // AUTO-ASSIGN: unless staff chose / scanned a device, the POS takes the first free one,
  // preferring a device that lives at the station they picked.
  const autoDevice =
    (pickedStation ? freeSorted.find((d) => d.locationId === pickedStation.id) : null) ?? freeSorted[0] ?? null
  const device = explicitDevice ?? autoDevice
  const deviceIsAuto = !explicitDevice
  // The device's usual station only pre-selects for a device staff chose or scanned. An
  // auto-picked device must not silently decide where the customer sits.
  const deviceStation = activeStations.find((st) => st.id === explicitDevice?.locationId) ?? null
  const effectiveStation = pickedStation ?? deviceStation
  // Required only when the shop can offer a station (same rule as the server).
  const stationRequired = snap.settings.requireStation && activeStations.length > 0
  const stationMissing = stationRequired && !effectiveStation

  const rows = snap.sessions
    .map((s) => {
      const remaining = liveRemainingSeconds(s, now)
      const signed = signedRemainingSeconds(s, now)
      return {
        s,
        remaining,
        signed,
        status: deriveDisplayStatus(remaining, s.paused, snap.settings.refillThresholdMinutes),
      }
    })
    // Signed value: sessions that ran out sort by how long ago, most overdue first.
    .sort((a, b) => a.signed - b.signed)

  // Sound alert: beep once when a session newly becomes "Time's up".
  useEffect(() => {
    if (!soundAlert) {
      prevExpiredIds.current = new Set(rows.filter((r) => r.status === "expired").map((r) => r.s.id))
      return
    }
    const currentExpired = new Set(rows.filter((r) => r.status === "expired").map((r) => r.s.id))
    let newlyExpired = false
    for (const id of currentExpired) {
      if (!prevExpiredIds.current.has(id)) {
        newlyExpired = true
        break
      }
    }
    prevExpiredIds.current = currentExpired
    if (!newlyExpired) return

    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx()
      const ctx = audioCtxRef.current
      if (ctx.state === "suspended") void ctx.resume()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = 880
      gain.gain.value = 0.08
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
      osc.stop(ctx.currentTime + 0.4)
    } catch {
      /* audio blocked or unavailable */
    }
  }, [rows, soundAlert])

  const selected = rows.find((r) => r.s.id === selectedId) ?? null
  const counts = {
    active: rows.filter((r) => r.status === "active").length,
    refill: rows.filter((r) => r.status === "refill").length,
    expired: rows.filter((r) => r.status === "expired").length,
    paused: rows.filter((r) => r.status === "paused").length,
  }

  const filteredRows = useMemo(() => {
    if (floorFilter === "all") return rows
    return rows.filter((r) => r.status === floorFilter)
  }, [rows, floorFilter])

  // Stations with nobody on them: shown as dashed "Free" tiles that pre-pick the station.
  const busyStationIds = new Set(rows.map((r) => r.s.locationId).filter(Boolean) as string[])
  const freeStations = activeStations.filter((st) => !busyStationIds.has(st.id))
  const coalSeconds = Math.max(snap.settings.coalDurationMinutes * 60, 1)

  // Live revenue from current sessions (session + refills so far).
  const liveRevenue = useMemo(
    () => rows.reduce((sum, r) => sum + (r.s.totalAmount || 0), 0),
    [rows],
  )

  // ---- Coal & stock quick view (read-only estimates from live sessions + product stock) ----
  const coalTracking = Boolean((snap.settings as { coalTrackingEnabled?: boolean }).coalTrackingEnabled ?? true)
  const coalsPerSession = Math.max(1, Number((snap.settings as { coalsPerSession?: number }).coalsPerSession) || 3)
  const coalsPerRefill = Math.max(1, Number((snap.settings as { coalsPerRefill?: number }).coalsPerRefill) || 3)
  const coalLowThreshold = Number((snap.settings as { coalLowStockThreshold?: number }).coalLowStockThreshold) || 30
  const coalUnitCost = Number((snap.settings as { coalUnitCost?: number | null }).coalUnitCost) || 0

  const coalStats = useMemo(() => {
    let sessions = 0
    let refills = 0
    for (const r of rows) {
      sessions += 1
      refills += Math.max(0, r.s.refillCount || 0)
    }
    const coalsInUse = sessions * coalsPerSession + refills * coalsPerRefill
    return { sessions, refills, coalsInUse }
  }, [rows, coalsPerSession, coalsPerRefill])

  type StockRow = {
    id: string
    name: string
    stockGrams: number
    lowGrams: number
    gramsPerSession: number
    sessionsLeft: number | null
    isLow: boolean
  }

  const stockRows = useMemo((): StockRow[] => {
    const list: StockRow[] = []
    for (const f of snap.flavours) {
      const track = Boolean((f as { trackStock?: boolean }).trackStock)
      if (!track) continue
      const stockGrams = Number((f as { stockGrams?: number }).stockGrams) || 0
      const lowGrams = Number((f as { lowStockGrams?: number }).lowStockGrams) || 200
      const gps = Number((f as { gramsPerSession?: number }).gramsPerSession) || 20
      const sessionsLeft = gps > 0 ? Math.floor(stockGrams / gps) : null
      list.push({
        id: f.id,
        name: f.name,
        stockGrams,
        lowGrams,
        gramsPerSession: gps,
        sessionsLeft,
        isLow: stockGrams <= lowGrams,
      })
    }
    // Low stock first, then by name
    return list.sort((a, b) => {
      if (a.isLow !== b.isLow) return a.isLow ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }, [snap.flavours])

  const lowStockCount = stockRows.filter((r) => r.isLow).length
  const hasStockTracking = stockRows.length > 0

  function receiptFor(d: { deviceCode: string }, f: { name: string; currentPrice: number }): ReceiptData {
    return {
      shopName: snap.shopName,
      deviceCode: d.deviceCode,
      station: effectiveStation?.name ?? null,
      flavour: f.name,
      durationMinutes: snap.settings.coalDurationMinutes,
      payment: paymentLabel(payment),
      amount: f.currentPrice,
      currency: snap.currency,
      at: new Date(),
      timezone,
    }
  }

  /** Receipt for a session that is already running, with its refills itemised. */
  function receiptForSession(s: ShishaSession): ReceiptData {
    return {
      shopName: snap.shopName,
      deviceCode: s.deviceCode,
      station: s.stationName,
      flavour: s.flavourName,
      durationMinutes: snap.settings.coalDurationMinutes,
      payment: paymentLabel(s.paymentMethod),
      amount: s.totalAmount,
      currency: snap.currency,
      at: new Date(),
      timezone,
      refills: s.refillCount > 0 ? { count: s.refillCount, amount: s.refillTotal } : undefined,
    }
  }

  /** Silent print through the local print agent. Only if no agent exists on this
   *  PC (connection refused) does it fall back to the browser's print window. */
  async function printReceipt(receipt: ReceiptData) {
    if (noPrinter) return setFlash({ kind: "ok", text: "Demo: a receipt would print here." })
    if (printingRef.current) return
    printingRef.current = true
    setPrinting(true)
    try {
      const result = await printViaAgent(receipt)
      if (result === "printed") {
        setFlash({ kind: "ok", text: "Receipt printed." })
      } else if (result === "unreachable") {
        if (printHtml(buildReceiptHtml(receipt))) {
          setFlash({ kind: "ok", text: "No receipt printer is connected to this PC, so the print window opened instead." })
        } else {
          setFlash({ kind: "error", text: "Couldn't print the receipt. Use Reprint last receipt." })
        }
      } else if (result === "timeout") {
        setFlash({ kind: "error", text: "The receipt printer didn't answer in time. Check whether a slip came out before reprinting." })
      } else {
        setFlash({ kind: "error", text: "The receipt printer reported a problem. Check the paper and cover, then use Reprint last receipt." })
      }
    } finally {
      printingRef.current = false
      setPrinting(false)
    }
  }

  async function submit() {
    if (!flavour || !device || busy || stationMissing) return
    const receipt = receiptFor(device, flavour)
    if (payment === "qr") {
      if (qrBusy) return
      setQrBusy(true)
      const locationId = effectiveStation?.id ?? ""
      const started = await startCounterQr({ productId: flavour.id, deviceId: device.id, locationId, customerPhone: phone })
        .catch(() => ({ ok: false as const, error: "Couldn't start the payment. Please try again." }))
      setQrBusy(false)
      if (!started.ok) return setFlash({ kind: "error", text: started.error })
      setQr({ ...started, deviceId: device.id, locationId, receipt: { ...receipt, payment: "Card" } })
      setDeviceId("")
      setStationId("")
      setPhone("")
      return
    }
    const ok = await onStart({
      deviceId: device.id,
      productId: flavour.id,
      locationId: effectiveStation?.id ?? "",
      customerPhone: phone,
      paymentMethod: payment,
    })
    if (!ok) return // ShishaManager already shows why (e.g. device just taken)
    setLastReceipt(receipt)
    if (autoPrint && !onPhone) void printReceipt(receipt)
    setDeviceId("")
    setStationId("")
    setPhone("")
  }

  async function qrPaid() {
    if (!qr || !onQrPaid) return
    const { requestId, deviceId: paidDevice, locationId, receipt } = qr
    setQr(null)
    // If the session can't start, the paid request stays in the list so staff can pick another hookah.
    if (!(await onQrPaid(requestId, paidDevice, locationId))) return
    setLastReceipt(receipt)
    if (autoPrint && !onPhone) void printReceipt(receipt)
  }

  function handleScan(raw: string) {
    setScanOpen(false)
    const code = extractDeviceCode(raw).trim().toUpperCase()
    const match = snap.devices.find((d) => d.deviceCode.toUpperCase() === code)
    if (!match) return setFlash({ kind: "error", text: `No hookah found for "${code}".` })
    if (match.status === "maintenance") return setFlash({ kind: "error", text: `${match.deviceCode} is under maintenance.` })
    if (occupiedDeviceIds.has(match.id)) return setFlash({ kind: "error", text: `${match.deviceCode} already has a live session.` })
    setDeviceId(match.id)
    setFlash({ kind: "ok", text: `Selected ${match.deviceCode}.` })
  }

  async function confirmEnd(s: ShishaSession) {
    // If the customer already paid at the counter, ending must not ask again.
    const ok = await onEnd(s, s.paymentMethod || s.onPodBill ? null : endMethod, snap.settings.tipsEnabled && !(s.onPodBill && !s.paymentMethod) ? tipState.tip : null)
    if (ok) {
      setSelectedId(null)
      setEndingId(null)
      setEndMethod(DEFAULT_PAYMENT_METHOD)
      setTipState(NO_TIP)
    }
  }

  const noSetup = flavours.length === 0 || snap.devices.length === 0

  const startedAt = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-ZA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false })

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <style dangerouslySetInnerHTML={{ __html: pulseStyle }} />

      {qr && (
        <CounterQrDialog
          requestId={qr.requestId}
          url={qr.url}
          amount={formatMoney(qr.amount, snap.currency)}
          testMode={qr.testMode}
          onPaid={() => void qrPaid()}
          onClose={() => setQr(null)}
        />
      )}
      {scanOpen && <QrScanner onResult={handleScan} onClose={() => setScanOpen(false)} />}

      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose a hookah"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div className={`${CARD} w-full max-w-lg space-y-3 p-5`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <h4 className={`${HEADING} text-lg`}>
                Choose a hookah <span className="text-sm text-ink-muted">({freeSorted.length} free)</span>
              </h4>
              <button type="button" onClick={() => setPickerOpen(false)} className={BTN}>
                Close
              </button>
            </div>
            <button
              type="button"
              disabled={!autoDevice}
              onClick={() => {
                setDeviceId("")
                setPickerOpen(false)
              }}
              className={`${TILE_SM} w-full text-center ${deviceIsAuto ? TILE_ON : TILE_OFF}`}
            >
              Auto-assign{autoDevice ? ` (${autoDevice.deviceCode})` : ""}
            </button>
            <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {freeSorted.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={explicitDevice?.id === d.id}
                  onClick={() => {
                    setDeviceId(d.id)
                    setPickerOpen(false)
                  }}
                  className={`${TILE_SM} ${explicitDevice?.id === d.id ? TILE_ON : TILE_OFF}`}
                >
                  <span className="block font-semibold">{d.deviceCode}</span>
                  <span className="block truncate text-xs opacity-80">{stationName(d.locationId) ?? d.deviceName ?? "\u00a0"}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= LEFT: the floor ================= */}
      <div className="min-w-0 space-y-4">
        {/* Stats + filters */}
        <div className="space-y-3">
          <div role="group" aria-label="Floor summary" className="flex flex-wrap items-center gap-2">
            <Stat
              n={counts.active + counts.refill + counts.expired + counts.paused}
              label="All"
              active={floorFilter === "all"}
              onClick={() => setFloorFilter("all")}
            />
            <Stat
              n={counts.active}
              label="Running"
              className="text-success"
              active={floorFilter === "active"}
              onClick={() => setFloorFilter("active")}
            />
            <Stat
              n={counts.refill}
              label="Refill soon"
              className="text-warn"
              active={floorFilter === "refill"}
              onClick={() => setFloorFilter("refill")}
            />
            <Stat
              n={counts.expired}
              label="Time's up"
              className="text-accent"
              active={floorFilter === "expired"}
              onClick={() => setFloorFilter("expired")}
            />
            <Stat n={freeDevices.length} label="Hookahs free" />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {rows.length > 0 && (
                <div className="rounded-xl border border-line bg-card px-3 py-2 text-sm">
                  <span className="text-ink-soft">Live </span>
                  <span className={`${HEADING} font-semibold tabular-nums`}>{formatMoney(liveRevenue, snap.currency)}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null)
                  setFloorFilter("all")
                  revealPanel()
                }}
                className={`${BTN_PRIMARY} !min-h-[48px]`}
              >
                + New session
              </button>
            </div>
          </div>

          {/* Sound toggle + stock toggle (compact) */}
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-soft">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={soundAlert}
                onChange={(e) => changeSoundAlert(e.target.checked)}
                className="rounded border-line-strong"
              />
              Beep when time’s up
            </label>
            {(coalTracking || hasStockTracking) && (
              <button
                type="button"
                onClick={() => setStockOpen((v) => !v)}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-colors ${
                  stockOpen ? "border-line-strong bg-tint text-ink" : "border-transparent hover:bg-tint"
                }`}
                aria-expanded={stockOpen}
              >
                Coal & stock
                {lowStockCount > 0 && (
                  <span className="rounded-full bg-warn/20 px-1.5 py-0.5 text-xs font-semibold text-warn">{lowStockCount}</span>
                )}
                <span className="text-ink-muted" aria-hidden>
                  {stockOpen ? "▴" : "▾"}
                </span>
              </button>
            )}
            {floorFilter !== "all" && (
              <button type="button" onClick={() => setFloorFilter("all")} className="text-sm font-medium text-ink underline-offset-2 hover:underline">
                Clear filter
              </button>
            )}
          </div>

          {/* Coal & stock quick view */}
          {stockOpen && (coalTracking || hasStockTracking) && (
            <div className={`${CARD} space-y-3 p-4`} role="region" aria-label="Coal and stock">
              {coalTracking && (
                <div className="space-y-2">
                  <p className={LABEL}>Coals (live estimate)</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl border border-line bg-canvas px-3 py-2">
                      <p className={`${HEADING} text-lg font-bold tabular-nums`}>{coalStats.coalsInUse}</p>
                      <p className="text-xs text-ink-soft">In use now</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas px-3 py-2">
                      <p className={`${HEADING} text-lg font-bold tabular-nums`}>{coalStats.sessions}</p>
                      <p className="text-xs text-ink-soft">Sessions</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas px-3 py-2">
                      <p className={`${HEADING} text-lg font-bold tabular-nums`}>{coalStats.refills}</p>
                      <p className="text-xs text-ink-soft">Refills</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas px-3 py-2">
                      <p className={`${HEADING} text-lg font-bold tabular-nums`}>
                        {coalUnitCost > 0 ? formatMoney(coalStats.coalsInUse * coalUnitCost, snap.currency) : "—"}
                      </p>
                      <p className="text-xs text-ink-soft">Est. cost</p>
                    </div>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {coalsPerSession} coal{coalsPerSession === 1 ? "" : "s"}/session · {coalsPerRefill} per refill
                    {coalLowThreshold > 0 ? ` · low alert at ${coalLowThreshold}` : ""}
                  </p>
                </div>
              )}

              {hasStockTracking && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className={LABEL}>Flavour stock</p>
                    {lowStockCount > 0 && (
                      <span className="text-xs font-semibold text-warn">{lowStockCount} low</span>
                    )}
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {stockRows.map((row) => (
                      <div
                        key={row.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                          row.isLow ? "border-warn/40 bg-warn/[0.06]" : "border-line bg-canvas"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{row.name}</p>
                          <p className="text-xs text-ink-soft">
                            {row.stockGrams.toFixed(0)} g
                            {row.sessionsLeft != null ? ` · ~${row.sessionsLeft} sessions` : ""}
                          </p>
                        </div>
                        {row.isLow ? (
                          <span className="shrink-0 rounded-full bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">Low</span>
                        ) : (
                          <span className="shrink-0 text-xs text-ink-muted">OK</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!coalTracking && !hasStockTracking && (
                <p className="text-sm text-ink-muted">Coal tracking and flavour stock are not enabled.</p>
              )}
            </div>
          )}
        </div>

        {requestsSlot}

        <section aria-label="Live sessions" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredRows.map(({ s, remaining, signed, status }) => {
            const isSel = selectedId === s.id
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={isSel}
                onClick={() => {
                  setSelectedId(s.id)
                  setEndingId(null)
                  setRefillConfirmId(null)
                  revealPanel()
                }}
                className={`flex h-40 flex-col gap-1.5 rounded-2xl p-4 text-left transition-all ${TILE_LOOK[status]} ${
                  isSel ? "outline outline-2 outline-offset-2 outline-ink shadow-md" : "hover:shadow-sm"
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

          {floorFilter === "all" &&
            freeStations.map((st) => {
              const picked = !selected && stationId === st.id
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => {
                    setSelectedId(null)
                    setStationId(st.id)
                    revealPanel()
                  }}
                  className={`flex h-40 flex-col gap-1.5 rounded-2xl border border-dashed border-line-strong bg-canvas p-4 text-left transition-colors hover:bg-tint hover:border-line ${
                    picked ? "outline outline-2 outline-offset-2 outline-ink" : ""
                  }`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className={`min-w-0 truncate text-base font-semibold ${HEADING}`}>{st.name}</span>
                    <span className="shrink-0 rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold text-ink-soft">Free</span>
                  </span>
                  <span className="text-xs text-ink-muted">No session</span>
                  <span className="mt-auto text-sm font-medium text-ink-soft">Tap to start here</span>
                </button>
              )
            })}

          {filteredRows.length === 0 && (floorFilter !== "all" || freeStations.length === 0) && (
            <div className={`${CARD} col-span-full px-4 py-12 text-center`}>
              <p className="text-sm font-medium text-ink">
                {floorFilter === "all"
                  ? "No live sessions"
                  : floorFilter === "expired"
                    ? "No sessions over time"
                    : floorFilter === "refill"
                      ? "Nothing needs a refill right now"
                      : floorFilter === "paused"
                        ? "No paused sessions"
                        : "No running sessions"}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {floorFilter === "all"
                  ? "Start one from the panel on the right."
                  : "Switch filter or start a new session."}
              </p>
              {floorFilter !== "all" && (
                <button type="button" onClick={() => setFloorFilter("all")} className={`${BTN} mt-4`}>
                  Show all
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {/* ================= RIGHT: ticket or new session ================= */}
      <aside ref={panelRef} className="min-w-0 scroll-mt-3 space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
        {flash && (
          <p
            role={flash.kind === "error" ? "alert" : "status"}
            className={`rounded-xl px-3 py-2.5 text-sm font-medium ${
              flash.kind === "error" ? "bg-accent/10 text-accent" : "bg-success/10 text-success"
            }`}
          >
            {flash.text}
          </p>
        )}

        {selected ? (
          /* ---------- Session ticket ---------- */
          (() => {
            const { s, remaining, signed, status } = selected
            const sessionPrice = Math.max(s.totalAmount - s.refillTotal, 0)
            return (
              <section className={`${CARD} flex flex-col gap-4 p-5`} aria-label="Session ticket">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className={`${HEADING} truncate text-2xl font-bold`}>{s.stationName ?? s.deviceCode}</h3>
                    <p className="mt-0.5 truncate text-sm text-ink-soft">
                      Hookah {s.deviceCode} · started {startedAt(s.startTime)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[status]}`}>
                    {STATUS_LABEL[status]}
                  </span>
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

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      // A refill that costs money asks first; a free one goes straight through.
                      if (s.refillPrice > 0) setRefillConfirmId(refillConfirmId === s.id ? null : s.id)
                      else onRefill(s)
                    }}
                    disabled={busy || s.paused}
                    className={`${BTN_PRIMARY} !min-h-[48px] !px-3 !text-sm`}
                  >
                    Refill{s.refillPrice > 0 ? ` · ${formatMoney(s.refillPrice, snap.currency)}` : ""}
                  </button>
                  {s.paused ? (
                    <button type="button" onClick={() => onResume(s)} disabled={busy} className={`${BTN} !min-h-[48px]`}>
                      Resume
                    </button>
                  ) : (
                    <button type="button" onClick={() => onPause(s)} disabled={busy} className={`${BTN} !min-h-[48px]`}>
                      Pause
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEndingId(endingId === s.id ? null : s.id)
                      setEndMethod(DEFAULT_PAYMENT_METHOD)
                      setTipState(NO_TIP)
                    }}
                    disabled={busy}
                    className={`${BTN} !min-h-[48px]`}
                  >
                    End…
                  </button>
                  {!onPhone && (
                    <button
                      type="button"
                      onClick={() => void printReceipt(receiptForSession(s))}
                      disabled={printing}
                      className={`${BTN} !min-h-[48px]`}
                    >
                      {printing ? "Printing…" : "Receipt"}
                    </button>
                  )}
                </div>

                {refillConfirmId === s.id && (
                  <div className="space-y-3 rounded-xl bg-tint p-3">
                    <p className="text-sm text-ink">
                      A refill adds {formatMoney(s.refillPrice, snap.currency)} (total becomes{" "}
                      {formatMoney(s.totalAmount + s.refillPrice, snap.currency)}). Collect it from the customer.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setRefillConfirmId(null)} disabled={busy} className={BTN}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRefillConfirmId(null)
                          onRefill(s)
                        }}
                        className={`${BTN_PRIMARY} !min-h-[44px] !px-4 !text-sm`}
                      >
                        Refill · {formatMoney(s.refillPrice, snap.currency)}
                      </button>
                    </div>
                  </div>
                )}

                {endingId === s.id && (
                  <div className="space-y-3 rounded-xl bg-tint p-3">
                    {s.paymentMethod ? (
                      <p className="text-sm text-ink">
                        Already paid by {paymentLabel(s.paymentMethod)}.
                        {s.refillTotal > 0 ? ` Refills added since (${formatMoney(s.refillTotal, snap.currency)}): make sure that was collected.` : ""}{" "}
                        The device becomes available again.
                      </p>
                    ) : s.onPodBill ? (
                      <p className="text-sm text-ink">This goes on the bill for {s.stationName ?? "the pod"}. Take payment there with Mark paid.</p>
                    ) : (
                      <div className="space-y-2">
                        <p className={LABEL}>Paid by</p>
                        <div className="grid grid-cols-3 gap-2">
                          {PAYMENT_METHODS.map((m) => (
                            <button
                              key={m.value}
                              type="button"
                              aria-pressed={endMethod === m.value}
                              onClick={() => setEndMethod(m.value)}
                              className={`${CHIP} ${endMethod === m.value ? TILE_ON : TILE_OFF}`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {snap.settings.tipsEnabled && !(s.onPodBill && !s.paymentMethod) && (
                      <TipPicker
                        key={s.id}
                        base={s.totalAmount}
                        currency={snap.currency}
                        sessionMethod={s.paymentMethod ?? endMethod}
                        disabled={busy}
                        onChange={setTipState}
                      />
                    )}
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setEndingId(null)} disabled={busy} className={BTN}>
                        Keep running
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmEnd(s)}
                        disabled={busy || (snap.settings.tipsEnabled && !tipState.valid)}
                        className={BTN_DANGER}
                      >
                        {busy ? "Ending…" : "End session"}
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
                      {s.paymentMethod ? `Paid by ${paymentLabel(s.paymentMethod)}` : "Not recorded"}
                    </span>
                  </div>
                </div>

                <button type="button" onClick={() => setSelectedId(null)} className={BTN}>
                  Back to new session
                </button>
              </section>
            )
          })()
        ) : (
          /* ---------- New session ---------- */
          <section className={`${CARD} flex flex-col p-5`} aria-label="New session">
            <div className="flex shrink-0 items-center justify-between gap-3">
              <h3 className={`${HEADING} text-xl font-bold`}>New session</h3>
              <button type="button" onClick={() => setScanOpen(true)} disabled={busy || snap.devices.length === 0} className={BTN}>
                Scan QR
              </button>
            </div>

            {noSetup ? (
              <p className="mt-3 text-sm text-ink-muted">
                {flavours.length === 0
                  ? "No flavours are in stock yet. A manager needs to add one first."
                  : "No hookahs have been added yet. A manager needs to add one first."}
              </p>
            ) : (
              <>
                <div className="mt-4 min-h-0 flex-1 space-y-5">
                  {/* Flavour */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className={LABEL}>Flavour</p>
                      {flavours.length > 8 && (
                        <input
                          value={flavourQuery}
                          onChange={(e) => setFlavourQuery(e.target.value)}
                          placeholder="Search flavours…"
                          aria-label="Search flavours"
                          className={`${FIELD} !h-10 !w-44`}
                        />
                      )}
                    </div>
                    <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1">
                      {shownFlavours.length === 0 && <p className="col-span-full text-sm text-ink-muted">No flavour matches.</p>}
                      {shownFlavours.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={flavour?.id === f.id}
                          onClick={() => setProductId(f.id)}
                          className={`${TILE_SM} ${flavour?.id === f.id ? TILE_ON : TILE_OFF}`}
                        >
                          <span className="block truncate font-semibold">{f.name}</span>
                          <span className="block text-xs opacity-80">{formatMoney(f.currentPrice, snap.currency)}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Station */}
                  {activeStations.length > 0 && (
                    <div className="space-y-2">
                      <p className={LABEL}>
                        Station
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
                      <div role="group" aria-label={stationRequired ? "Station (required)" : "Station"} className="flex flex-wrap gap-2">
                        {activeStations.map((st) => {
                          const sel = effectiveStation?.id === st.id
                          return (
                            <button
                              key={st.id}
                              type="button"
                              aria-pressed={sel}
                              onClick={() => setStationId(stationId === st.id ? "" : st.id)}
                              className={`${CHIP} ${sel ? TILE_ON : TILE_OFF}`}
                            >
                              {st.name}
                            </button>
                          )
                        })}
                      </div>
                      {stationMissing && flavour && device && (
                        <p className="text-xs text-accent">Pick where this customer is sitting to start the session.</p>
                      )}
                    </div>
                  )}

                  {/* Hookah */}
                  <div className="space-y-2">
                    <p className={LABEL}>Hookah</p>
                    {!device ? (
                      <p className="text-sm text-accent">Every hookah is in use or under maintenance.</p>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-line-strong bg-card px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {device.deviceCode}
                            {device.deviceName ? <span className="font-normal text-ink-muted"> · {device.deviceName}</span> : null}
                          </p>
                          <p className="truncate text-xs text-ink-muted">
                            {deviceIsAuto ? "Auto-assigned" : "Chosen"}
                            {stationName(device.locationId) ? ` · usually at ${stationName(device.locationId)}` : ""}
                            {` · ${freeDevices.length} free`}
                          </p>
                        </div>
                        <button type="button" onClick={() => setPickerOpen(true)} disabled={busy} className={BTN}>
                          Change
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Payment */}
                  <div className="space-y-2">
                    <p className={LABEL}>Paid by</p>
                    <div className="grid grid-cols-3 gap-2">
                      {PAYMENT_METHODS.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          aria-pressed={payment === m.value}
                          onClick={() => setPayment(m.value)}
                          className={`${CHIP} ${payment === m.value ? TILE_ON : TILE_OFF}`}
                        >
                          {m.label}
                        </button>
                      ))}
                      {onQrPaid && snap.onlinePayment && (
                        <button
                          type="button"
                          aria-pressed={payment === "qr"}
                          onClick={() => setPayment("qr")}
                          className={`${CHIP} col-span-3 ${payment === "qr" ? TILE_ON : TILE_OFF}`}
                        >
                          Pay by QR (customer’s phone)
                        </button>
                      )}
                    </div>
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
                </div>

                {/* Footer */}
                <div className="mt-5 shrink-0 space-y-3 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy || qrBusy || !flavour || !device || stationMissing}
                    className={`${BTN_PRIMARY} w-full`}
                  >
                    {busy || qrBusy
                      ? "Working…"
                      : flavour && device && stationMissing
                        ? "Pick a station to start"
                        : flavour && device
                          ? `Start ${device.deviceCode}${effectiveStation ? ` · ${effectiveStation.name}` : ""} · ${formatMoney(flavour.currentPrice, snap.currency)}`
                          : !device
                            ? "No free hookah"
                            : "Pick a flavour to start"}
                  </button>
                  {!onPhone && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <label className="flex min-h-[44px] items-center gap-2 text-ink">
                        <input type="checkbox" checked={autoPrint} onChange={(e) => changeAutoPrint(e.target.checked)} />
                        Print receipt on start
                      </label>
                      <button
                        type="button"
                        onClick={() => lastReceipt && void printReceipt(lastReceipt)}
                        disabled={!lastReceipt || printing}
                        className={BTN}
                      >
                        {printing ? "Printing…" : "Reprint last receipt"}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </aside>
    </div>
  )
}
