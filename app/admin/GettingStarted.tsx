// app/admin/GettingStarted.tsx
//
// "Getting started" cards for the Appointments (Booking) and Live Queue pages, for owners / managers.
// Same idea as the Lounge and Shisha ones: every step ticks itself from real data (nothing to tick by
// hand), says where to do it, and has a button that takes you there. The card hides itself once every
// required step is done, and can be hidden earlier (remembered in this browser). Steps marked Optional
// never stop it from finishing.
"use client"

import { useCallback, useEffect, useState } from "react"

import {
  loadBookingSetupProgress,
  loadQueueSetupProgress,
  type BookingSetupProgress,
  type QueueSetupProgress,
} from "./setup-progress-actions"
import type { SubTab as SettingsSubTab } from "./SettingsManager"

interface Step {
  id: string
  title: string
  hint: string
  done: boolean
  optional?: boolean
  action?: { label: string; run: () => void }
}

const REFRESH_MS = 30_000
const BTN_SMALL =
  "rounded-md border border-line-strong bg-card px-2.5 py-1 text-xs text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"

/** What the checklist needs from AdminView to send people to the right place. */
export interface GettingStartedNav {
  /** Opens Settings on a page. Undefined when the person can't change settings (buttons are left out). */
  openSettings?: (page: SettingsSubTab) => void
  /** Opens the Workforce page. Undefined when the person can't see it. */
  openStaff?: () => void
  /** The shop has the WhatsApp module, so the connect step makes sense. */
  whatsappEnabled: boolean
}

// ---------------------------------------------------------------------------
// The card itself
// ---------------------------------------------------------------------------

function Card({ steps, storageKey }: { steps: Step[]; storageKey: string }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    try {
      if (window.localStorage.getItem(storageKey) === "1") setHidden(true)
    } catch {
      // storage blocked: it just stays visible
    }
  }, [storageKey])

  const required = steps.filter((s) => !s.optional)
  const done = required.filter((s) => s.done).length
  if (hidden || required.length === 0 || done === required.length) return null
  const next = required.find((s) => !s.done)

  return (
    <section className="mb-5 space-y-3 rounded-lg border border-line bg-card p-4" aria-label="Getting started">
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
            try { window.localStorage.setItem(storageKey, "1") } catch { /* not remembered */ }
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

/** Loads progress on mount, every 30s while the tab is visible, and when the person comes back to the tab. */
function useProgress<T>(load: () => Promise<{ ok: true; progress: T } | { ok: false; error: string }>): T | null {
  const [progress, setProgress] = useState<T | null>(null)
  const refresh = useCallback(async () => {
    try {
      const r = await load()
      if (r.ok) setProgress(r.progress)
    } catch {
      // the checklist is a nice-to-have: if it can't load, it just stays out of the way
    }
  }, [load])
  useEffect(() => {
    void refresh()
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh()
    }, REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(poll)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [refresh])
  return progress
}

/** The steps both modules share: opening hours, services, staff, WhatsApp. */
function sharedSteps(
  p: { openDays: number; services: number; staff: number; whatsappConnected: boolean },
  nav: GettingStartedNav,
  servicesOptional: boolean,
  servicesHint: string,
): Step[] {
  const open = nav.openSettings
  const steps: Step[] = [
    {
      id: "hours",
      title: "Set your opening hours",
      hint: "Customers can only book or join the queue while you are open. Settings > Shop details.",
      done: p.openDays > 0,
      action: open ? { label: "Open Shop details", run: () => open("general") } : undefined,
    },
    {
      id: "services",
      title: "Add your services",
      hint: servicesHint,
      done: p.services > 0,
      optional: servicesOptional,
      action: open ? { label: "Open Services", run: () => open("services") } : undefined,
    },
    {
      id: "staff",
      title: "Add your staff",
      hint: "The people who serve customers. Add them on the Workforce page.",
      done: p.staff > 0,
      action: nav.openStaff ? { label: "Go to Workforce", run: nav.openStaff } : undefined,
    },
  ]
  if (nav.whatsappEnabled) {
    steps.push({
      id: "whatsapp",
      title: "Connect your WhatsApp number",
      hint: "This is how customers reach you. Settings > WhatsApp Settings.",
      done: p.whatsappConnected,
      action: open ? { label: "Open WhatsApp", run: () => open("whatsapp") } : undefined,
    })
  }
  return steps
}

// ---------------------------------------------------------------------------
// Booking (Appointments page)
// ---------------------------------------------------------------------------

export function BookingGettingStarted({ nav }: { nav: GettingStartedNav }) {
  const p = useProgress<BookingSetupProgress>(loadBookingSetupProgress)
  if (!p) return null
  const open = nav.openSettings
  const steps: Step[] = [
    ...sharedSteps(p, nav, false, "What customers can book: name, price and how long it takes. Settings > Services."),
    {
      id: "booking",
      title: "Make your first booking",
      hint: "From a phone, message your WhatsApp number and book like a customer would. Or press New appointment on this page.",
      done: p.bookings > 0,
    },
    {
      id: "complete",
      title: "Complete your first appointment",
      hint: "When the customer has been served, press Complete on their appointment.",
      done: p.completedBookings > 0,
    },
    {
      id: "payment",
      title: "Take card payment for bookings",
      hint: "Connect your Yoco account in Settings > Payments, then switch on payment in Booking rules.",
      done: p.paymentRequired,
      optional: true,
      action: open ? { label: "Open Payments", run: () => open("payments") } : undefined,
    },
  ]
  return <Card steps={steps} storageKey="zozoq.booking.gettingStarted.hidden" />
}

// ---------------------------------------------------------------------------
// Queue (Live Queue page)
// ---------------------------------------------------------------------------

export function QueueGettingStarted({ nav }: { nav: GettingStartedNav }) {
  const p = useProgress<QueueSetupProgress>(loadQueueSetupProgress)
  if (!p) return null
  const steps: Step[] = [
    ...sharedSteps(
      p,
      nav,
      !p.requireServiceSelection,
      p.requireServiceSelection
        ? "What walk-ins pick when they join: name, price and how long it takes. Settings > Services."
        : "Your queue doesn't ask customers to pick a service, so this is optional. Settings > Services.",
    ),
    {
      id: "join",
      title: "Join the queue for the first time",
      hint: "From a phone, message your WhatsApp number and join the queue like a customer would. Or press Add walk-in on this page.",
      done: p.entries > 0,
    },
    {
      id: "call",
      title: "Call your first customer",
      hint: "Press Call next on this page. The customer gets a WhatsApp message.",
      done: p.called > 0,
    },
    {
      id: "serve",
      title: "Finish serving your first customer",
      hint: "When they have been served, press Done so the queue moves on.",
      done: p.served > 0,
    },
  ]
  return <Card steps={steps} storageKey="zozoq.queue.gettingStarted.hidden" />
}
