"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { loadStaffQueue, staffCall, staffDone, staffRemove } from "./actions"
import type { QueueReply, StaffQueue, StaffQueueEntry } from "./types"

const REFRESH_MS = 10_000

export function QueueScreen({ slug, home, initial }: { slug: string; home: string; initial: StaffQueue }) {
  const [queue, setQueue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState<StaffQueueEntry | null>(null)
  const [now, setNow] = useState<number | null>(null)
  const busyRef = useRef(false)
  // Bumped by every button press, so a slower refresh can't put old names back.
  const version = useRef(0)

  const apply = useCallback(
    (res: QueueReply) => {
      if (res.ok) return setQueue(res.queue)
      if (res.signedOut) return window.location.replace(home)
      setError(res.error)
    },
    [home],
  )

  const refresh = useCallback(async () => {
    if (busyRef.current || document.visibilityState !== "visible") return
    const started = version.current
    try {
      const res = await loadStaffQueue(slug)
      if (version.current !== started) return
      apply(res)
      setNow(Date.now())
      if (res.ok) setError((e) => (e.startsWith("Couldn't") ? "" : e))
    } catch {
      setError("Couldn't reach the server. This list may be out of date.")
    }
  }, [slug, apply])

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [refresh])

  async function act(action: typeof staffCall, entry: StaffQueueEntry) {
    if (busyRef.current) return
    busyRef.current = true
    version.current += 1
    setBusy(true)
    setError("")
    let failed = false
    try {
      const res = await action(slug, entry.id)
      apply(res)
      failed = !res.ok
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    busyRef.current = false
    setBusy(false)
    setRemoving(null)
    if (failed) void refresh() // usually someone else got there first
  }

  const minutes = (iso: string) => (now === null ? "" : `${Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))} min`)
  const next = queue.waiting[0]

  return (
    <>
      <p className="st-counts">
        <span><b>{queue.waiting.length}</b>Waiting</span>
        <span><b>{queue.serving.length}</b>Being served</span>
        <span><b>{queue.doneToday}</b>Done today</span>
      </p>
      <button type="button" className="st-big" disabled={busy || !next} onClick={() => next && void act(staffCall, next)}>
        {next ? `Call next: ${next.ticket}` : "Nobody waiting"}
      </button>
      {error && <p role="alert">{error}</p>}

      {queue.serving.length > 0 && <h2>Now serving</h2>}
      {queue.serving.map((q) => (
        <div key={q.id} className="st-card st-serving">
          <strong>{q.ticket} · {q.name}</strong>
          <p>{q.service} · {minutes(q.since)}</p>
          <div className="st-row">
            <button type="button" disabled={busy} onClick={() => void act(staffDone, q)}>Done</button>
            <button type="button" className="st-plain" disabled={busy} onClick={() => setRemoving(q)}>Remove</button>
          </div>
        </div>
      ))}

      {queue.waiting.length > 0 && <h2>Waiting</h2>}
      {queue.waiting.map((q) => (
        <div key={q.id} className="st-card">
          <strong>{q.ticket} · {q.name}</strong>
          <p>
            {q.service} · waiting {minutes(q.since)}
            {q.runningLate && <em> · Running late</em>}
          </p>
          <div className="st-row">
            <button type="button" disabled={busy} onClick={() => void act(staffCall, q)}>Call</button>
            <button type="button" className="st-plain" disabled={busy} onClick={() => setRemoving(q)}>Remove</button>
          </div>
        </div>
      ))}

      {removing && (
        <div className="st-sheet" role="dialog" aria-modal="true" aria-label="Remove from the queue">
          <div className="st-card">
            <h2>Remove {removing.name}?</h2>
            <p>{removing.ticket} will be taken out of the queue. This can't be undone.</p>
            <button type="button" className="st-danger" disabled={busy} onClick={() => void act(staffRemove, removing)}>
              {busy ? "Removing…" : "Remove"}
            </button>
            <button type="button" className="st-plain" disabled={busy} onClick={() => setRemoving(null)}>Keep in queue</button>
          </div>
        </div>
      )}
    </>
  )
}
