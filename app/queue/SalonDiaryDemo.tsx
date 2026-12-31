"use client"

// app/queue/SalonDiaryDemo.tsx
//
// An animated copy of the real Appointments screen (app/admin/booking/TodayBookings.tsx) for an example
// spa and salon. Names and times are made up. If the real screen changes, change this too.

import { useEffect, useRef, useState } from "react"
import s from "./salonDiary.module.css"

type Status = "Confirmed" | "Needs approval" | "Completed" | "Cancelled"
type Row = { time: string; mins: number; service: string; who: string; ref: string; status: Status }

const ROWS: Row[] = [
  { time: "09:00", mins: 60, service: "Swedish massage", who: "Naledi P. · Thandi", ref: "B0041 · Ref M4T8QA", status: "Confirmed" },
  { time: "10:00", mins: 45, service: "Gel manicure", who: "Zinhle D. · Ayesha", ref: "B0042 · Ref H7K2RN", status: "Confirmed" },
  { time: "11:30", mins: 60, service: "Deep cleanse facial", who: "Megan V. · Lerato", ref: "B0043 · Ref P9C3XD", status: "Confirmed" },
]
const NEW: Row = { time: "14:00", mins: 45, service: "Wash & blow-dry", who: "Ayanda T. · Ayesha", ref: "B0044 · Ref W2F6LM", status: "Needs approval" }

// Each step: the rows on screen, the notice the dashboard shows, and the button being pressed.
const STEPS: { rows: Row[]; notice?: string; press?: string }[] = [
  { rows: ROWS },
  { rows: [...ROWS, NEW] },
  { rows: [...ROWS, NEW], press: "3-Approve" },
  { rows: [...ROWS, { ...NEW, status: "Confirmed" }], notice: "Booking approved. The customer has been told." },
  { rows: [...ROWS, { ...NEW, status: "Confirmed" }], press: "0-Complete" },
  { rows: [{ ...ROWS[0], status: "Completed" }, ...ROWS.slice(1), { ...NEW, status: "Confirmed" }], notice: "Appointment marked as completed." },
]

const NAV = [["Control Centre", "Appointments", "Live Queue", "Monitor", "Inbox"], ["Analytics", "Analytics"], ["System", "Workforce", "Billing & Plans", "Settings"]]

export function SalonDiaryDemo() {
  const [step, setStep] = useState(0)
  const [run, setRun] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Reduced motion: show the finished day and stay still.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setStep(STEPS.length - 1); return }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { threshold: 0.25 })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!run) return
    const t = setTimeout(() => setStep((n) => (n + 1) % STEPS.length), 2200)
    return () => clearTimeout(t)
  }, [run, step])

  const { rows, notice, press } = STEPS[step]
  const count = (st: Status) => rows.filter((r) => r.status === st).length
  const cards = [["Today", rows.length - count("Cancelled"), "Not cancelled"], ["Upcoming", count("Confirmed"), "Confirmed, next 14 days"], ["Completed", count("Completed"), "This day"], ["Cancelled", count("Cancelled"), "This day"]]

  return (
    <div ref={ref} className={s.window} role="img" aria-label="Animated example of the Appointments screen for a spa and salon">
      <div className={s.side} aria-hidden="true">
        <div className={s.brand}><i>S</i>Serenity Spa &amp; Salon</div>
        {NAV.map(([group, ...items]) => (
          <div key={group}>
            <small>{group}</small>
            {items.map((n) => <span key={n} data-on={n === "Appointments"}>{n}</span>)}
          </div>
        ))}
      </div>

      <div className={s.main} aria-hidden="true">
        <div className={s.page}><small>Control Centre</small><b>Appointments</b></div>
        <div className={s.head}>
          <span>Scheduled visits for your shop. Customers book through WhatsApp or the kiosk; you can also book for them, and complete or cancel appointments here.</span>
          <div className={s.buttons}><em>Booking rules</em><em>Staff day view</em><em>Scan ticket</em><em className={s.primary}>New appointment</em></div>
        </div>
        <div className={s.notice} data-show={!!notice}>{notice}</div>
        {count("Needs approval") > 0 && <div className={s.pending}>1 booking is waiting for your approval. <u>Show them</u></div>}
        <div className={s.cards}>
          {cards.map(([label, value, hint]) => <div key={label}><small>{label}</small><b>{value}</b><span>{hint}</span></div>)}
        </div>
        <div className={s.bar}><em>←</em><em>Today</em><em>→</em><em className={s.primary}>Day</em><em>Week</em><span>Today · Saturday</span></div>
        <div className={s.bar}><em className={s.search}>Search name, phone, ticket or reference</em><em>All services ▾</em><em>All staff ▾</em><em>All statuses ▾</em></div>
        <ul className={s.list}>
          {rows.map((r, i) => (
            <li key={r.ref}>
              <div className={s.time}>{r.time}<small>{r.mins} min</small></div>
              <div className={s.what}>{r.service}<small>{r.who}</small><small>{r.ref}</small></div>
              <span className={s.badge} data-status={r.status}>{r.status}</span>
              <div className={s.actions}>
                {r.status === "Needs approval" && <><em className={s.primary} data-press={press === `${i}-Approve`}>Approve</em><u>Decline</u></>}
                {r.status === "Confirmed" && <><em data-press={press === `${i}-Complete`}>Complete</em><u>Cancel</u></>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
