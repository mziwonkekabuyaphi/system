"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { startCamera, type CameraHandle } from "@/lib/scanner/camera"
import { feedback, unlockAudio } from "@/lib/scanner/feedback"
import { checkInBooking, findBooking, type ScannedBooking } from "./actions"

const BTN = "w-full rounded-xl border border-ink-muted/30 px-4 py-3 text-base text-ink disabled:opacity-50"
const PRIMARY = "w-full rounded-xl bg-primary px-4 py-4 text-lg font-semibold text-on-primary disabled:opacity-50"

export function BookingScanner() {
  const host = useRef<HTMLDivElement>(null)
  const camera = useRef<CameraHandle | null>(null)
  const busyRef = useRef(false)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState("")
  const [booking, setBooking] = useState<ScannedBooking | null>(null)
  const [error, setError] = useState("")

  async function run(action: typeof findBooking, value: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError("")
    try {
      const res = await action(value)
      if (res.ok) {
        setBooking(res.booking)
        feedback(!res.booking.blocked, true, true)
      } else {
        setError(res.error)
        feedback(false, true, true)
      }
    } catch {
      setError("No connection. Try again.")
    }
    setBusy(false)
  }

  // The camera only runs while we are waiting for a ticket.
  useEffect(() => {
    if (!on || booking || error || !host.current) return
    let gone = false
    startCamera({ host: host.current, hostId: "booking-reader", facing: "environment", onCode: (t) => void run(findBooking, t) })
      .then((h) => (gone ? void h.stop() : void (camera.current = h)))
      .catch(() => {
        setOn(false)
        setError("Couldn't open the camera. Allow camera access, or type the reference.")
      })
    return () => {
      gone = true
      void camera.current?.stop()
      camera.current = null
    }
  }, [on, booking, error])

  function next() {
    busyRef.current = false
    setBooking(null)
    setError("")
    setCode("")
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void run(findBooking, code)
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 p-4">
      <a href="/admin" className="text-sm text-ink-muted">Back to admin</a>
      <h1 className="font-[family-name:var(--font-admin-serif)] text-xl text-ink">Check in a booking</h1>

      {booking ? (
        <div className="flex flex-col gap-3" role="status">
          <p className={`text-lg font-semibold ${booking.blocked ? "text-accent" : "text-success"}`}>
            {booking.blocked ?? (booking.checkedInAt ? "Checked in" : "Ready to check in")}
          </p>
          <p className="text-3xl text-ink">{booking.customer}</p>
          <p className="text-ink">{booking.service}</p>
          <p className="text-ink-muted">{booking.when}{booking.staff ? ` with ${booking.staff}` : ""}</p>
          <p className="text-sm text-ink-muted">Ref {booking.reference}</p>
          {!booking.blocked && !booking.checkedInAt && (
            <button
              type="button"
              disabled={busy}
              className={PRIMARY}
              onClick={() => {
                busyRef.current = false
                void run(checkInBooking, booking.reference)
              }}
            >
              Check in
            </button>
          )}
          <button type="button" disabled={busy} className={BTN} onClick={next}>Scan next ticket</button>
        </div>
      ) : error ? (
        <div className="flex flex-col gap-3" role="alert">
          <p className="text-lg text-accent">{error}</p>
          <button type="button" className={BTN} onClick={next}>Try again</button>
        </div>
      ) : (
        <>
          {on ? (
            <div ref={host} id="booking-reader" className="relative aspect-square overflow-hidden rounded-xl bg-ink" />
          ) : (
            <button type="button" className={PRIMARY} onClick={() => { unlockAudio(); setOn(true) }}>Start camera</button>
          )}
          <form onSubmit={submit} className="flex flex-col gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Or type the reference"
              aria-label="Booking reference"
              autoFocus
              className="rounded-xl border border-ink-muted/30 bg-transparent px-4 py-3 text-ink"
            />
            <button type="submit" disabled={busy || !code.trim()} className={BTN}>{busy ? "Finding…" : "Find booking"}</button>
          </form>
        </>
      )}
    </div>
  )
}
