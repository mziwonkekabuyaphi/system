"use client"

// Loads and sends for the admin's own floor screen (ShishaFloorPos), with the staff phone's actions.
import { useCallback, useEffect, useRef, useState } from "react"
import { ShishaFloorPos } from "@/app/admin/shisha/ShishaFloorPos"
import type { ShishaSnapshot } from "@/app/admin/shisha/shisha-types"
import { loadFloor, sendFloorEnd, sendFloorOrder, sendFloorRefill } from "./actions"
import type { FloorSent } from "./types"

const REFRESH_MS = 10_000
type Notice = { kind: "success" | "error" | "warning"; text: string }

export function FloorScreen({ slug, home, initial, timezone }: { slug: string; home: string; initial: ShishaSnapshot; timezone: string }) {
  const [snap, setSnap] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [stale, setStale] = useState(false)
  // The timers count from the phone's clock, so the screen is drawn only in the browser (as in admin).
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const busyRef = useRef(false)
  // Bumped by every send, so a slower refresh can't undo what was just sent.
  const version = useRef(0)

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible") return
    const started = version.current
    try {
      const res = await loadFloor(slug)
      if (version.current !== started) return
      if (res.ok) {
        setSnap(res.snap)
        setStale(false)
      } else if (res.signedOut) window.location.replace(home)
      else setStale(true)
    } catch {
      setStale(true)
    }
  }, [slug, home])

  useEffect(() => {
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [refresh])

  async function send(action: () => Promise<FloorSent>, text: string): Promise<boolean> {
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
        setNotice({ kind: "success", text })
      } else if (res.signedOut) window.location.replace(home)
      else setNotice({ kind: "error", text: res.error })
    } catch {
      setNotice({ kind: "error", text: "Couldn't reach the server. Check your connection and try again." })
    }
    busyRef.current = false
    setBusy(false)
    void refresh()
    return ok
  }

  return (
    <div className="px-3 pt-3">
      {stale && (
        <p role="alert" className="mb-3 rounded-xl border border-warn/40 bg-card px-4 py-3 text-sm text-warn">
          Couldn&apos;t reach the server. This list may be out of date.
        </p>
      )}
      {!mounted ? (
        <p className="p-4 text-center text-sm text-ink-muted">Loading…</p>
      ) : (
      <ShishaFloorPos
        snap={snap}
        timezone={timezone}
        busy={busy}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
        onOrder={(input) => send(() => sendFloorOrder(slug, input), "Sent to the counter.")}
        onRefill={(s, clientRef) => send(() => sendFloorRefill(slug, s.id, clientRef), "Refill sent to the counter.")}
        onEnd={(s, method, clientRef) => send(() => sendFloorEnd(slug, s.id, method, clientRef), "Sent to the counter.")}
      />
      )}
    </div>
  )
}
