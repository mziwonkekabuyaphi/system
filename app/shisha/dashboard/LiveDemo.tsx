"use client"

import { useEffect, useState } from "react"
import { InboxManager } from "../../queue/dashboard/inbox/InboxManager"
import { getDemoConversations, getDemoInboxStats, setDemoInboxSeed } from "../../queue/dashboard/inbox/demoActions"
import { shishaChats } from "./inboxData"
import { CounterDemo } from "./CounterDemo"
import { useShishaDemo } from "./demoState"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"
import { FloorDemo } from "./FloorDemo"
import { HistoryDemo } from "./HistoryDemo"
import { SettingsDemo } from "./SettingsDemo"
import { SessionsDemo } from "./SessionsDemo"

export function LiveDemo() {
  const [tab, setTab] = useState<DemoTab | null>("shishaCounter")
  const demo = useShishaDemo()
  useEffect(() => {
    setDemoInboxSeed(shishaChats)
    return () => setDemoInboxSeed()
  }, [])
  const full = tab === "inbox" // Inbox is full-screen with its own header, as in the real dashboard.

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      <DemoSidebar active={tab} onSelect={setTab} />
      <div className={`min-w-0 flex-1 ${full ? "" : "px-4 py-6 sm:px-6"}`}>
        <div className={full ? "hidden" : "flex items-center gap-3"}>
          <a
            href="/shisha"
            aria-label="Back to ZozoShisha"
            title="Back to ZozoShisha"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-xl hover:bg-slate-900 hover:!text-white"
          >
            ←
          </a>
          <div>
            <div className="text-2xl font-bold">Mzido’s Lounge</div>
            <div className="text-sm text-slate-600">Live demo with sample data. Nothing is saved or sent.</div>
          </div>
        </div>

        {/* Phones have no sidebar, so they get buttons. */}
        <div className="mt-4 flex flex-wrap gap-2 md:hidden">
          {([["inbox", "Inbox"], ["shishaCounter", "Counter"], ["shishaFloor", "Floor POS"], ["shishaSessions", "Sessions"], ["shishaHistory", "History"], ["settings", "Settings"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
              className={`min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold ${tab === id ? "bg-slate-900 text-white" : "bg-white"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "inbox" && (
          <div data-admin-theme="cream" className="text-ink">
            <InboxManager initialConversations={getDemoConversations()} initialStats={getDemoInboxStats()} timezone="Africa/Johannesburg" />
          </div>
        )}
        {tab === "settings" && (
          <div data-admin-theme="cream" className="mt-4 text-ink">
            <SettingsDemo demo={demo} />
          </div>
        )}
        {tab === "shishaCounter" && (
          <div data-admin-theme="cream" className="mt-4 text-ink">
            <CounterDemo demo={demo} />
          </div>
        )}
        {tab === "shishaFloor" && (
          <div data-admin-theme="cream" className="mt-4 text-ink">
            <FloorDemo demo={demo} />
          </div>
        )}
        {tab === "shishaSessions" && (
          <div data-admin-theme="cream" className="mt-4 text-ink">
            <SessionsDemo demo={demo} />
          </div>
        )}
        {tab === "shishaHistory" && (
          <div data-admin-theme="cream" className="mt-4 text-ink">
            <HistoryDemo demo={demo} />
          </div>
        )}
      </div>
    </div>
  )
}
