"use client"

import { useState } from "react"
import type { BookingSlot } from "@/lib/services/booking"
import { book, loadSlots } from "./actions"

const FIELD = { width: "100%", minHeight: 46, padding: "0 12px", border: "1px solid #94a3b8", borderRadius: 10, font: "inherit", background: "#fff", color: "#0f172a" }

export function EmbedBooking({ slug, services, dates, askEmail }: { slug: string; services: { id: string; name: string }[]; dates: { date: string; label: string }[]; askEmail: boolean }) {
  const [form, setForm] = useState({ serviceId: "", date: "", start: "", name: "", phone: "", email: "", website: "" })
  const [slots, setSlots] = useState<BookingSlot[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState<{ reference: string; pending: boolean; time: string } | null>(null)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  async function pick(serviceId: string, date: string) {
    set({ serviceId, date, start: "" })
    setSlots(null)
    if (!date || (services.length && !serviceId)) return
    setSlots(await loadSlots(slug, serviceId, date))
  }

  if (done)
    return (
      <div role="status">
        <h2>{done.pending ? "Request sent" : "You’re booked"}</h2>
        <p>{done.pending ? "The shop still has to approve it." : `See you at ${done.time}.`}</p>
        <p>Keep your reference: <b>{done.reference}</b></p>
      </div>
    )

  return (
    <form
      style={{ display: "grid", gap: 12 }}
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError("")
        const res = await book(slug, form).catch(() => ({ ok: false as const, error: "No connection. Try again." }))
        setBusy(false)
        if (res.ok) setDone(res)
        else setError(res.error)
      }}
    >
      {services.length > 0 && (
        <select required aria-label="Service" style={FIELD} value={form.serviceId} onChange={(e) => void pick(e.target.value, form.date)}>
          <option value="">Choose a service</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      <select required aria-label="Day" style={FIELD} value={form.date} onChange={(e) => void pick(form.serviceId, e.target.value)}>
        <option value="">Choose a day</option>
        {dates.map((d) => <option key={d.date} value={d.date}>{d.label}</option>)}
      </select>
      <select required aria-label="Time" style={FIELD} value={form.start} disabled={!slots?.length} onChange={(e) => set({ start: e.target.value })}>
        <option value="">{slots && !slots.length ? "No times left that day" : "Choose a time"}</option>
        {slots?.map((s) => <option key={s.start} value={s.start}>{s.label}</option>)}
      </select>
      <input required aria-label="Your name" placeholder="Your name" autoComplete="name" style={FIELD} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <input required type="tel" aria-label="Cellphone number" placeholder="Cellphone number" autoComplete="tel" style={FIELD} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
      {askEmail && (
        <input type="email" aria-label="Email address (optional)" placeholder="Email for booking updates (optional)" autoComplete="email" maxLength={254} style={FIELD} value={form.email} onChange={(e) => set({ email: e.target.value })} />
      )}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999 }} value={form.website} onChange={(e) => set({ website: e.target.value })} />
      {error && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
      <button type="submit" disabled={busy} style={{ ...FIELD, background: "var(--accent)", color: "var(--accent-on)", border: 0, fontWeight: 700 }}>
        {busy ? "Booking…" : "Book"}
      </button>
    </form>
  )
}
