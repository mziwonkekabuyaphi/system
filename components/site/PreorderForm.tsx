// components/site/PreorderForm.tsx
"use client"

import { useEffect, useState } from "react"

import type { HourRow } from "@/lib/site/open-now"
import { scheduleSlots, type Slot } from "@/lib/site/schedule-slots"
import { waLink } from "@/lib/site/types"
import type { Palette } from "./shared-sections"

/**
 * "Order for later today": pick pick-up or delivery and one of the times still open today, then send it on WhatsApp. The times are
 * worked out with the same rules the ordering assistant applies to a scheduled order (today only, every 30 minutes, the shop's
 * minimum notice, today's opening hours: lib/site/schedule-slots.ts, checked against the assistant's own validator), in the
 * shop's time zone, and refreshed every minute. Nothing is booked from this page: the order is made and confirmed in the chat.
 */
export function PreorderForm({ rows, timeZone, leadMinutes, methods, waNumber, shopName, p, accent, on, dark, submitLabel }: {
  rows: HourRow[]
  timeZone: string
  leadMinutes: number
  methods: ("collection" | "delivery")[]
  waNumber: string
  shopName: string
  p: Palette
  accent: string
  on: string
  dark: boolean
  submitLabel: string
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [pick, setPick] = useState("")
  const [method, setMethod] = useState<"collection" | "delivery">(methods[0] ?? "collection")
  const [name, setName] = useState("")

  useEffect(() => {
    const tick = () => setSlots(scheduleSlots({ rows, timeZone, now: new Date(), leadMinutes, count: 12 }))
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [rows, timeZone, leadMinutes])

  const chosen = slots?.find((s) => String(s.minutes) === pick) ?? null
  const message = [
    `Hi ${shopName}, I'd like to order for ${method === "delivery" ? "delivery" : "collection"} at ${chosen?.label ?? ""} today.`,
    name.trim() && `Name: ${name.trim()}`,
  ].filter(Boolean).join("\n")
  const href = chosen ? waLink(waNumber, message) : null

  const field = "w-full rounded-xl border px-3.5 py-3 text-base outline-none"
  const style = { background: p.soft, borderColor: p.line, color: p.ink, colorScheme: dark ? "dark" : "light" } as const
  const label = "mb-1 block text-sm font-semibold"

  if (slots !== null && slots.length === 0) {
    return (
      <p className="rounded-2xl border p-5 text-[16px]" style={{ background: p.card, borderColor: p.line, color: p.muted }}>
        There are no more times to choose for later today. You can still order on WhatsApp whenever we’re open.
      </p>
    )
  }

  return (
    <div className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 sm:p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
      {methods.length > 1 && (
        <label className="block">
          <span className={label}>How would you like it?</span>
          <select className={field} style={style} value={method} onChange={(e) => setMethod(e.target.value === "delivery" ? "delivery" : "collection")}>
            {methods.includes("collection") && <option value="collection">Collection</option>}
            {methods.includes("delivery") && <option value="delivery">Delivery</option>}
          </select>
        </label>
      )}
      <label className="block">
        <span className={label}>What time today?</span>
        <select className={field} style={style} value={pick} onChange={(e) => setPick(e.target.value)} disabled={slots === null}>
          <option value="">{slots === null ? "Checking today’s times…" : "Choose a time"}</option>
          {(slots ?? []).map((s) => <option key={s.minutes} value={s.minutes}>{s.label}</option>)}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>Your name (optional)</span>
        <input className={field} style={style} value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="sm:col-span-2">
        {href ? (
          <a href={href} className="block rounded-xl py-3.5 text-center text-base font-extrabold" style={{ background: accent, color: on }}>{submitLabel}</a>
        ) : (
          <button type="button" disabled className="block w-full rounded-xl py-3.5 text-center text-base font-extrabold opacity-50" style={{ background: accent, color: on }}>Choose a time to continue</button>
        )}
        <p className="mt-2 text-xs" style={{ color: p.muted }}>This opens WhatsApp with your time filled in. We confirm your order there, nothing is ordered until you do.</p>
      </div>
    </div>
  )
}
