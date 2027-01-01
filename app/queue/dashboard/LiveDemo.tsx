"use client"

// Everything here lives in the visitor's browser. No server actions, database, messages or payments.

import { useMemo, useState } from "react"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"
import { TodayBookings } from "./appointments/Appointments"
import { TZ, resetDemoBookings, useDemoBookings } from "./appointments/demoActions"
import { MonitorView } from "./monitor/MonitorView"
import { TillPanel } from "./till/TillPanel"
import { resetDemoTill } from "./till/demoActions"
import { QueueManager } from "./queue/QueueManager"
import { DEMO_QUEUE_SETTINGS, getDemoQueue, resetDemoQueue } from "./queue/demoActions"

const ghost = "min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40"
const solid = "min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40"

export function LiveDemo() {
  const [tab, setTab] = useState<DemoTab>("queue")
  const [queueSettings, setQueueSettings] = useState(DEMO_QUEUE_SETTINGS)
  const [round, setRound] = useState(0) // bumping this remounts the screens on reset
  const bookings = useDemoBookings()
  const queue = useMemo(getDemoQueue, [tab, round])

  function reset() {
    resetDemoBookings()
    resetDemoQueue()
    resetDemoTill()
    setQueueSettings(DEMO_QUEUE_SETTINGS)
    setRound((r) => r + 1)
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
          {([["today", "Appointments"], ["queue", "Live Queue"], ["monitor", "Monitor"], ["posTill", "Till"]] as const).map(([id, label]) => (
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

        {tab === "monitor" && (
          <div data-admin-theme="cream" className="text-ink">
            {/* Font Awesome, for the Monitor's icons (same file the real admin loads). */}
            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" precedence="default" />
            <MonitorView key={round} />
          </div>
        )}

        {tab === "today" && (
          <div data-admin-theme="cream" className="text-ink">
            <TodayBookings key={round} initialBookings={bookings} timezone={TZ} bookingSettings={null} onBookingSettingsSaved={() => {}} />
          </div>
        )}

        {tab === "posTill" && (
          <div data-admin-theme="cream" className="text-ink">
            <TillPanel key={round} shopName="Mzido’s Barbershop" currency="ZAR" timezone={TZ} canVoid />
          </div>
        )}
      </div>
    </main>
  )
}
