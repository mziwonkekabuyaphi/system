"use client"

// Guided tour of the live demo. Each step opens a screen; the visitor can still use it while reading.
import { setDemoTheme, useDemoTheme } from "./settings/demoActions"
import type { DemoTab } from "./DemoSidebar"

export const TOUR_STEPS: Array<{ tab: DemoTab; title: string; text: string; tryThis: string }> = [
  { tab: "queue", title: "Live Queue", text: "Walk-ins and appointments wait in one line, so your team always knows who is next.", tryThis: "Call the next customer." },
  { tab: "today", title: "Appointments", text: "Every booking with its time, service, staff member and status.", tryThis: "Filter the list by staff or status." },
  { tab: "monitor", title: "Monitor", text: "See what is happening in the shop right now, on one screen.", tryThis: "Check who is in the queue and what is still to come." },
  { tab: "inbox", title: "WhatsApp Inbox", text: "Customer chats in one place. The bot handles routine messages and you can step in when a person is needed.", tryThis: "Open a conversation." },
  { tab: "posTill", title: "Till", text: "Ring up services and products on one sale, paid by cash or card.", tryThis: "Tap a service or product to start a sale." },
  { tab: "ordersProducts", title: "Products and stock", text: "Keep prices, photos and stock levels up to date.", tryThis: "Open a product and look at its price and stock." },
  { tab: "staff", title: "Workforce", text: "Manage your team and give each person a PIN for clocking in.", tryThis: "Open a staff member." },
  { tab: "analytics", title: "Analytics", text: "Bookings, queue visits and new or returning customers over time.", tryThis: "Switch between the last 7 and 30 days." },
  { tab: "settings", title: "Settings", text: "Make it yours: services, opening hours, kiosk, public display and more.", tryThis: "Open Services." },
]

const primary = "min-h-11 rounded-xl bg-accent px-5 text-sm font-semibold text-on-color"
const quiet = "min-h-11 rounded-xl px-3 text-sm font-semibold text-ink-muted hover:text-ink"

/** step: -1 is the welcome card, TOUR_STEPS.length is the finish card. */
export function DemoTour({ step, onStep, onClose }: { step: number; onStep: (next: number) => void; onClose: () => void }) {
  const theme = useDemoTheme()
  const total = TOUR_STEPS.length
  const current = TOUR_STEPS[step]
  const welcome = step < 0

  return (
    <aside
      aria-label="Guided tour"
      className="fixed inset-x-3 bottom-3 z-40 rounded-2xl border border-line-strong bg-card p-5 text-ink shadow-2xl sm:left-auto sm:right-5 sm:w-96"
    >
      {current && (
        <div className="mb-3 flex gap-1" role="img" aria-label={`Step ${step + 1} of ${total}`}>
          {TOUR_STEPS.map((s, i) => (
            <span key={s.tab} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-tint-3"}`} />
          ))}
        </div>
      )}

      <div aria-live="polite">
        <h2 className="font-[family-name:var(--font-admin-serif)] text-xl font-bold">
          {current ? current.title : welcome ? "Want a quick tour?" : "You’re ready"}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          {current
            ? current.text
            : welcome
              ? `See the best parts of the dashboard in ${total} short steps. Everything is sample data, so click anything.`
              : "Try light and dark mode, then set up the dashboard for your own shop."}
        </p>
        {current && <p className="mt-3 rounded-lg bg-tint px-3 py-2 text-sm"><strong>Try it:</strong> {current.tryThis}</p>}
      </div>

      <div className="mt-4 flex items-center gap-2">
        {current ? (
          <>
            <button type="button" className={`${quiet} mr-auto`} onClick={onClose}>End tour</button>
            <button type="button" className={quiet} disabled={step === 0} hidden={step === 0} onClick={() => onStep(step - 1)}>Back</button>
            <button type="button" className={primary} onClick={() => onStep(step + 1)}>{step === total - 1 ? "Finish" : "Next"}</button>
          </>
        ) : welcome ? (
          <>
            <button type="button" className={`${quiet} mr-auto`} onClick={onClose}>Not now</button>
            <button type="button" className={primary} onClick={() => onStep(0)}>Start tour</button>
          </>
        ) : (
          <>
            <button type="button" className={`${quiet} mr-auto`} onClick={() => setDemoTheme(theme === "dark" ? "cream" : "dark")}>
              {theme === "dark" ? "Try light mode" : "Try dark mode"}
            </button>
            <button type="button" className={quiet} onClick={onClose}>Close</button>
            <a className={`${primary} flex items-center`} href="https://system-eta-azure.vercel.app/signup">Try it free</a>
          </>
        )}
      </div>
    </aside>
  )
}
