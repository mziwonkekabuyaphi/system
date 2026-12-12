// app/admin/lounge/LoungeGettingStarted.tsx
//
// "Getting started" card at the top of the Lounge page for the owner. Every step ticks itself from real data
// (nothing to tick by hand), says where to do it, and has a button that takes you there. It hides itself once
// everything is done, and can be hidden earlier (remembered in this browser).
"use client"

import { useEffect, useState } from "react"

import { BTN_SMALL } from "./lounge-ui"

export interface GettingStartedStep {
  id: string
  title: string
  hint: string
  done: boolean
  action?: { label: string; run: () => void }
}

const HIDE_KEY = "zozoq.lounge.gettingStarted.hidden"

export function LoungeGettingStarted({ steps }: { steps: GettingStartedStep[] }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    try {
      if (window.localStorage.getItem(HIDE_KEY) === "1") setHidden(true)
    } catch {
      // storage blocked: it just stays visible
    }
  }, [])

  const done = steps.filter((s) => s.done).length
  if (hidden || done === steps.length) return null
  const next = steps.find((s) => !s.done)

  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-label="Getting started">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">Getting started</h2>
          <p className="text-xs text-ink-muted">{done} of {steps.length} done. This list ticks itself as you go.</p>
        </div>
        <button
          type="button"
          className={BTN_SMALL}
          onClick={() => {
            setHidden(true)
            try { window.localStorage.setItem(HIDE_KEY, "1") } catch { /* not remembered */ }
          }}
        >
          Hide
        </button>
      </div>
      <div className="h-1.5 rounded bg-tint"><div className="h-1.5 rounded bg-success" style={{ width: `${Math.round((done / steps.length) * 100)}%` }} /></div>
      <ol className="divide-y divide-line">
        {steps.map((s) => (
          <li key={s.id} className="flex items-start gap-3 py-2.5">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-success text-on-color" : s.id === next?.id ? "border-2 border-ink text-ink" : "border border-line-strong text-ink-muted"}`}
            >
              {s.done ? "✓" : ""}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${s.done ? "text-ink-muted line-through" : "font-medium text-ink"}`}>
                {s.title}
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
              </p>
              {!s.done && <p className="text-xs text-ink-muted">{s.hint}</p>}
            </div>
            {!s.done && s.action && <button type="button" className={BTN_SMALL} onClick={s.action.run}>{s.action.label}</button>}
          </li>
        ))}
      </ol>
    </section>
  )
}
