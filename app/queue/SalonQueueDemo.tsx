"use client"

// app/queue/SalonQueueDemo.tsx
//
// An animated copy of the real Live Queue screen (app/admin/queue/QueueManager.tsx) for an example
// spa and salon, or for the shop passed in (industry pages). Names and times are made up. If the real screen changes, change this too.

import { useEffect, useRef, useState } from "react"
import s from "./salonDiary.module.css"
import { SalonSidebar, type DemoShop } from "./SalonSidebar"

type Person = { ticket: string; name: string; service: string; phone: string; source: "Walk-in" | "Appointment"; joined: string }
const P: Person[] = [
  { ticket: "A012", name: "Naledi P.", service: "Swedish massage", phone: "082 *** 4410", source: "Appointment", joined: "09:41" },
  { ticket: "A013", name: "Zinhle D.", service: "Gel manicure", phone: "073 *** 1182", source: "Walk-in", joined: "09:48" },
  { ticket: "A014", name: "Megan V.", service: "Wash & blow-dry", phone: "084 *** 9027", source: "Walk-in", joined: "09:55" },
  { ticket: "A015", name: "Ayanda T.", service: "Pedicure", phone: "061 *** 3356", source: "Appointment", joined: "10:02" },
  { ticket: "A016", name: "Lindiwe M.", service: "Brow wax", phone: "079 *** 7765", source: "Walk-in", joined: "10:09" },
]

type Step = { serving: number[]; waiting: number[]; done: number; press?: string; notice?: string }
const STEPS: Step[] = [
  { serving: [0], waiting: [1, 2, 3], done: 7 },
  { serving: [0], waiting: [1, 2, 3, 4], done: 7 },
  { serving: [0], waiting: [1, 2, 3, 4], done: 7, press: "next" },
  { serving: [0, 1], waiting: [2, 3, 4], done: 7, notice: "Called A013 · Zinhle D." },
  { serving: [0, 1], waiting: [2, 3, 4], done: 7, press: "done-0" },
  { serving: [1], waiting: [2, 3, 4], done: 8, notice: "A012 · Naledi P. marked as done." },
]

export function SalonQueueDemo({ shop, compact }: { shop?: DemoShop; compact?: boolean }) {
  // Another shop keeps the same people and tickets, with its own services.
  const people = shop ? P.map((p, i) => ({ ...p, service: shop.services[i % shop.services.length] })) : P
  const [step, setStep] = useState(0)
  const [run, setRun] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Reduced motion: stay on one still picture of the queue.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { threshold: 0.25 })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!run) return
    const t = setTimeout(() => setStep((n) => (n + 1) % STEPS.length), 2200)
    return () => clearTimeout(t)
  }, [run, step])

  const { serving, waiting, done, press, notice } = STEPS[step]

  return (
    <div ref={ref} className={compact ? `${s.window} ${s.compact}` : s.window} role="img" aria-label={`Animated example of the Live Queue screen for ${shop?.name ?? "a spa and salon"}`}>
      <SalonSidebar active="Live Queue" shop={shop} />
      <div className={s.main} aria-hidden="true">
        <div className={s.page}><small>Control Centre</small><b>Live Queue</b></div>
        <div className={s.head}>
          <span>Walk-ins and appointments waiting to be served, in the order your queue mode sets.</span>
          <div className={s.buttons}><em>Refresh</em><em>Add walk-in</em><em>Queue rules</em><em className={s.primary} data-press={press === "next"}>Call next</em></div>
        </div>
        <div className={s.notice} data-show={!!notice}>{notice}</div>
        <div className={s.cards} style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
          {[["Waiting", waiting.length], ["Being served", serving.length], ["Done today", done]].map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}
        </div>
        <div className={s.title}>Now serving</div>
        <div className={s.queue}>
          {serving.map((i) => (
            <div key={people[i].ticket} className={s.serving}>
              <span className={s.badge}>{people[i].source}</span>
              <strong>{people[i].ticket}</strong>
              <br />{people[i].name}
              <small>{people[i].service}</small>
              <div><em className={s.primary} data-press={press === `done-${i}`}>Done</em><u>Remove</u></div>
            </div>
          ))}
        </div>
        <div className={s.bar}><em className={s.search}>Search ticket, name or phone</em><em>All services ▾</em><em>Walk-ins &amp; appointments ▾</em></div>
        <div className={s.title}>Waiting {waiting.length}</div>
        <ul className={s.list}>
          {waiting.map((i, pos) => (
            <li key={people[i].ticket}>
              <span className={s.ticket}>{people[i].ticket}</span>
              <div className={s.what}>
                {people[i].name} {pos === 0 && <span className={s.badge}>Next</span>}
                <small>{people[i].service} · {people[i].phone}</small>
                <small>#{pos + 1} in line · joined {people[i].joined} · est. ~{(pos + 1) * 12} min</small>
              </div>
              <span className={s.badge}>{people[i].source}</span>
              <div className={s.actions}><em>Call</em><u>Remove</u></div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
