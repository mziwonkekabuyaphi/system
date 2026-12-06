// components/site/Countdown.tsx
"use client"

import { useEffect, useState } from "react"

import { countdownParts } from "@/lib/site/countdown"
import type { Palette } from "./shared-sections"

/**
 * The "next up" card with a live timer. The page is cached for a few minutes, so the server only draws the card without a timer
 * (nothing that depends on the clock, so there is no mismatch when the browser takes over); once loaded, the browser ticks the
 * numbers every second, switches to "Happening now" while the event is on, and removes the whole card once it is over.
 * The ticking digits are hidden from screen readers (they would chatter); the start time is read out once instead.
 */
export function Countdown({ name, whenText, where, startMs, endMs, p, accent, accentInk }: {
  name: string
  /** "Friday, 8 January at 20:00", formatted on the server in the shop's time zone. */
  whenText: string
  where: string | null
  startMs: number
  endMs: number | null
  p: Palette
  accent: string
  accentInk: string
}) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const parts = now === null ? null : countdownParts(now, startMs, endMs)
  if (parts?.state === "over") return null

  const unit = (n: number, label: string) => (
    <div className="min-w-[64px] rounded-xl px-3 py-2 text-center" style={{ background: p.soft }}>
      <span className="block text-3xl font-extrabold leading-none tabular-nums">{String(n).padStart(2, "0")}</span>
      <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: p.muted }}>{label}</span>
    </div>
  )

  return (
    <section className="mt-10" aria-label="Next event">
      <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        <div className="min-w-[220px] flex-1">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>{parts?.state === "now" ? "Happening now" : "Next up"}</p>
          <p className="text-2xl font-bold tracking-tight">{name}</p>
          <p className="mt-1 text-sm" style={{ color: p.muted }}>
            {whenText}
            {where ? ` · ${where}` : ""}
          </p>
        </div>
        {parts?.state === "before" && (
          <div className="flex gap-2" aria-hidden>
            {unit(parts.days, "days")}
            {unit(parts.hours, "hrs")}
            {unit(parts.minutes, "min")}
            {unit(parts.seconds, "sec")}
          </div>
        )}
        {parts?.state === "now" && <span className="rounded-full px-4 py-2 text-sm font-bold" style={{ background: accent, color: accentInk }}>On right now</span>}
      </div>
    </section>
  )
}
