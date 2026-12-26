"use client"

import { useCallback, useEffect, useState } from "react"
import { loadStaffDay } from "./actions"
import type { StaffBooking, StaffDay } from "./types"

const REFRESH_MS = 30_000
const LABEL: Record<StaffBooking["state"], string> = {
  checked_in: "Checked in",
  confirmed: "Booked",
  unpaid: "Not paid yet",
  unapproved: "Waiting for approval",
  completed: "Done",
}

export function DayList({ slug, home, initial }: { slug: string; home: string; initial: StaffDay }) {
  const [day, setDay] = useState(initial)
  const [error, setError] = useState("")

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible") return
    try {
      const res = await loadStaffDay(slug)
      if (res.ok) {
        setDay(res.day)
        setError("")
      } else if (res.signedOut) window.location.replace(home)
      else setError(res.error)
    } catch {
      setError("Couldn't reach the server. This list may be out of date.")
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

  const left = day.bookings.filter((b) => b.state !== "completed").length

  return (
    <>
      <h2>{day.date} · {day.everyone ? "Everyone" : "Your bookings"}</h2>
      <p>{day.bookings.length} today, {left} still to do</p>
      {error && <p role="alert">{error}</p>}
      {day.bookings.length === 0 && <div className="st-card"><p>No bookings today.</p></div>}
      {day.bookings.map((b) => (
        <div key={b.id} className="st-card st-booking" data-state={b.state}>
          <strong>{b.time} – {b.end} · {b.name}</strong>
          <p>{b.service}{b.staff && ` · with ${b.staff}`}</p>
          <p>{b.ticket} · <span className="st-state">{LABEL[b.state]}</span></p>
        </div>
      ))}
      <button type="button" className="st-plain" onClick={() => void refresh()}>Refresh</button>
    </>
  )
}
