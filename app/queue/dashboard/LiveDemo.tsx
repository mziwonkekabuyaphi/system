"use client"

// Everything here lives in the visitor's browser. No server actions, database, messages or payments.

import { useState } from "react"
import { splitPayment } from "../../admin/pos/split"
import { initialQueue } from "../DashboardDemo"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"

type Method = "cash" | "card" | "eft"
type Booking = { id: number; time: string; name: string; service: string; status: "pending" | "booked" | "done" }

const PRICES: Record<string, number> = { Haircut: 120, "Beard trim": 70, "Haircut + beard": 180, Braids: 350, "Kids cut": 90, "Gel set": 220, "Beard oil": 120 }
const SERVICES = Object.keys(PRICES)
const rand = (n: number) => `R${n.toFixed(2)}`

function start() {
  const q = initialQueue()
  return {
    serving: q.serving as typeof q.serving | null,
    queue: q.queue,
    next: q.next,
    served: q.served,
    bookings: [
      { id: 1, time: "09:30", name: "Lerato M.", service: "Braids", status: "booked" },
      { id: 2, time: "11:00", name: "Sizwe N.", service: "Haircut", status: "pending" },
      { id: 3, time: "14:00", name: "Chloe A.", service: "Gel set", status: "booked" },
    ] as Booking[],
    cart: {} as Record<string, number>,
    takings: 0,
  }
}

const card = "rounded-2xl border border-slate-200 bg-white p-4"
const ghost = "min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40"
const solid = "min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40"
const field = "min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm"

export function LiveDemo() {
  const [s, setS] = useState(start)
  const [tab, setTab] = useState<DemoTab>("queue")
  const [name, setName] = useState("")
  const [service, setService] = useState(SERVICES[0])
  const [time, setTime] = useState("12:00")
  const [method, setMethod] = useState<Method | null>(null)
  const [cash, setCash] = useState("")
  const [message, setMessage] = useState("")

  const total = Object.entries(s.cart).reduce((sum, [n, q]) => sum + PRICES[n] * q, 0)
  const pay = splitPayment(total * 100, {
    cash: method === "cash" ? cash || String(total) : "",
    card: method === "card" ? String(total) : "",
    eft: method === "eft" ? String(total) : "",
  })

  function reset() {
    setS(start())
    setName("")
    setMethod(null)
    setCash("")
    setMessage("")
  }

  function callNext() {
    setS((v) => ({ ...v, serving: v.queue[0] ?? null, queue: v.queue.slice(1), served: v.served + (v.serving ? 1 : 0) }))
  }

  function add(e: React.FormEvent) {
    e.preventDefault()
    const who = name.trim()
    if (!who) return
    if (tab === "queue") {
      setS((v) => ({ ...v, next: v.next + 1, queue: [...v.queue, { ticket: `A${String(v.next).padStart(3, "0")}`, name: who, service, src: "Kiosk" }] }))
    } else {
      setS((v) => ({
        ...v,
        bookings: [...v.bookings, { id: Date.now(), time, name: who, service, status: "booked" as const }].sort((a, b) => a.time.localeCompare(b.time)),
      }))
    }
    setName("")
  }

  function setQty(item: string, qty: number) {
    setMessage("")
    setS((v) => {
      const cart = { ...v.cart, [item]: qty }
      if (qty < 1) delete cart[item]
      return { ...v, cart }
    })
  }

  function complete() {
    setMessage(`Sample sale saved: ${rand(total)}.${pay.change ? ` Change: ${rand(pay.change / 100)}.` : ""}`)
    setS((v) => ({ ...v, cart: {}, takings: v.takings + total }))
    setMethod(null)
    setCash("")
  }

  const addForm = (label: string) => (
    <form onSubmit={add} className={`${card} flex flex-wrap gap-2`}>
      <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" aria-label="Customer name" maxLength={40} />
      <select className={field} value={service} onChange={(e) => setService(e.target.value)} aria-label="Service">
        {SERVICES.filter((x) => x !== "Beard oil").map((x) => <option key={x}>{x}</option>)}
      </select>
      {tab === "today" && <input type="time" required className={field} value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />}
      <button className={solid} disabled={!name.trim()}>{label}</button>
    </form>
  )

  return (
    <main className="flex min-h-screen bg-slate-100 text-slate-900">
      <DemoSidebar active={tab} onSelect={(t) => { setTab(t); setName("") }} />
      <div className="mx-auto min-w-0 max-w-5xl flex-1 space-y-4 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm text-white">
          <span>You’re in the ZozoQueue live demo. Call a customer, add a booking or ring up a sale.</span>
          <a href="/queue" className="flex min-h-11 items-center rounded-xl bg-white px-4 font-semibold text-slate-900">
            Back to ZozoQueue
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-2xl font-bold">Mzido’s Barbershop</div>
            <div className="text-sm text-slate-600">Live demo with sample data. Nothing is saved or sent.</div>
          </div>
          <button type="button" className={ghost} onClick={reset}>Reset demo</button>
        </div>

        <div className="flex flex-wrap gap-2 md:hidden">
          {([["today", "Appointments"], ["queue", "Live Queue"], ["posTill", "Till"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} className={tab === id ? solid : ghost} onClick={() => { setTab(id); setName("") }}>
              {label}
            </button>
          ))}
        </div>

        {tab === "queue" && (
          <>
            <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div>
                <div className="text-sm text-slate-600">Now serving ({s.served} served today)</div>
                <div className="text-2xl font-bold">{s.serving ? `${s.serving.ticket} ${s.serving.name}` : "Chair is free"}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" className={ghost} disabled={!s.serving} onClick={() => setS((v) => ({ ...v, serving: null, served: v.served + 1 }))}>Mark done</button>
                <button type="button" className={solid} disabled={!s.queue.length} onClick={callNext}>Call next</button>
              </div>
            </div>
            {addForm("Add walk-in")}
            <ul className={`${card} divide-y divide-slate-100`}>
              {s.queue.length === 0 && <li className="py-3 text-sm text-slate-600">The queue is empty. Add a walk-in.</li>}
              {s.queue.map((e) => (
                <li key={e.ticket} className="flex items-center gap-3 py-2">
                  <b>{e.ticket}</b>
                  <span className="min-w-0 flex-1">{e.name}<span className="block text-sm text-slate-600">{e.service}, {e.src}</span></span>
                  <button type="button" className={ghost} onClick={() => setS((v) => ({ ...v, queue: v.queue.filter((x) => x.ticket !== e.ticket) }))}>Remove</button>
                </li>
              ))}
            </ul>
          </>
        )}

        {tab === "today" && (
          <>
            {addForm("Add booking")}
            <ul className={`${card} divide-y divide-slate-100`}>
              {s.bookings.length === 0 && <li className="py-3 text-sm text-slate-600">No bookings. Add one above.</li>}
              {s.bookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 py-2">
                  <b>{b.time}</b>
                  <span className="min-w-0 flex-1">{b.name}<span className="block text-sm text-slate-600">{b.service}, {b.status}</span></span>
                  {b.status !== "done" && (
                    <>
                      <button type="button" className={ghost} onClick={() => setS((v) => ({ ...v, bookings: v.bookings.filter((x) => x.id !== b.id) }))}>Cancel</button>
                      <button type="button" className={solid} onClick={() => setS((v) => ({ ...v, bookings: v.bookings.map((x) => (x.id === b.id ? { ...x, status: b.status === "pending" ? "booked" : "done" } : x)) }))}>
                        {b.status === "pending" ? "Approve" : "Complete"}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        {tab === "posTill" && (
          <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
            <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3">
              {SERVICES.map((x) => (
                <button key={x} type="button" onClick={() => setQty(x, (s.cart[x] ?? 0) + 1)} className={`${card} min-h-28 text-left`}>
                  <span className="block font-semibold">{x}</span>
                  <span className="text-lg font-bold">R{PRICES[x]}</span>
                </button>
              ))}
            </div>
            <div className={`${card} space-y-3 self-start`}>
              <div className="text-sm text-slate-600">Sample takings: {rand(s.takings)}</div>
              {message && <div role="status" className="rounded-xl bg-emerald-100 p-3 font-semibold text-emerald-900">{message}</div>}
              {Object.entries(s.cart).map(([item, q]) => (
                <div key={item} className="flex items-center gap-2">
                  <span className="flex-1">{item}</span>
                  <button type="button" className={ghost} aria-label={`One less ${item}`} onClick={() => setQty(item, q - 1)}>−</button>
                  <b>{q}</b>
                  <button type="button" className={ghost} aria-label={`One more ${item}`} onClick={() => setQty(item, q + 1)}>+</button>
                </div>
              ))}
              {total === 0 ? (
                <div className="py-8 text-center text-sm text-slate-600">Tap a service or product to start</div>
              ) : (
                <>
                  <div className="text-right text-4xl font-extrabold">{rand(total)}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["cash", "card", "eft"] as const).map((m) => (
                      <button key={m} type="button" aria-pressed={method === m} className={method === m ? solid : ghost} onClick={() => setMethod(m)}>
                        {m === "eft" ? "EFT" : m === "card" ? "Card" : "Cash"}
                      </button>
                    ))}
                  </div>
                  {method === "cash" && (
                    <input className={`${field} w-full`} inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="Cash received (blank = exact)" aria-label="Cash received" />
                  )}
                  {pay.change > 0 && <div className="font-bold text-emerald-800">Change to give: {rand(pay.change / 100)}</div>}
                  <button type="button" className={`${solid} w-full`} disabled={!method || !pay.ready} onClick={complete}>Complete sale</button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
