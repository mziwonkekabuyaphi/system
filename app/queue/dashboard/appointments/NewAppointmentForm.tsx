// app/admin/booking/NewAppointmentDialog.tsx
//
// "New appointment" form for the Appointments screen. Everything that
// decides what's bookable — services, dates, free times, the final insert —
// comes from server actions that wrap lib/services/booking.ts (the same
// functions WhatsApp and the kiosk use). Nothing here computes availability.
//
// Rendered as the child of <AdminDialog>, which unmounts it on close, so the
// form state resets every time it's opened.
"use client"

import { useEffect, useRef, useState } from "react"

import {
  createAdminBooking,
  getAdminBookableServices,
  getAdminBookingDates,
  getAdminBookingSlots,
  getAdminRecurringAllowed,
} from "./demoActions"
import type { AdminBookableService, AdminSeriesSkip } from "../../../admin/actions"

const FIELD =
  "mt-1 w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none focus:border-accent"
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
const BTN_PRIMARY =
  "rounded-md bg-primary px-3 py-1.5 text-sm text-on-primary hover:bg-primary-hover-strong disabled:cursor-not-allowed disabled:opacity-50"

export function NewAppointmentForm({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (result: {
    bookingReference: string
    ticketLabel: string | null
    startTime: string
    dateISO: string
    created: number
    skipped: AdminSeriesSkip[]
  }) => void
}) {
  const [services, setServices] = useState<AdminBookableService[] | null>(null)
  const [dates, setDates] = useState<Array<{ date: string; label: string }>>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [serviceId, setServiceId] = useState("")
  const [date, setDate] = useState("")
  const [slots, setSlots] = useState<Array<{ start: string; label: string }> | null>(null)
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slotsError, setSlotsError] = useState<string | null>(null)
  const [slotStart, setSlotStart] = useState("")
  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  // Repeating appointments: only offered while Booking rules > Allow recurring appointments is on.
  const [recurringAllowed, setRecurringAllowed] = useState(false)
  const [repeatEvery, setRepeatEvery] = useState<"none" | "7" | "14">("none")
  const [repeatCount, setRepeatCount] = useState(4)

  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [s, d] = await Promise.all([getAdminBookableServices(), getAdminBookingDates()])
      if (cancelled) return
      if (!s.ok) return setLoadError(s.error)
      if (!d.ok) return setLoadError(d.error)
      setServices(s.services)
      setDates(d.dates)
      if (d.dates[0]) setDate(d.dates[0].date)
    })().catch(() => !cancelled && setLoadError("Couldn't reach the server."))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getAdminRecurringAllowed().then((allowed) => !cancelled && setRecurringAllowed(allowed)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    setSlots(null)
    setSlotStart("")
    setSlotsError(null)
    if (!serviceId || !date) return
    let cancelled = false
    setSlotsLoading(true)
    getAdminBookingSlots(serviceId, date)
      .then((r) => {
        if (cancelled) return
        if (r.ok) setSlots(r.slots)
        else setSlotsError(r.error)
      })
      .catch(() => !cancelled && setSlotsError("Couldn't reach the server."))
      .finally(() => !cancelled && setSlotsLoading(false))
    return () => {
      cancelled = true
    }
  }, [serviceId, date])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (submittingRef.current || !serviceId || !date || !slotStart) return
    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      const repeating = recurringAllowed && repeatEvery !== "none"
      const result = await createAdminBooking({
        serviceId,
        dateISO: date,
        slotStart,
        phone,
        name,
        ...(repeating ? { repeat: { everyDays: repeatEvery === "7" ? (7 as const) : (14 as const), count: repeatCount } } : {}),
      })
      if (result.ok) onCreated({
          bookingReference: result.bookingReference,
          ticketLabel: result.ticketLabel,
          startTime: result.startTime,
          dateISO: date,
          created: result.created,
          skipped: result.skipped,
        })
      else setError(result.error)
    } catch {
      setError("Something went wrong reaching the server. Please try again.")
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-md bg-accent/10 px-3 py-2 text-accent">
          {loadError}
        </p>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={BTN}>
            Close
          </button>
        </div>
      </div>
    )
  }

  if (services === null) return <p className="text-ink-muted">Loading…</p>

  if (services.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-ink-muted">There are no active services to book yet.</p>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={BTN}>
            Close
          </button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-ink-muted">
        Service
        <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={FIELD} required>
          <option value="">Choose a service…</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.durationMinutes} min
            </option>
          ))}
        </select>
      </label>

      <label className="block text-ink-muted">
        Day
        <select value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} required>
          {dates.map((d) => (
            <option key={d.date} value={d.date}>
              {d.label} ({d.date})
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend className="text-ink-muted">Time</legend>
        <div className="mt-1" aria-live="polite">
          {!serviceId ? (
            <p className="text-ink-muted">Choose a service to see free times.</p>
          ) : slotsLoading ? (
            <p className="text-ink-muted">Checking availability…</p>
          ) : slotsError ? (
            <p role="alert" className="text-accent">
              {slotsError}
            </p>
          ) : slots && slots.length === 0 ? (
            <p className="text-ink-muted">No free times that day (closed, fully booked, or outside your booking rules).</p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {slots?.map((s) => (
                <button
                  key={s.start}
                  type="button"
                  onClick={() => setSlotStart(s.start)}
                  aria-pressed={slotStart === s.start}
                  className={`rounded-md border px-2 py-1.5 text-sm tabular-nums ${
                    slotStart === s.start
                      ? "border-ink bg-primary text-on-primary"
                      : "border-line-strong bg-card text-ink hover:bg-tint"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </fieldset>

      <label className="block text-ink-muted">
        Customer phone
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="off"
          placeholder="082 123 4567"
          className={FIELD}
          required
        />
      </label>

      <label className="block text-ink-muted">
        Customer name (optional)
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={FIELD} />
      </label>

      {recurringAllowed && (
        <fieldset className="rounded-md border border-line px-3 py-2">
          <legend className="px-1 text-ink-muted">Repeat</legend>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block text-ink-muted">
              How often
              <select value={repeatEvery} onChange={(e) => setRepeatEvery(e.target.value as "none" | "7" | "14")} className={FIELD}>
                <option value="none">Does not repeat</option>
                <option value="7">Every week</option>
                <option value="14">Every 2 weeks</option>
              </select>
            </label>
            {repeatEvery !== "none" && (
              <label className="block text-ink-muted">
                Appointments in total (2-12)
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(Math.min(12, Math.max(2, Math.floor(Number(e.target.value)) || 2)))}
                  className={`${FIELD} w-24`}
                />
              </label>
            )}
          </div>
          {repeatEvery !== "none" && (
            <p className="mt-2 text-xs text-ink-muted">
              Same time each time. Dates that are closed or already full are skipped, and you'll see which.
            </p>
          )}
        </fieldset>
      )}

      {error && (
        <p role="alert" className="rounded-md bg-accent/10 px-3 py-2 text-accent">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} disabled={submitting} className={BTN}>
          Cancel
        </button>
        <button type="submit" disabled={submitting || !slotStart || phone.trim() === ""} className={BTN_PRIMARY}>
          {submitting ? "Booking…" : "Create appointment"}
        </button>
      </div>
    </form>
  )
}
