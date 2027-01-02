"use client"

import { useDemoTheme } from "./settings/demoActions"
// Everything here lives in the visitor's browser. No server actions, database, messages or payments.

import { useEffect, useMemo, useState, type ComponentProps } from "react"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"
import { ThemeToggle } from "./ThemeToggle"
import { DemoTour, TOUR_STEPS, useDemoTour } from "./DemoTour"
import { TodayBookings } from "./appointments/Appointments"
import { TZ, useDemoBookings } from "./appointments/demoActions"
import { ProductsPanel } from "./products/ProductsPanel"
import { CatalogueSetup } from "./products/CatalogueSetup"
import { setDemoCategories, setDemoProducts, useDemoCategories, useDemoProducts } from "./products/demoActions"
import { InboxManager } from "./inbox/InboxManager"
import { getDemoConversations, getDemoInboxStats } from "./inbox/demoActions"
import { AnalyticsDashboard } from "./analytics/AnalyticsDashboard"
import { BillingPanel } from "./billing/BillingPanel"
import { SettingsManager } from "./settings/SettingsManager"
import { getDemoSettings } from "./settings/demoActions"
import { demoServices, useServicesVersion } from "./services"
import { StaffManager } from "./staff/StaffManager"
import { StaffPhones } from "./staff/StaffPhones"
import { useDemoActiveShifts, useDemoStaff } from "./staff/demoActions"
import { MonitorView } from "./monitor/MonitorView"
import { TillPanel } from "./till/TillPanel"
import { QueueManager } from "./queue/QueueManager"
import { DEMO_QUEUE_SETTINGS, getDemoQueue } from "./queue/demoActions"
import {
  DEMO_INDUSTRIES,
  applyDemoIndustry,
  getStoredIndustryId,
  readIndustryFromUrl,
  type DemoIndustryId,
  type DemoIndustryPack,
} from "./demoIndustries"

const ghost = "min-h-11 rounded-xl border border-line-strong bg-card px-4 text-sm font-semibold disabled:opacity-40"
const solid = "min-h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-canvas disabled:opacity-40"

// The owner, on a plan without the Shifts and Payroll add-ons. Workforce only reads these.
const STAFF_PERMISSIONS = {
  staffView: true,
  staffManage: true,
  payrollView: false,
  payrollManage: false,
  shiftsView: false,
} as ComponentProps<typeof StaffManager>["permissions"]

function DemoSettings({ slug }: { slug: string }) {
  const db = getDemoSettings()
  useServicesVersion() // re-render when a service is added, changed or removed
  return (
    <SettingsManager
      initialPlan="growth"
      tenantSlug={slug}
      initialSettings={db.info}
      initialBranding={db.branding}
      initialBusinessHours={db.hours}
      initialClockSettings={db.clock}
      initialQueueSettings={DEMO_QUEUE_SETTINGS}
      initialKioskEnabled
      initialKioskSettings={{} as never}
      initialDisplaySettings={{} as never}
      initialMessageSettings={db.messages}
      initialServices={[...demoServices]}
      modules={{ on: { booking: true, queue: true, whatsapp: true }, available: { kiosk: true, display: true } } as never}
      canCustomizeBranding={false}
      canRemovePoweredBy={false}
    />
  )
}

function IndustryPicker({ onPick }: { onPick: (id: DemoIndustryId) => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-ink">
      <div className="w-full max-w-lg space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-ink-muted">Live demo</p>
          <h1 className="text-3xl font-bold tracking-tight">What kind of business?</h1>
          <p className="text-sm text-ink-muted">
            Same dashboard — sample data and wording match the industry you pick. Nothing is saved or sent.
          </p>
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {DEMO_INDUSTRIES.map((ind) => (
            <li key={ind.id}>
              <button
                type="button"
                onClick={() => onPick(ind.id)}
                className="flex w-full items-start gap-3 rounded-2xl border border-line-strong bg-card p-4 text-left transition hover:border-ink/30 hover:bg-ink/[0.03] active:scale-[0.99]"
              >
                <span className="text-2xl" aria-hidden>
                  {ind.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{ind.label}</span>
                  <span className="mt-0.5 block text-sm text-ink-muted">{ind.blurb}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-center text-xs text-ink-muted">
          <a href="/queue" className="underline underline-offset-2 hover:text-ink">
            Back to ZozoQueue
          </a>
        </p>
      </div>
    </div>
  )
}

export function LiveDemo() {
  const theme = useDemoTheme()
  const [pack, setPack] = useState<DemoIndustryPack | null>(null)
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<DemoTab>("queue")
  const [queueSettings, setQueueSettings] = useState(DEMO_QUEUE_SETTINGS)
  const [round, setRound] = useState(0) // bumping this remounts the screens on reset
  const bookings = useDemoBookings()
  const products = useDemoProducts()
  const categories = useDemoCategories()
  const staff = useDemoStaff()
  const activeShifts = useDemoActiveShifts()
  const queue = useMemo(getDemoQueue, [tab, round, pack?.id])

  const tour = useDemoTour("zozoq.demo.tourSeen", TOUR_STEPS, setTab)

  // URL ?industry=… wins, then sessionStorage, otherwise show the picker.
  useEffect(() => {
    const fromUrl = readIndustryFromUrl()
    const fromStore = getStoredIndustryId()
    const id = fromUrl ?? fromStore
    if (id) {
      setPack(applyDemoIndustry(id))
      setRound((r) => r + 1)
    }
    setReady(true)
  }, [])

  function pickIndustry(id: DemoIndustryId) {
    setPack(applyDemoIndustry(id))
    setTab("queue")
    setQueueSettings(DEMO_QUEUE_SETTINGS)
    setRound((r) => r + 1)
    // Keep the address bar shareable without a full navigation.
    try {
      const url = new URL(window.location.href)
      url.searchParams.set("industry", id)
      window.history.replaceState(null, "", url.toString())
    } catch {}
  }

  function reset() {
    if (!pack) return
    applyDemoIndustry(pack.id)
    setQueueSettings(DEMO_QUEUE_SETTINGS)
    setRound((r) => r + 1)
  }

  function changeIndustry() {
    setPack(null)
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete("industry")
      window.history.replaceState(null, "", url.toString())
    } catch {}
  }

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-muted">Loading demo…</div>
  }

  if (!pack) {
    return <IndustryPicker onPick={pickIndustry} />
  }

  return (
    <div data-admin-theme={theme} className="flex min-h-screen bg-canvas text-ink">
      <DemoSidebar active={tab} onSelect={setTab} spotlight={tour.spotlight} />
      {/* Inbox is full-screen and has its own header, as in the real dashboard. */}
      <div className={`min-w-0 flex-1 ${tab === "inbox" ? "" : "space-y-4 px-4 py-6 sm:px-6"} ${tour.step === null ? "" : "pb-80"}`}>
        <div className={tab === "inbox" ? "hidden" : "flex flex-wrap items-center justify-between gap-3"}>
          <a
            href="/queue"
            aria-label="Back to ZozoQueue"
            title="Back to ZozoQueue"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-xl hover:bg-ink hover:text-canvas"
          >
            ←
          </a>
          <div className="mr-auto min-w-0">
            <div className="truncate text-2xl font-bold">{pack.shopName}</div>
            <div className="text-sm text-ink-muted">
              Live demo · {pack.label}. Nothing is saved or sent.{" "}
              <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={changeIndustry}>
                Change industry
              </button>
            </div>
          </div>
          <button type="button" className={ghost} onClick={() => tour.go(0)}>
            Take the tour
          </button>
          <ThemeToggle />
          <button type="button" className={ghost} onClick={reset}>
            Reset demo
          </button>
        </div>

        <div className="flex flex-wrap gap-2 md:hidden">
          {(
            [
              ["today", "Appointments"],
              ["queue", "Live Queue"],
              ["monitor", "Monitor"],
              ["inbox", "Inbox"],
              ["posTill", "Till"],
              ["ordersProducts", "Products"],
              ["ordersCatalogue", "Categories"],
              ["staff", "Workforce"],
              ["analytics", "Analytics"],
              ["billing", "Billing & Plans"],
              ["settings", "Settings"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} className={tab === id ? solid : ghost} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "queue" && (
          <div data-admin-theme={theme} className="text-ink">
            <QueueManager key={round} initialQueue={queue} timezone={TZ} queueSettings={queueSettings} onQueueSettingsSaved={setQueueSettings} />
          </div>
        )}

        {tab === "ordersProducts" && (
          <div data-admin-theme={theme} className="text-ink">
            <ProductsPanel
              key={round}
              products={products}
              onProductsChange={setDemoProducts}
              categories={categories}
              vendors={[]}
              defaultVendorId={null}
              canManage
              currency="ZAR"
              timezone={TZ}
              stockTakeEnabled
              barcodeEnabled
              retailOnly
            />
          </div>
        )}

        {tab === "ordersCatalogue" && (
          <div data-admin-theme={theme} className="text-ink">
            <CatalogueSetup
              key={round}
              categories={categories}
              onCategoriesChange={setDemoCategories}
              vendors={[]}
              onVendorsChange={() => {}}
              products={products}
              canManage
              retailOnly
            />
          </div>
        )}

        {tab === "inbox" && (
          <div data-admin-theme={theme} className="text-ink">
            <InboxManager key={round} initialConversations={getDemoConversations()} initialStats={getDemoInboxStats()} timezone={TZ} />
          </div>
        )}

        {tab === "staff" && (
          <div data-admin-theme={theme} className="text-ink">
            <StaffManager
              key={round}
              initialStaff={staff}
              initialActiveShifts={activeShifts}
              permissions={STAFF_PERMISSIONS}
              tenantSlug={pack.slug}
              timezone={TZ}
              shiftsEnabled={false}
              whatsappEnabled
            />
            <StaffPhones key={`phones-${round}`} slug={pack.slug} />
          </div>
        )}

        {tab === "analytics" && (
          <div data-admin-theme={theme} className="text-ink">
            <AnalyticsDashboard key={round} />
          </div>
        )}

        {tab === "billing" && (
          <div data-admin-theme={theme} className="text-ink">
            <BillingPanel key={round} />
          </div>
        )}

        {tab === "settings" && (
          <div data-admin-theme={theme} className="text-ink">
            <DemoSettings key={round} slug={pack.slug} />
          </div>
        )}

        {tab === "monitor" && (
          <div data-admin-theme={theme} className="text-ink">
            <MonitorView key={round} />
          </div>
        )}

        {tab === "today" && (
          <div data-admin-theme={theme} className="text-ink">
            <TodayBookings key={round} initialBookings={bookings} timezone={TZ} bookingSettings={null} onBookingSettingsSaved={() => {}} />
          </div>
        )}

        {tab === "posTill" && (
          <div data-admin-theme={theme} className="text-ink">
            <TillPanel key={round} shopName={pack.shopName} currency="ZAR" timezone={TZ} canVoid />
          </div>
        )}
      </div>
      {tour.step !== null && <DemoTour steps={TOUR_STEPS} step={tour.step} onStep={tour.go} onClose={tour.close} />}
    </div>
  )
}
