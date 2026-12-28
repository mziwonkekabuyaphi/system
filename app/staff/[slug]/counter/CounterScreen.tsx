"use client"

// The admin's own counter (ShishaCounter and RequestsPanel), with the staff phone's actions and PIN lock.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ShishaCounter } from "@/app/admin/shisha/ShishaCounter"
import { RequestsPanel } from "@/app/admin/shisha/ShishaManager"
import type { ShishaActionOk, ShishaSession, ShishaSnapshot } from "@/app/admin/shisha/shisha-types"
import {
  counterAccept,
  counterEnd,
  counterPause,
  counterRefill,
  counterReject,
  counterResume,
  counterStart,
  loadCounter,
  lockCounter,
  unlockCounter,
} from "./actions"
import type { CounterSent, Fail } from "./types"

const REFRESH_MS = 10_000
type Notice = { kind: "success" | "error" | "warning"; text: string }
const NOTICE_LOOK = { success: "border-success/40 text-success", warning: "border-warn/40 text-warn", error: "border-accent/40 text-accent" }

export function CounterScreen({
  slug,
  home,
  initial,
  timezone,
  idleSeconds,
}: {
  slug: string
  home: string
  initial: ShishaSnapshot | null
  timezone: string
  idleSeconds: number
}) {
  const [snap, setSnap] = useState(initial)
  const [zone, setZone] = useState(timezone)
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [stale, setStale] = useState(false)
  // The timers count from the phone's clock, so the counter is drawn only in the browser.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const busyRef = useRef(false)
  // Bumped by every tap and every lock, so a slower refresh can't undo what just happened.
  const version = useRef(0)
  const touchedAt = useRef(0)
  const usedSinceLoad = useRef(false)

  const open = snap !== null

  const lockScreen = useCallback((message: string) => {
    version.current += 1
    setSnap(null)
    setPin("")
    setNotice(message ? { kind: "error", text: message } : null)
  }, [])

  const refused = useCallback(
    (res: Fail) => {
      if (res.signedOut) window.location.replace(home)
      else if (res.locked) lockScreen(res.error)
      else setNotice({ kind: "error", text: res.error })
    },
    [home, lockScreen],
  )

  const refresh = useCallback(
    async (active: boolean) => {
      const started = version.current
      try {
        const res = await loadCounter(slug, active)
        if (version.current !== started) return
        if (res.ok) {
          setSnap(res.snap)
          setStale(false)
        } else if (res.signedOut || res.locked) refused(res)
        else setStale(true)
      } catch {
        setStale(true)
      }
    },
    [slug, refused],
  )

  const lockNow = useCallback(
    (message: string) => {
      lockScreen(message)
      void lockCounter(slug).catch(() => {})
    },
    [slug, lockScreen],
  )

  // Lock after a few minutes without a touch. The server enforces the same limit on its own.
  useEffect(() => {
    if (!open) return
    touchedAt.current = Date.now()
    const touched = () => {
      touchedAt.current = Date.now()
      usedSinceLoad.current = true
    }
    const idle = () => Date.now() - touchedAt.current >= idleSeconds * 1000
    const poll = () => {
      if (document.visibilityState !== "visible" || busyRef.current || idle()) return
      const active = usedSinceLoad.current
      usedSinceLoad.current = false
      void refresh(active)
    }
    const tick = setInterval(() => {
      if (idle()) lockNow("Locked because it wasn't being used.")
    }, 1000)
    const timer = setInterval(poll, REFRESH_MS)
    const back = () => {
      if (document.visibilityState !== "visible") return
      if (idle()) lockNow("Locked because it wasn't being used.")
      else poll()
    }
    window.addEventListener("pointerdown", touched)
    window.addEventListener("keydown", touched)
    document.addEventListener("visibilitychange", back)
    return () => {
      clearInterval(tick)
      clearInterval(timer)
      window.removeEventListener("pointerdown", touched)
      window.removeEventListener("keydown", touched)
      document.removeEventListener("visibilitychange", back)
    }
  }, [open, idleSeconds, refresh, lockNow])

  useEffect(() => {
    if (notice?.kind !== "success") return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  async function run(action: () => Promise<CounterSent>, text: string | ((r: ShishaActionOk) => string)): Promise<boolean> {
    if (busyRef.current) return false
    busyRef.current = true
    version.current += 1
    setBusy(true)
    setNotice(null)
    let ok = false
    try {
      const res = await action()
      if (res.ok) {
        ok = true
        const done = res.message ?? (typeof text === "function" ? text(res) : text)
        setNotice(res.warning ? { kind: "warning", text: `${done} ${res.warning}` } : { kind: "success", text: done })
      } else refused(res)
      if (res.ok || !(res.signedOut || res.locked)) await refresh(true)
    } catch {
      setNotice({ kind: "error", text: "Couldn't reach the server. Check the list before trying again." })
    }
    busyRef.current = false
    setBusy(false)
    return ok
  }

  async function unlock() {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const res = await unlockCounter(slug, pin)
      setPin("")
      if (!res.ok) refused(res)
      else {
        const next = await loadCounter(slug, true)
        if (next.ok) {
          setZone(next.timezone)
          setSnap(next.snap)
          setStale(false)
        } else refused(next)
      }
    } catch {
      setNotice({ kind: "error", text: "Couldn't reach the server. Check your connection and try again." })
    }
    busyRef.current = false
    setBusy(false)
  }

  const occupiedDeviceIds = useMemo(
    () => new Set((snap?.sessions ?? []).map((s) => s.deviceId).filter((id): id is string => Boolean(id))),
    [snap],
  )

  if (!snap) {
    return (
      <div className="st" style={{ minHeight: 0, background: "transparent" }}>
        <main className="st-body">
          <form
            className="st-card"
            onSubmit={(e) => {
              e.preventDefault()
              void unlock()
            }}
          >
            <h2>Enter your PIN</h2>
            <p>Use the same PIN you clock in with.</p>
            <input type="password" inputMode="numeric" autoComplete="off" aria-label="Your PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
            {notice && <p role="alert">{notice.text}</p>}
            <button type="submit" disabled={busy || !pin}>{busy ? "Checking…" : "Unlock"}</button>
          </form>
        </main>
      </div>
    )
  }

  const refillText = (s: ShishaSession) => (r: ShishaActionOk) =>
    r.charged && r.charged > 0
      ? `${s.deviceCode} refilled · ${new Intl.NumberFormat("en-ZA", { style: "currency", currency: snap.currency }).format(r.charged)} charged.`
      : `${s.deviceCode} refilled.`

  return (
    <div className="space-y-3 px-3 pb-10 pt-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => lockNow("")}
          className="min-h-[44px] rounded-xl border border-line-strong bg-card px-4 text-sm font-medium text-ink"
        >
          Lock now
        </button>
      </div>
      {stale && (
        <p role="alert" className="rounded-xl border border-warn/40 bg-card px-4 py-3 text-sm text-warn">
          Couldn&apos;t reach the server. This list may be out of date.
        </p>
      )}
      {/* Fixed, so it is seen wherever the person has scrolled to. */}
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`fixed inset-x-3 bottom-3 z-40 flex items-start justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg ${NOTICE_LOOK[notice.kind]}`}
        >
          <span className="min-w-0 break-words">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 font-semibold">
            Close
          </button>
        </div>
      )}
      {!mounted ? (
        <p className="p-4 text-center text-sm text-ink-muted">Loading…</p>
      ) : (
        <ShishaCounter
          phone
          snap={snap}
          timezone={zone}
          busy={busy}
          occupiedDeviceIds={occupiedDeviceIds}
          requestsSlot={
            snap.requests.length > 0 ? (
              <RequestsPanel
                embedded
                snap={snap}
                busy={busy}
                occupiedDeviceIds={occupiedDeviceIds}
                onAccept={(req, input) => run(() => counterAccept(slug, { requestId: req.id, ...input }), "Request accepted.")}
                onReject={(req, reason) => run(() => counterReject(slug, req.id, reason), "Request rejected.")}
              />
            ) : null
          }
          onStart={(input) => run(() => counterStart(slug, input), "Session started.")}
          onPause={(s) => void run(() => counterPause(slug, s.id), `${s.deviceCode} paused.`)}
          onResume={(s) => void run(() => counterResume(slug, s.id), `${s.deviceCode} resumed.`)}
          onRefill={(s) => void run(() => counterRefill(slug, s.id), refillText(s))}
          onEnd={(s, method, tip) => run(() => counterEnd(slug, s.id, method, tip), `${s.deviceCode} session ended.`)}
        />
      )}
    </div>
  )
}
