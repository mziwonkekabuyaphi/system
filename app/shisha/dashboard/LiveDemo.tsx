"use client"

import { useState } from "react"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"

export function LiveDemo() {
  const [tab, setTab] = useState<DemoTab | null>(null)

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      <DemoSidebar active={tab} onSelect={setTab} />
      <div className="min-w-0 flex-1 px-4 py-6 sm:px-6">
        <div className="flex items-center gap-3">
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
            <div className="text-sm text-slate-600">Live demo with sample data. Screens are coming next.</div>
          </div>
        </div>
      </div>
    </div>
  )
}
