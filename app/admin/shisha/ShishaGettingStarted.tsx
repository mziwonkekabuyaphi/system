// app/admin/shisha/ShishaGettingStarted.tsx
//
// "Getting started" card at the top of the Shisha pages for the owner / managers. Same idea as the Lounge
// one: every step ticks itself from real data (nothing to tick by hand), says where to do it, and has a
// button that takes you there. It hides itself once every required step is done, and can be hidden earlier
// (remembered in this browser). Steps marked Optional never block it from finishing.
"use client"

import { useEffect, useState } from "react"

import { loadShishaSetupProgress, type ShishaSetupProgress } from "./shisha-progress-actions"

type GoTo = "counter" | "sessions" | "flavours" | "devices" | "stations"

interface Step {
  id: string
  title: string
  hint: string
  done: boolean
  optional?: boolean
  action?: { label: string; run: () => void }
}

const HIDE_KEY = "zozoq.shisha.gettingStarted.hidden"
const BTN_SMALL =
  "rounded-md border border-line-strong bg-card px-2.5 py-1 text-xs text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"

export function ShishaGettingStarted({
  canOperate,
  refreshToken,
  onGo,
  onOpenSettings,
}: {
  canOperate: boolean
  /** Changes whenever the Shisha data changes (flavours, hookahs, sessions...), so the ticks update by themselves. */
  refreshToken: string
  onGo: (section: GoTo) => void
  /** Opens Settings on a page. Omitted when the person can't change settings (the button is then left out). */
  onOpenSettings?: (page: "payments") => void
}) {
  const [hidden, setHidden] = useState(false)
  const [progress, setProgress] = useState<ShishaSetupProgress | null>(null)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(HIDE_KEY) === "1") setHidden(true)
    } catch {
      // storage blocked: it just stays visible
    }
  }, [])

  useEffect(() => {
    if (hidden) return
    let cancelled = false
    void loadShishaSetupProgress()
      .then((r) => {
        if (!cancelled && r.ok) setProgress(r.progress)
      })
      .catch(() => {
        // the checklist is a nice-to-have: if it can't load, it just stays out of the way
      })
    return () => {
      cancelled = true
    }
  }, [hidden, refreshToken])

  if (hidden || !progress) return null

  const sessionsPage: GoTo = canOperate ? "counter" : "sessions"
  const steps: Step[] = [
    {
      id: "flavours",
      title: "Add your flavours",
      hint: "Each flavour has a session price and a refill price. This is what customers pick from on WhatsApp.",
      done: progress.flavours > 0,
      action: { label: "Go to Flavours", run: () => onGo("flavours") },
    },
    {
      id: "hookahs",
      title: "Add your hookahs",
      hint: "Give each hookah a code (like H1) so sessions and timers can be tracked per hookah.",
      done: progress.hookahs > 0,
      action: { label: "Go to Hookahs", run: () => onGo("devices") },
    },
    {
      id: "stations",
      title: "Add your stations",
      hint: "The areas or tables customers sit at. Skip this if you serve from one spot.",
      done: progress.stations > 0,
      optional: true,
      action: { label: "Go to Stations", run: () => onGo("stations") },
    },
    {
      id: "request",
      title: "Send your first request on WhatsApp",
      hint: "From a phone, message your WhatsApp number and ask for a shisha, the way a customer would. It shows up on the Counter.",
      done: progress.whatsappRequests > 0,
    },
    {
      id: "start",
      title: "Start your first session",
      hint: "Accept the request on the Counter (or press Start session) and pick the hookah.",
      done: progress.sessionsStarted > 0,
      action: { label: canOperate ? "Go to Counter" : "Go to Sessions", run: () => onGo(sessionsPage) },
    },
    {
      id: "end",
      title: "End a session and take payment",
      hint: "When the customer is done, end the session and pick how they paid.",
      done: progress.sessionsEnded > 0,
      action: { label: canOperate ? "Go to Counter" : "Go to Sessions", run: () => onGo(sessionsPage) },
    },
    {
      id: "online",
      title: "Let customers pay online",
      hint: "Connect your Yoco account in Settings > Payments. Approved requests then get a payment link.",
      done: progress.onlinePayment,
      optional: true,
      action: onOpenSettings ? { label: "Open Payments", run: () => onOpenSettings("payments") } : undefined,
    },
  ]

  const required = steps.filter((s) => !s.optional)
  const done = required.filter((s) => s.done).length
  if (done === required.length) return null
  const next = required.find((s) => !s.done)

  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-label="Getting started">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">Getting started</h2>
          <p className="text-xs text-ink-muted">{done} of {required.length} done. This list ticks itself as you go.</p>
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
      <div className="h-1.5 rounded bg-tint"><div className="h-1.5 rounded bg-success" style={{ width: `${Math.round((done / required.length) * 100)}%` }} /></div>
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
                {s.optional && !s.done && <span className="ml-2 text-xs font-normal text-ink-muted">Optional</span>}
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
