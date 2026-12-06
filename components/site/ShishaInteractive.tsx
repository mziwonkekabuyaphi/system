// components/site/ShishaInteractive.tsx
"use client"

// The interactive parts of the Shisha Lounge page. The rest of the page is a server component; only these
// three need the browser:
//   FlavourMenu  - search + mood filters, and "tap flavours to build your hookah, send it on WhatsApp"
//   HappyHour    - the schedule, plus a live "On now / starts at" badge worked out in the SHOP's time zone
//   ReserveForm  - a small form that turns into a pre-filled WhatsApp message (no backend, nothing stored)
// WhatsApp buttons are plain https://wa.me links so the site's WhatsApp-tap counter sees them.

import { useEffect, useMemo, useState } from "react"

import type { SiteHappyHour } from "@/lib/site/types"
import { MOODS, moodsFor } from "@/lib/site/flavours"
import { localClock } from "@/lib/site/open-now"
import type { Palette } from "./shared-sections"
import { WHATSAPP_GREEN, WHATSAPP_INK } from "./parts"

const MAX_PICKS = 4
const waHref = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message.slice(0, 700))}`
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

export interface MenuItem { id: string; name: string; priceText: string; /** Switched to "unavailable" by the shop: shown with a tag, can't be picked. */ soldOut?: boolean }

export function FlavourMenu({ items, p, accent, on, waNumber, shopName, filter, builder, sendLabel }: {
  items: MenuItem[]
  p: Palette
  accent: string
  on: string
  waNumber: string
  shopName: string
  filter: boolean
  builder: boolean
  /** Wording of the send button (owner can change it in Button wording). */
  sendLabel: string
}) {
  const [q, setQ] = useState("")
  const [mood, setMood] = useState("all")
  const [picked, setPicked] = useState<string[]>([])

  const tagged = useMemo(() => items.map((i) => ({ ...i, moods: moodsFor(i.name) })), [items])
  const moodsShown = MOODS.filter((m) => tagged.some((i) => i.moods.includes(m.id)))
  const shown = tagged.filter((i) => (mood === "all" || i.moods.includes(mood)) && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase())))
  const canBuild = builder && Boolean(waNumber)

  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_PICKS ? cur : [...cur, id]))
  const names = picked.map((id) => items.find((i) => i.id === id)?.name).filter((n): n is string => Boolean(n))
  const message = `Hi ${shopName}, I'd like a shisha with: ${names.join(" + ")}.`

  const chip = (active: boolean) => ({
    background: active ? accent : p.card,
    color: active ? on : p.ink,
    borderColor: active ? accent : p.line,
  })

  return (
    <div>
      {filter && (
        <div className="mb-4 space-y-3">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search flavours…"
            aria-label="Search flavours"
            className="w-full rounded-xl border px-4 py-3 text-base outline-none"
            style={{ background: p.card, borderColor: p.line, color: p.ink }}
          />
          {moodsShown.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by mood">
              {[{ id: "all", label: "All" }, ...moodsShown].map((m) => (
                <button key={m.id} type="button" aria-pressed={mood === m.id} onClick={() => setMood(m.id)} className="rounded-full border px-4 py-1.5 text-sm font-semibold" style={chip(mood === m.id)}>
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {canBuild && <p className="mb-3 text-sm" style={{ color: p.muted }}>Tap up to {MAX_PICKS} flavours to build your hookah, then send it on WhatsApp.</p>}

      <ul className="overflow-hidden rounded-2xl border" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        {shown.map((m) => {
          const isOn = picked.includes(m.id)
          const row = (
            <>
              <span className="flex items-center gap-3">
                {canBuild && !m.soldOut && (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs font-extrabold" style={{ borderColor: isOn ? accent : p.line, background: isOn ? accent : "transparent", color: on }} aria-hidden>
                    {isOn ? "✓" : ""}
                  </span>
                )}
                {m.name}
                {m.soldOut && <span className="rounded-full border px-2 py-0.5 text-xs font-bold uppercase tracking-wider" style={{ borderColor: p.line, color: p.muted }}>Sold out</span>}
              </span>
              <b className="shrink-0" style={{ color: m.soldOut ? p.muted : accent }}>{m.priceText}</b>
            </>
          )
          return (
            <li key={m.id} className="border-t first:border-0" style={{ borderColor: p.soft }}>
              {m.soldOut ? (
                <div className="flex w-full items-baseline justify-between gap-4 px-5 py-4 text-base opacity-60" aria-label={`${m.name}, sold out`}>{row}</div>
              ) : canBuild ? (
                <button type="button" aria-pressed={isOn} onClick={() => toggle(m.id)} className="flex w-full items-baseline justify-between gap-4 px-5 py-4 text-left text-base">
                  {row}
                </button>
              ) : (
                <div className="flex items-baseline justify-between gap-4 px-5 py-4 text-base">{row}</div>
              )}
            </li>
          )
        })}
        {shown.length === 0 && <li className="px-5 py-6 text-center text-sm" style={{ color: p.muted }}>No flavours match. Try another word or pick “All”.</li>}
      </ul>

      {canBuild && picked.length > 0 && (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl sm:bottom-5" style={{ background: p.band, borderColor: p.line, color: p.onBand }} role="region" aria-label="Your hookah">
          <p className="text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: accent }}>Your hookah · {picked.length} of {MAX_PICKS}</p>
          <p className="mt-1 text-[15px] font-semibold">{names.join(" + ")}</p>
          <div className="mt-3 flex gap-2">
            <a href={waHref(waNumber, message)} className="flex-1 rounded-xl py-3 text-center text-[15px] font-extrabold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
              {sendLabel}
            </a>
            <button type="button" onClick={() => setPicked([])} className="rounded-xl border px-4 py-3 text-sm font-semibold" style={{ borderColor: p.line }}>
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** "Mon – Thu", "Fri, Sun": consecutive days are joined, week starting Monday. */
export function dayRanges(days: number[]): string {
  const set = new Set(days)
  const out: string[] = []
  let i = 0
  while (i < WEEK_ORDER.length) {
    if (!set.has(WEEK_ORDER[i])) { i++; continue }
    let j = i
    while (j + 1 < WEEK_ORDER.length && set.has(WEEK_ORDER[j + 1])) j++
    out.push(j - i >= 2 ? `${DAY_SHORT[WEEK_ORDER[i]]} – ${DAY_SHORT[WEEK_ORDER[j]]}` : WEEK_ORDER.slice(i, j + 1).map((d) => DAY_SHORT[d]).join(", "))
    i = j + 1
  }
  return out.join(", ")
}

type HappyState = { kind: "on"; until: string } | { kind: "soon"; label: string } | null

function happyState(hh: SiteHappyHour, timezone: string, now = new Date()): HappyState {
  if (hh.days.length === 0) return null
  const { weekday, minutes } = localClock(now, timezone)
  const start = mins(hh.start)
  const end = mins(hh.end)
  const overnight = end <= start
  const today = hh.days.includes(weekday)
  const yesterday = hh.days.includes((weekday + 6) % 7)
  const isOn = overnight ? (today && minutes >= start) || (yesterday && minutes < end) : today && minutes >= start && minutes < end
  if (isOn) return { kind: "on", until: hh.end }
  for (let add = 0; add < 8; add++) {
    const d = (weekday + add) % 7
    if (!hh.days.includes(d)) continue
    if (add === 0 && minutes >= start) continue
    return { kind: "soon", label: `${add === 0 ? "today" : add === 1 ? "tomorrow" : DAY_SHORT[d]} at ${hh.start}` }
  }
  return null
}

export function HappyHour({ hh, timezone, p, accent, on, display }: { hh: SiteHappyHour; timezone: string; p: Palette; accent: string; on: string; display: string }) {
  const [state, setState] = useState<HappyState>(null)
  useEffect(() => {
    const tick = () => setState(happyState(hh, timezone))
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [hh, timezone])

  return (
    <section className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border p-5 sm:p-6" style={{ background: p.card, borderColor: accent, boxShadow: p.shadow }} aria-labelledby="hh-h">
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>Happy hour</p>
        <h2 id="hh-h" className={`${display} text-2xl font-semibold`}>{hh.text}</h2>
        <p className="mt-1 text-[15px]" style={{ color: p.muted }}>{dayRanges(hh.days)} · {hh.start} – {hh.end}</p>
      </div>
      {state && (
        <span className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold" style={state.kind === "on" ? { background: accent, color: on } : { background: p.soft, color: p.ink }} aria-live="polite">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: state.kind === "on" ? on : accent }} aria-hidden />
          {state.kind === "on" ? `On now · until ${state.until}` : `Next ${state.label}`}
        </span>
      )}
    </section>
  )
}

export function ReserveForm({ waNumber, shopName, areas, p, accent, on, dark, submitLabel }: { submitLabel: string; waNumber: string; shopName: string; areas: string[]; p: Palette; accent: string; on: string; dark: boolean }) {
  const [name, setName] = useState("")
  const [guests, setGuests] = useState("2")
  const [date, setDate] = useState("")
  const [time, setTime] = useState("20:00")
  const [area, setArea] = useState("")
  const [note, setNote] = useState("")
  const [minDate, setMinDate] = useState<string | undefined>(undefined)
  useEffect(() => setMinDate(new Date().toLocaleDateString("en-CA")), [])

  const when = date ? `${new Date(`${date}T12:00:00`).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })} at ${time}` : `at ${time}`
  const message = [
    `Hi ${shopName}, I'd like to reserve a table.`,
    `Name: ${name.trim()}`,
    `Guests: ${guests}`,
    `When: ${when}`,
    area && `Area: ${area}`,
    note.trim() && `Note: ${note.trim()}`,
  ].filter(Boolean).join("\n")

  const field = "w-full rounded-xl border px-3.5 py-3 text-base outline-none"
  const style = { background: p.soft, borderColor: p.line, color: p.ink, colorScheme: dark ? "dark" : "light" } as const
  const label = "mb-1 block text-sm font-semibold"

  return (
    <form className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 sm:p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }} onSubmit={(e) => e.preventDefault()}>
      <label className="block"><span className={label}>Your name</span><input className={field} style={style} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
      <label className="block"><span className={label}>Guests</span>
        <select className={field} style={style} value={guests} onChange={(e) => setGuests(e.target.value)}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          <option value="13+">13 or more</option>
        </select>
      </label>
      <label className="block"><span className={label}>Date</span><input type="date" className={field} style={style} value={date} min={minDate} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="block"><span className={label}>Time</span><input type="time" className={field} style={style} value={time} onChange={(e) => setTime(e.target.value)} /></label>
      {areas.length > 0 && (
        <label className="block sm:col-span-2"><span className={label}>Where would you like to sit?</span>
          <select className={field} style={style} value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">No preference</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      )}
      <label className="block sm:col-span-2"><span className={label}>Anything we should know? (optional)</span><input className={field} style={style} value={note} maxLength={120} placeholder="Birthday, favourite flavour…" onChange={(e) => setNote(e.target.value)} /></label>
      <div className="sm:col-span-2">
        {name.trim() ? (
          <a href={waHref(waNumber, message)} className="block rounded-xl py-3.5 text-center text-base font-extrabold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
            {submitLabel}
          </a>
        ) : (
          <button type="button" disabled className="block w-full rounded-xl py-3.5 text-center text-base font-extrabold opacity-50" style={{ background: accent, color: on }}>
            Add your name to continue
          </button>
        )}
        <p className="mt-2 text-xs" style={{ color: p.muted }}>This opens WhatsApp with your details filled in. {shopName} confirms your table there.</p>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Birthday / group enquiry. Same idea as ReserveForm: a small form that turns into a pre-filled WhatsApp message (no backend,
// nothing stored); the shop confirms the booking on WhatsApp. The occasions are a fixed list, so the message always reads cleanly.
// ---------------------------------------------------------------------------------------------------------------------
export const GROUP_OCCASIONS = [
  { id: "birthday", label: "Birthday", phrase: "a birthday" },
  { id: "friends", label: "Group of friends", phrase: "a group of friends" },
  { id: "work", label: "Work function", phrase: "a work function" },
  { id: "party", label: "Bachelor / bachelorette party", phrase: "a bachelor / bachelorette party" },
  { id: "other", label: "Other celebration", phrase: "a celebration" },
] as const

export function GroupBookingForm({ waNumber, shopName, areas, minGuests, p, accent, on, dark, submitLabel }: { submitLabel: string; waNumber: string; shopName: string; areas: string[]; minGuests: number; p: Palette; accent: string; on: string; dark: boolean }) {
  const [name, setName] = useState("")
  const [occasion, setOccasion] = useState<(typeof GROUP_OCCASIONS)[number]["id"]>("birthday")
  const [guests, setGuests] = useState(String(minGuests))
  const [date, setDate] = useState("")
  const [time, setTime] = useState("20:00")
  const [area, setArea] = useState("")
  const [note, setNote] = useState("")
  const [minDate, setMinDate] = useState<string | undefined>(undefined)
  useEffect(() => setMinDate(new Date().toLocaleDateString("en-CA")), [])

  const phrase = GROUP_OCCASIONS.find((o) => o.id === occasion)?.phrase ?? "a celebration"
  const when = date ? `${new Date(`${date}T12:00:00`).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })} at ${time}` : `at ${time}`
  const message = [
    `Hi ${shopName}, I'd like to book for ${phrase}.`,
    `Name: ${name.trim()}`,
    `Guests: ${guests}`,
    `When: ${when}`,
    area && `Area: ${area}`,
    note.trim() && `Note: ${note.trim()}`,
  ].filter(Boolean).join("\n")

  const field = "w-full rounded-xl border px-3.5 py-3 text-base outline-none"
  const style = { background: p.soft, borderColor: p.line, color: p.ink, colorScheme: dark ? "dark" : "light" } as const
  const label = "mb-1 block text-sm font-semibold"
  const sizes = Array.from({ length: 41 - minGuests }, (_, i) => minGuests + i)

  return (
    <form className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 sm:p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }} onSubmit={(e) => e.preventDefault()}>
      <label className="block"><span className={label}>Your name</span><input className={field} style={style} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
      <label className="block"><span className={label}>What are you celebrating?</span>
        <select className={field} style={style} value={occasion} onChange={(e) => setOccasion(e.target.value as typeof occasion)}>
          {GROUP_OCCASIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <label className="block"><span className={label}>How many of you?</span>
        <select className={field} style={style} value={guests} onChange={(e) => setGuests(e.target.value)}>
          {sizes.map((n) => <option key={n} value={n}>{n}</option>)}
          <option value="40+">More than 40</option>
        </select>
      </label>
      <label className="block"><span className={label}>Date</span><input type="date" className={field} style={style} value={date} min={minDate} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="block"><span className={label}>Time</span><input type="time" className={field} style={style} value={time} onChange={(e) => setTime(e.target.value)} /></label>
      {areas.length > 0 && (
        <label className="block"><span className={label}>Where would you like to sit?</span>
          <select className={field} style={style} value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">No preference</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      )}
      <label className="block sm:col-span-2"><span className={label}>Anything we should know? (optional)</span><input className={field} style={style} value={note} maxLength={160} placeholder="Cake, decorations, favourite flavours…" onChange={(e) => setNote(e.target.value)} /></label>
      <div className="sm:col-span-2">
        {name.trim() ? (
          <a href={waHref(waNumber, message)} className="block rounded-xl py-3.5 text-center text-base font-extrabold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
            {submitLabel}
          </a>
        ) : (
          <button type="button" disabled className="block w-full rounded-xl py-3.5 text-center text-base font-extrabold opacity-50" style={{ background: accent, color: on }}>
            Add your name to continue
          </button>
        )}
        <p className="mt-2 text-xs" style={{ color: p.muted }}>This opens WhatsApp with your details filled in. {shopName} confirms your booking there, nothing is booked until they reply.</p>
      </div>
    </form>
  )
}
