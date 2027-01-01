"use client"

// Everything here lives in the visitor's browser. No server actions, database, messages or payments.

import { useMemo, useState } from "react"
import { splitPayment } from "../../admin/pos/split"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"
import { TodayBookings } from "./appointments/Appointments"
import { TZ, resetDemoBookings, useDemoBookings } from "./appointments/demoActions"
import { QueueManager } from "./queue/QueueManager"
import { DEMO_QUEUE_SETTINGS, getDemoQueue, resetDemoQueue } from "./queue/demoActions"

type Method = "cash" | "card" | "eft"

const PRICES: Record<string, number> = { Haircut: 120, "Beard trim": 70, "Haircut + beard": 180, Braids: 350, "Kids cut": 90, "Gel set": 220, "Beard oil": 120 }
const SERVICES = Object.keys(PRICES)
const rand = (n: number) => `R${n.toFixed(2)}`

function start() {
  return { cart: {} as Record<string, number>, takings: 0 }
}

const card = "rounded-2xl border border-slate-200 bg-white p-4"
const ghost = "min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40"
const solid = "min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40"
const field = "min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm"

export function LiveDemo() {
  const [s, setS] = useState(start)
  const [tab, setTab] = useState<DemoTab>("queue")
  const [queueSettings, setQueueSettings] = useState(DEMO_QUEUE_SETTINGS)
  const [method, setMethod] = useState<Method | null>(null)
  const [cash, setCash] = useState("")
  const [message, setMessage] = useState("")
  const [round, setRound] = useState(0) // bumping this remounts the screens on reset
  const bookings = useDemoBookings()
  const queue = useMemo(getDemoQueue, [tab, round])

  const total = Object.entries(s.cart).reduce((sum, [n, q]) => sum + PRICES[n] * q, 0)
  const pay = splitPayment(total * 100, {
    cash: method === "cash" ? cash || String(total) : "",
    card: method === "card" ? String(total) : "",
    eft: method === "eft" ? String(total) : "",
  })

  function reset() {
    resetDemoBookings()
    resetDemoQueue()
    setQueueSettings(DEMO_QUEUE_SETTINGS)
    setRound((r) => r + 1)
    setS(start())
    setMethod(null)
    setCash("")
    setMessage("")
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

  return (
    <main className="flex min-h-screen bg-slate-100 text-slate-900">
      <DemoSidebar active={tab} onSelect={setTab} />
      <div className="min-w-0 flex-1 space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href="/queue"
            aria-label="Back to ZozoQueue"
            title="Back to ZozoQueue"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-xl hover:bg-slate-900 hover:text-white"
          >
            ←
          </a>
          <div className="mr-auto">
            <div className="text-2xl font-bold">Mzido’s Barbershop</div>
            <div className="text-sm text-slate-600">Live demo with sample data. Nothing is saved or sent.</div>
          </div>
          <button type="button" className={ghost} onClick={reset}>Reset demo</button>
        </div>

        <div className="flex flex-wrap gap-2 md:hidden">
          {([["today", "Appointments"], ["queue", "Live Queue"], ["posTill", "Till"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} className={tab === id ? solid : ghost} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "queue" && (
          <div data-admin-theme="cream" className="text-ink">
            <QueueManager key={round} initialQueue={queue} timezone={TZ} queueSettings={queueSettings} onQueueSettingsSaved={setQueueSettings} />
          </div>
        )}

        {tab === "today" && (
          <div data-admin-theme="cream" className="text-ink">
            <TodayBookings key={round} initialBookings={bookings} timezone={TZ} bookingSettings={null} onBookingSettingsSaved={() => {}} />
          </div>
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
