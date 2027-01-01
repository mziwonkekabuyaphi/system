"use client"

// Everything here lives in the visitor's browser. No server actions, database, messages or payments.

import { useMemo, useState, type ComponentProps } from "react"
import { DemoSidebar, type DemoTab } from "./DemoSidebar"
import { TodayBookings } from "./appointments/Appointments"
import { TZ, resetDemoBookings, useDemoBookings } from "./appointments/demoActions"
import { ProductsPanel } from "./products/ProductsPanel"
import { CatalogueSetup } from "./products/CatalogueSetup"
import { resetDemoProducts, setDemoCategories, setDemoProducts, useDemoCategories, useDemoProducts } from "./products/demoActions"
import { InboxManager } from "./inbox/InboxManager"
import { getDemoConversations, getDemoInboxStats, resetDemoInbox } from "./inbox/demoActions"
import { AnalyticsDashboard } from "./analytics/AnalyticsDashboard"
import { BillingPanel } from "./billing/BillingPanel"
import { resetDemoBilling } from "./billing/demoActions"
import { SettingsManager } from "./settings/SettingsManager"
import { ServicesManager } from "./settings/ServicesManager"
import { getDemoSettings, resetDemoSettings } from "./settings/demoActions"
import { demoServices, resetDemoServices, useServicesVersion } from "./services"
import { StaffManager } from "./staff/StaffManager"
import { StaffPhones } from "./staff/StaffPhones"
import { resetDemoStaff, useDemoActiveShifts, useDemoStaff } from "./staff/demoActions"
import { MonitorView } from "./monitor/MonitorView"
import { TillPanel } from "./till/TillPanel"
import { resetDemoTill } from "./till/demoActions"
import { QueueManager } from "./queue/QueueManager"
import { DEMO_QUEUE_SETTINGS, getDemoQueue, resetDemoQueue } from "./queue/demoActions"

const ghost = "min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40"
const solid = "min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40"

// The owner, on a plan without the Shifts and Payroll add-ons. Workforce only reads these.
const STAFF_PERMISSIONS = { staffView: true, staffManage: true, payrollView: false, payrollManage: false, shiftsView: false } as ComponentProps<typeof StaffManager>["permissions"]

function DemoSettings() {
  const db = getDemoSettings()
  useServicesVersion() // re-render when a service is added, changed or removed
  return (
    <SettingsManager
      initialPlan="growth"
      tenantSlug="mzidos-barbershop"
      initialSettings={db.info}
      initialBranding={db.branding}
      initialBusinessHours={db.hours}
      initialClockSettings={db.clock}
      initialQueueSettings={DEMO_QUEUE_SETTINGS}
      initialKioskEnabled
      initialKioskSettings={{} as never}
      initialDisplaySettings={{} as never}
      initialMessageSettings={{} as never}
      initialServices={[...demoServices]}
      modules={{ on: { booking: true, queue: true, whatsapp: true }, available: { kiosk: true, display: true } } as never}
      canCustomizeBranding={false}
      canRemovePoweredBy={false}
    />
  )
}

export function LiveDemo() {
  const [tab, setTab] = useState<DemoTab>("queue")
  const [queueSettings, setQueueSettings] = useState(DEMO_QUEUE_SETTINGS)
  const [round, setRound] = useState(0) // bumping this remounts the screens on reset
  const bookings = useDemoBookings()
  const products = useDemoProducts()
  const categories = useDemoCategories()
  const staff = useDemoStaff()
  const activeShifts = useDemoActiveShifts()
  const queue = useMemo(getDemoQueue, [tab, round])

  function reset() {
    resetDemoServices()
    resetDemoSettings()
    resetDemoBookings()
    resetDemoQueue()
    resetDemoTill()
    resetDemoProducts()
    resetDemoInbox()
    resetDemoBilling()
    resetDemoStaff()
    setQueueSettings(DEMO_QUEUE_SETTINGS)
    setRound((r) => r + 1)
  }

  return (
    <main className="flex min-h-screen bg-slate-100 text-slate-900">
      <DemoSidebar active={tab} onSelect={setTab} />
      {/* Inbox is full-screen and has its own header, as in the real dashboard. */}
      <div className={`min-w-0 flex-1 ${tab === "inbox" ? "" : "space-y-4 px-4 py-6 sm:px-6"}`}>
        <div className={tab === "inbox" ? "hidden" : "flex flex-wrap items-center justify-between gap-3"}>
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
          {([["today", "Appointments"], ["queue", "Live Queue"], ["monitor", "Monitor"], ["inbox", "Inbox"], ["posTill", "Till"], ["ordersProducts", "Products"], ["ordersCatalogue", "Categories"], ["staff", "Workforce"], ["analytics", "Analytics"], ["billing", "Billing & Plans"], ["settings", "Settings"]] as const).map(([id, label]) => (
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

        {tab === "ordersProducts" && (
          <div data-admin-theme="cream" className="text-ink">
            <ProductsPanel key={round} products={products} onProductsChange={setDemoProducts} categories={categories} vendors={[]} defaultVendorId={null} canManage currency="ZAR" timezone={TZ} stockTakeEnabled barcodeEnabled retailOnly />
          </div>
        )}

        {tab === "ordersCatalogue" && (
          <div data-admin-theme="cream" className="text-ink">
            <CatalogueSetup key={round} categories={categories} onCategoriesChange={setDemoCategories} vendors={[]} onVendorsChange={() => {}} products={products} canManage retailOnly />
          </div>
        )}

        {tab === "inbox" && (
          <div data-admin-theme="cream" className="text-ink">
            <InboxManager key={round} initialConversations={getDemoConversations()} initialStats={getDemoInboxStats()} timezone={TZ} />
          </div>
        )}

        {tab === "staff" && (
          <div data-admin-theme="cream" className="text-ink">
            <StaffManager key={round} initialStaff={staff} initialActiveShifts={activeShifts} permissions={STAFF_PERMISSIONS} tenantSlug="mzidos-barbershop" timezone={TZ} shiftsEnabled={false} whatsappEnabled />
            <StaffPhones key={`phones-${round}`} slug="mzidos-barbershop" />
          </div>
        )}

        {tab === "analytics" && (
          <div data-admin-theme="cream" className="text-ink">
            <AnalyticsDashboard key={round} />
          </div>
        )}

        {tab === "billing" && (
          <div data-admin-theme="cream" className="text-ink">
            <BillingPanel key={round} />
          </div>
        )}

        {tab === "settings" && (
          <div data-admin-theme="cream" className="text-ink">
            <DemoSettings key={round} />
          </div>
        )}

        {tab === "monitor" && (
          <div data-admin-theme="cream" className="text-ink">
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
