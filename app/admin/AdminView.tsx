"use client"

import { useEffect, useState, useTransition } from "react"
import type { ReactNode, SVGProps } from "react"

import { LogoutButton } from "@/components/admin/LogoutButton"
import { AdminThemeToggle } from "@/components/admin/AdminThemeToggle"
import { updateAdminTheme } from "./settings-actions"
import { BillingPanel } from "@/components/admin/BillingPanel"
import { AnalyticsDashboard } from "./analytics/AnalyticsDashboard"
import { InboxManager } from "./InboxManager"
import { PassportManager, type PassportSection } from "./passport/PassportManager"
import { QueueManager } from "./queue/QueueManager"
import { MonitorView } from "./monitor/MonitorView"
import { ShishaManager, type ShishaSection } from "./shisha/ShishaManager"
import { BookingGettingStarted, QueueGettingStarted, type GettingStartedNav } from "./GettingStarted"
import { LoungeManager } from "./lounge/LoungeManager"
import { LoungeDoor } from "./lounge/LoungeDoor"
import { LoungeFloor } from "./lounge/LoungeFloor"
import { LoungeReports } from "./lounge/LoungeReports"
import type { LoungePermissions } from "./lounge/lounge-types"
import { EventsManager } from "./events/EventsManager"
import type { EventsPermissions, EventsSection } from "./events/types"
import { VvipManager } from "./vvip/VvipManager"
import { OrdersManager } from "./orders/OrdersManager"
import { TillPanel } from "./pos/TillPanel"
import type { AdminOrderSettings, AdminOrderVendor, OrdersData, OrdersPermissions, OrdersSection } from "./orders/types"
import type { VvipPermissions, VvipSection } from "./vvip/types"
import { StaffPhones } from "./staff/StaffPhones"
import { SettingsManager, type SubTab as SettingsSubTab } from "./SettingsManager"
import type { ModuleFlags } from "@/lib/tenant/effective-modules"
import { sidebarStyleVars } from "./sidebar-theme"
import { StaffManager } from "./staff/StaffManager"
import { TodayBookings } from "./booking/TodayBookings"
import type {
  AdminBooking,
  AdminBookingSettings,
  AdminBranding,
  AdminBusinessHours,
  AdminClockSettings,
  AdminConversationSummary,
  AdminDisplaySettings,
  AdminInboxStats,
  AdminKioskSettings,
  AdminMessageSettings,
  AdminPlan,
  AdminQueueEntry,
  AdminQueueSettings,
  AdminService,
  AdminStaff,
  AdminStaffPermissions,
  AdminStaffShift,
  AdminTenantSettings,
} from "./types"

type Tab =
  | "today"
  | "queue"
  | "monitor"
  | "shishaCounter"
  | "shishaFloor"
  | "shishaSessions"
  | "shishaHistory"
  | "shishaFlavours"
  | "shishaHookahs"
  | "shishaStations"
  | "lounge"
  | "loungeDoor"
  | "loungeFloor"
  | "loungeReports"
  | "passportOverview"
  | "passportAccounts"
  | "passportRefunds"
  | "eventsList"
  | "eventsBoxOffice"
  | "eventsGate"
  | "vvipTables"
  | "vvipTabs"
  | "posTill"
  | "ordersBoard"
  | "ordersProducts"
  | "ordersCatalogue"
  | "inbox"
  | "staff"
  | "analytics"
  | "billing"
  | "settings"

/** Sidebar entry -> the Shisha page it opens. */
const SHISHA_TAB_SECTION: Partial<Record<Tab, ShishaSection>> = {
  shishaCounter: "counter",
  shishaFloor: "floor",
  shishaSessions: "sessions",
  shishaHistory: "history",
  shishaFlavours: "flavours",
  shishaHookahs: "devices",
  shishaStations: "stations",
}
const SECTION_SHISHA_TAB: Record<ShishaSection, Tab> = {
  counter: "shishaCounter",
  floor: "shishaFloor",
  sessions: "shishaSessions",
  history: "shishaHistory",
  flavours: "shishaFlavours",
  devices: "shishaHookahs",
  stations: "shishaStations",
}

/** Sidebar entry -> the Passport page it opens. */
const PASSPORT_TAB_SECTION: Partial<Record<Tab, PassportSection>> = {
  passportOverview: "overview",
  passportAccounts: "accounts",
  passportRefunds: "refunds",
}
const SECTION_PASSPORT_TAB: Record<PassportSection, Tab> = {
  overview: "passportOverview",
  accounts: "passportAccounts",
  refunds: "passportRefunds",
}

/** Sidebar entry -> the Events page it opens. */
const EVENTS_TAB_SECTION: Partial<Record<Tab, EventsSection>> = {
  eventsList: "events",
  eventsBoxOffice: "boxoffice",
  eventsGate: "gate",
}
const SECTION_EVENTS_TAB: Record<EventsSection, Tab> = {
  events: "eventsList",
  boxoffice: "eventsBoxOffice",
  gate: "eventsGate",
}

/** Sidebar entry -> the VVIP page it opens. */
const VVIP_TAB_SECTION: Partial<Record<Tab, VvipSection>> = {
  vvipTables: "tables",
  vvipTabs: "tabs",
}
const SECTION_VVIP_TAB: Record<VvipSection, Tab> = {
  tables: "vvipTables",
  tabs: "vvipTabs",
}

/** Sidebar entry -> the Order management page it opens. */
const ORDERS_TAB_SECTION: Partial<Record<Tab, OrdersSection>> = {
  ordersBoard: "board",
  ordersProducts: "products",
  ordersCatalogue: "catalogue",
}

const SIDEBAR_COLLAPSED = 65 // px
const SIDEBAR_EXPANDED = 240 // px
/** localStorage key: "1" when the owner chose to hide the sidebar (focus mode). */
const SIDEBAR_HIDDEN_KEY = "zozoq.admin.sidebarHidden"

// ============================================================================
// ICONS — small monoline set, kept local so the sidebar has no icon-library
// dependency. Purely decorative; visual fidelity to any particular icon set
// isn't the point.
// ============================================================================

function CalendarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
      <path d="M3.5 9.5h17" />
      <path d="M8 3v4M16 3v4" />
    </svg>
  )
}

function TicketIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 8.2A1.8 1.8 0 0 1 5.8 6.4h12.4A1.8 1.8 0 0 1 20 8.2v1.9a1.9 1.9 0 0 0 0 3.8v1.9a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 15.8v-1.9a1.9 1.9 0 0 0 0-3.8Z" />
      <path d="M12 7.3v1.1M12 11.5v1M12 15.6v1.1" />
    </svg>
  )
}

// The Inbox is the WhatsApp inbox, so it uses Font Awesome's own WhatsApp icon (the same one the
// Rands dashboard uses). Font Awesome's stylesheet is loaded in app/admin/layout.tsx.
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <span className={`flex items-center justify-center ${className ?? ""}`} aria-hidden="true">
      <i className="fa-brands fa-whatsapp text-[1.35rem] leading-none" />
    </span>
  )
}

function UsersIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="9" cy="8.2" r="3.1" />
      <path d="M3.3 20c0-3.4 2.6-6.1 5.7-6.1s5.7 2.7 5.7 6.1" />
      <circle cx="17.2" cy="8.4" r="2.5" />
      <path d="M15.6 14.3c2.4.5 4.2 2.9 4.2 5.7" />
    </svg>
  )
}

function GearIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" {...props}>
      <circle cx="12" cy="12" r="3.2" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <line key={deg} x1="12" y1="4.3" x2="12" y2="7" transform={`rotate(${deg} 12 12)`} />
      ))}
    </svg>
  )
}

function CreditCardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <path d="M6.5 14.5h4" />
    </svg>
  )
}

function ChartIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  )
}

function HookahIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9.5 3.5h5l-.8 3.2h-3.4z" />
      <path d="M12 6.7V12" />
      <path d="M8.2 12h7.6l1.3 7.3a1 1 0 0 1-1 1.2H7.9a1 1 0 0 1-1-1.2z" />
      <path d="M15.8 14c2.4.2 3.7 1.3 3.7 3" />
    </svg>
  )
}

function ShishaCounterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="3.5" width="16" height="6" rx="1.5" />
      <path d="M6 9.5V20h12V9.5" />
      <path d="M9.5 14h5" />
    </svg>
  )
}

function ShishaFloorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
      <path d="M9 7h6" />
      <path d="M9 11h6" />
      <path d="M11 18h2" />
    </svg>
  )
}

function ShishaSessionsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

function ShishaHistoryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6" />
    </svg>
  )
}

function ShishaFlavoursIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z" />
      <path d="M5 19c3-4 6-6.5 9-8" />
    </svg>
  )
}

function ShishaStationsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  )
}

function PassportOverviewIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v1.5" />
      <path d="M4 7.5V17a2 2 0 0 0 2 2h12.5a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H6.5A2.5 2.5 0 0 1 4 7.5Z" />
      <circle cx="16" cy="13.5" r="1.1" />
    </svg>
  )
}

function PassportAccountsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2" />
      <circle cx="12" cy="10" r="2.6" />
      <path d="M8 16.5c.6-1.7 2.1-2.6 4-2.6s3.4.9 4 2.6" />
    </svg>
  )
}

function PassportRefundsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 12a8 8 0 1 0 2.6-5.9" />
      <path d="M4 4.5v4h4" />
      <path d="M12 8.5v3.8l2.4 1.4" />
    </svg>
  )
}

function MonitorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="12.5" rx="2" />
      <path d="M8 20h8M12 16.5V20" />
      <path d="M6.5 11.5 9 9l2.5 2.5L15 8l2.5 2" />
    </svg>
  )
}

function EventsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
      <path d="m12 12.2.9 1.9 2.1.3-1.5 1.5.35 2.1L12 17l-1.85 1 .35-2.1L9 14.4l2.1-.3z" />
    </svg>
  )
}

function BoxOfficeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3.5 9.5 5 4.5h14l1.5 5" />
      <path d="M3.5 9.5a2.8 2.8 0 0 0 5.5 0 2.8 2.8 0 0 0 6 0 2.8 2.8 0 0 0 5.5 0" />
      <path d="M5 12.5V20h14v-7.5" />
      <path d="M10 20v-4.5h4V20" />
    </svg>
  )
}

function GateIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
      <path d="M8 12h8" />
    </svg>
  )
}

function LoungeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M5 11V9a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2" />
      <path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <path d="M6 18v2M18 18v2" />
    </svg>
  )
}

function VvipTablesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="m4.5 8.5 2.8 2.9L12 6l4.7 5.4 2.8-2.9-1.2 8.5H5.7z" />
      <path d="M6 20.5h12" />
    </svg>
  )
}

function OrdersBoardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M5 7h14l-1.2 11.5a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9z" />
      <path d="M9 7a3 3 0 0 1 6 0" />
    </svg>
  )
}

function OrdersProductsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 3.5 20 7.8v8.4L12 20.5 4 16.2V7.8z" />
      <path d="M4 7.8 12 12l8-4.2M12 12v8.5" />
    </svg>
  )
}

function OrdersCatalogueIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  )
}

function VvipTabsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M6 3.5h12v17l-2.2-1.5-1.9 1.5-1.9-1.5-1.9 1.5-1.9-1.5L6 20.5z" />
      <path d="M9 8.5h6M9 12h6M9 15.5h3.5" />
    </svg>
  )
}

function PanelLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  )
}

function ChevronIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

const TABS: Array<{ id: Tab; label: string; icon: (props: SVGProps<SVGSVGElement>) => JSX.Element }> = [
  { id: "today", label: "Appointments", icon: CalendarIcon },
  { id: "queue", label: "Live Queue", icon: TicketIcon },
  { id: "monitor", label: "Monitor", icon: MonitorIcon },
  { id: "shishaCounter", label: "Counter", icon: ShishaCounterIcon },
  { id: "shishaFloor", label: "Floor POS", icon: ShishaFloorIcon },
  { id: "shishaSessions", label: "Sessions", icon: ShishaSessionsIcon },
  { id: "shishaHistory", label: "History & close-out", icon: ShishaHistoryIcon },
  { id: "shishaFlavours", label: "Flavours", icon: ShishaFlavoursIcon },
  { id: "shishaHookahs", label: "Hookahs", icon: HookahIcon },
  { id: "shishaStations", label: "Stations", icon: ShishaStationsIcon },
  { id: "lounge", label: "Members", icon: LoungeIcon },
  { id: "loungeDoor", label: "Door", icon: LoungeIcon },
  { id: "loungeFloor", label: "Floor", icon: LoungeIcon },
  { id: "loungeReports", label: "Reports", icon: LoungeIcon },
  { id: "passportOverview", label: "Wallet overview", icon: PassportOverviewIcon },
  { id: "passportAccounts", label: "Customer accounts", icon: PassportAccountsIcon },
  { id: "passportRefunds", label: "Refunds", icon: PassportRefundsIcon },
  { id: "eventsList", label: "Event management", icon: EventsIcon },
  { id: "eventsBoxOffice", label: "Box office", icon: BoxOfficeIcon },
  { id: "eventsGate", label: "Gate scanner", icon: GateIcon },
  { id: "vvipTables", label: "Tables", icon: VvipTablesIcon },
  { id: "vvipTabs", label: "Table tabs", icon: VvipTabsIcon },
  { id: "posTill", label: "Till", icon: OrdersBoardIcon },
  { id: "ordersBoard", label: "Orders", icon: OrdersBoardIcon },
  { id: "ordersProducts", label: "Products", icon: OrdersProductsIcon },
  { id: "ordersCatalogue", label: "Categories & vendors", icon: OrdersCatalogueIcon },
  { id: "inbox", label: "Inbox", icon: WhatsAppIcon },
  { id: "staff", label: "Workforce", icon: UsersIcon },
  { id: "analytics", label: "Analytics", icon: ChartIcon },
  { id: "billing", label: "Billing & Plans", icon: CreditCardIcon },
  { id: "settings", label: "Settings", icon: GearIcon },
]

// Sidebar sections, in the same spirit as Rands: day-to-day work, then analytics on its own, then system.
const NAV_GROUPS: Array<{ label: string; ids: Tab[] }> = [
  { label: "Control Centre", ids: ["today", "queue", "monitor", "inbox"] },
  // Shown only while Shisha is switched on. Flavours, stations and hookahs are tabs in Settings > Shisha settings.
  { label: "Shisha", ids: ["shishaCounter", "shishaFloor", "shishaSessions", "shishaHistory"] },
  // Shown only while Lounge is switched on (and the caller has lounge.view).
  { label: "Lounge", ids: ["loungeFloor", "loungeDoor", "loungeReports", "lounge"] },
  // Events needs the wallet (module_requires), so wherever Events is on the Customer accounts group is there too, but they
  // are two groups. Each entry shows only if its own module is on and the caller holds the matching permission.
  // The VVIP pages have their own switch (needs Events).
  { label: "Events", ids: ["eventsList", "eventsBoxOffice", "eventsGate", "vvipTables", "vvipTabs"] },
  // The "Passport" wallet. A shop can have the wallet without Events.
  { label: "Customer accounts", ids: ["passportOverview", "passportAccounts", "passportRefunds"] },
  // Shown only while Order management is switched on (and the caller has orders.view).
  { label: "Order management", ids: ["posTill", "ordersBoard", "ordersProducts", "ordersCatalogue"] },
  { label: "Analytics", ids: ["analytics"] },
  { label: "System", ids: ["staff", "billing", "settings"] },
]

export function AdminView({
  initialBookings,
  initialQueue,
  timezone,
  initialServices,
  initialStaff,
  initialActiveShifts,
  staffPermissions,
  bookingEnabled,
  queueEnabled,
  tenantMonitorEnabled = false,
  shishaEnabled,
  shiftsEnabled,
  eventsEnabled,
  eventsPermissions,
  vvipEnabled,
  vvipPermissions,
  ordersEnabled,
  posEnabled = false,
  ordersPermissions,
  loungeEnabled,
  loungePermissions,
  initialOrdersData,
  initialOrdersError,
  whatsappEnabled,
  staffEnabled,
  settingsModules,
  initialConversations,
  initialInboxStats,
  initialPlan,
  tenantSlug,
  tenantName,
  initialTenantSettings,
  initialBranding,
  initialKioskEnabled,
  initialKioskSettings,
  initialDisplaySettings,
  initialClockSettings,
  initialBookingSettings,
  initialQueueSettings,
  initialMessageSettings,
  voiceNotesSlot,
  initialBusinessHours,
}: {
  initialBookings: AdminBooking[]
  initialQueue: AdminQueueEntry[]
  timezone: string
  initialServices: AdminService[]
  initialStaff: AdminStaff[]
  initialActiveShifts: AdminStaffShift[]
  staffPermissions: AdminStaffPermissions
  /** Shisha is switched on for the tenant AND the caller has shisha.view (computed in page.tsx). */
  /** Booking / Queue / Shisha / Shifts are per-shop switches (tenant_modules). page.tsx
   *  fails closed and also skips the data load for a product that's off. */
  bookingEnabled: boolean
  queueEnabled: boolean
  /** At least one module this shop runs has a monitor section the caller may see (see page.tsx). */
  tenantMonitorEnabled?: boolean
  shishaEnabled: boolean
  /** Shifts module on the tenant's plan AND the caller has shifts.view (computed in page.tsx). */
  shiftsEnabled: boolean
  /** The Events module is switched on for the shop (tenant_modules). page.tsx also zeroes
   *  eventsPermissions when it is off, so both are safe to trust for showing tabs. */
  eventsEnabled: boolean
  eventsPermissions: EventsPermissions
  /** The VVIP module is effectively on for the shop: its own switch AND Events AND Passport (module_requires,
   *  resolved in page.tsx). page.tsx also zeroes vvipPermissions when it is off. */
  vvipEnabled: boolean
  vvipPermissions: VvipPermissions
  /** The Orders module is switched on for the shop AND tenant_modules says so (page.tsx zeroes ordersPermissions when off). */
  ordersEnabled: boolean
  /** POS is on: Products and Stock take open even without Order management. */
  posEnabled?: boolean
  ordersPermissions: OrdersPermissions
  /** The Lounge module is effectively on for the shop (page.tsx zeroes loungePermissions when off). */
  loungeEnabled: boolean
  loungePermissions: LoungePermissions
  /** Null when the module is off, the caller lacks orders.view, or the load failed (then initialOrdersError says why). */
  initialOrdersData: OrdersData | null
  initialOrdersError: string | null
  whatsappEnabled: boolean
  /** Staff Management is its own product. Shown when it is switched on, or when the shop runs
   *  Booking, Queue, Shisha, Shifts or Payroll (those include staff). Computed in page.tsx. */
  staffEnabled: boolean
  /** Module state from the database resolver (page.tsx). Drives which Settings pages appear. */
  settingsModules?: ModuleFlags
  initialConversations: AdminConversationSummary[]
  initialInboxStats: AdminInboxStats
  initialPlan: AdminPlan
  tenantSlug: string
  /** tenants.name — shown in the header/sidebar until a display name is set in Private Label. */
  tenantName: string
  initialTenantSettings: AdminTenantSettings | null
  initialBranding: AdminBranding
  initialKioskEnabled: boolean
  initialKioskSettings: AdminKioskSettings | null
  initialDisplaySettings: AdminDisplaySettings | null
  initialClockSettings: AdminClockSettings | null
  initialBookingSettings: AdminBookingSettings | null
  initialQueueSettings: AdminQueueSettings | null
  initialMessageSettings: AdminMessageSettings | null
  /** Server-rendered voice notes switch (page.tsx), shown in Settings > AI. */
  voiceNotesSlot?: ReactNode
  initialBusinessHours: AdminBusinessHours | null
}) {
  // Which tabs this shop + caller can see. Booking and Queue are optional
  // products. Analytics, Billing and Settings stay available.
  // (Services now lives in Settings > Customer Journey, next to Kiosk and Display.
  //  Customers now lives on the Inbox page, next to Analytics; WhatsApp settings moved to Settings.)
  const hasBookingOrQueue = bookingEnabled || queueEnabled
  // Every module talks to its customers over WhatsApp (the tenant customer interface), so the
  // Inbox is available as soon as ANY module is on: Booking, Queue, Shisha, Staff (which also
  // covers Shifts and Payroll, see staffEnabled in page.tsx), Passport/wallet, or Events (which
  // needs Passport). All of these are the effective, parent-checked states from page.tsx.
  const hasAnyModule =
    hasBookingOrQueue || shishaEnabled || loungeEnabled || eventsEnabled || ordersEnabled || staffEnabled || settingsModules?.on.wallet === true
  // Add-ons that sit under a product (platform admin > Modules). Each is effective only while its product is on too
  // (module_requires), so these are safe to trust. Missing flags = off (fails closed).
  const addonOn = (key: string) => settingsModules?.on[key] === true
  // The product list is shared: Order management sells from it online, POS sells from it at the counter.
  const catalogueEnabled = ordersEnabled || posEnabled
  const retailOnly = posEnabled && !ordersEnabled
  const stockTakeEnabled = catalogueEnabled && addonOn("stock_take")
  const barcodeEnabled = ordersEnabled && addonOn("barcode_labels")
  const boxOfficeEnabled = eventsEnabled && addonOn("box_office")
  const shishaPosEnabled = shishaEnabled && addonOn("shisha_pos")
  const isTabVisible = (id: Tab): boolean => {
    switch (id) {
      case "today":
        return bookingEnabled
      case "queue":
        return queueEnabled
      case "settings":
        return staffPermissions.settingsManage
      // Monitor: shown when at least one module the shop runs has a monitor this caller may see.
      // page.tsx works that out from the same module + permission rules; loadMonitor() re-checks every
      // section server-side, so this flag only decides whether the tab exists.
      case "monitor":
        return tenantMonitorEnabled
      // Module switched on + shisha.view. The actions re-check both server-side.
      case "shishaSessions":
      case "shishaHistory":
        return shishaEnabled && staffPermissions.shishaView
      // Moved into Settings > Shisha settings.
      case "shishaFlavours":
      case "shishaHookahs":
      case "shishaStations":
        return false
      // The counter (which also holds the customer request queue) is for staff who run sessions.
      case "shishaCounter":
        return shishaEnabled && staffPermissions.shishaView && staffPermissions.shishaOperate
      // Mobile POS for floor staff: Shisha + its mobile POS add-on + the same permissions as the counter.
      // The actions re-check the add-on server-side.
      case "shishaFloor":
        return shishaPosEnabled && staffPermissions.shishaView && staffPermissions.shishaOperate
      // Lounge: module on + lounge.view. Every action re-checks module and permission server-side.
      case "lounge":
        return loungeEnabled && loungePermissions.view
      case "loungeDoor":
      case "loungeFloor":
        return loungeEnabled && (loungePermissions.operate || loungePermissions.manage)
      // Reports show money, so they need lounge.manage (the action re-checks it).
      case "loungeReports":
        return loungeEnabled && loungePermissions.manage
      // Events: module on + the permission for that page. Every action re-checks both server-side.
      case "eventsList":
        return eventsEnabled && eventsPermissions.eventsView
      case "eventsBoxOffice":
        return boxOfficeEnabled && eventsPermissions.eventsView && eventsPermissions.ticketsIssue
      case "eventsGate":
        return eventsEnabled && eventsPermissions.eventsView && eventsPermissions.ticketsScan
      // VVIP: its own module switch (which needs Events, which needs Passport) + vvip.view +
      // events.view. The actions re-check all of it server-side.
      case "vvipTables":
      case "vvipTabs":
        return vvipEnabled && vvipPermissions.view && eventsPermissions.eventsView
      // Order management: module on + orders.view. The actions re-check both server-side, and
      // add orders.operate / orders.manage for anything that changes data.
      // Till: POS on + permission to sell. Its actions re-check both.
      case "posTill":
        return posEnabled && (ordersPermissions.operate || ordersPermissions.manage)
      case "ordersBoard":
        return ordersEnabled && ordersPermissions.view
      case "ordersProducts":
      case "ordersCatalogue":
        return catalogueEnabled && ordersPermissions.view
      // Passport: module switched on + wallet.view (page.tsx zeroes the permissions when it is off).
      // The actions re-check both server-side.
      case "passportOverview":
      case "passportAccounts":
      case "passportRefunds":
        return staffPermissions.walletView
      // Analytics has its own permission key (analytics.view). The server
      // action in app/admin/analytics/actions.ts re-checks it.
      case "analytics":
        return staffPermissions.analyticsView
      // Billing is owner-only (settings.manage is the closest owner-only key).
      case "billing":
        return staffPermissions.settingsManage
      // Inbox (WhatsApp, with Customers inside) holds phone numbers: owner-only,
      // and for any shop running at least one module (see hasAnyModule above).
      case "inbox":
        return staffPermissions.settingsManage && hasAnyModule
      case "staff":
        return staffEnabled
      default:
        return true
    }
  }
  // Land on the first MODULE page the shop actually has (Appointments, Queue, Shisha Counter, Lounge, Events, Orders ...),
  // in sidebar order. Monitor and Inbox are cross-module tools, not modules, so they are only a fallback. Analytics and
  // System come last of all.
  const [tab, setTab] = useState<Tab>(() => {
    const NOT_LANDING: Tab[] = ["monitor", "inbox"]
    const moduleIds = NAV_GROUPS.filter((g) => g.label !== "Control Centre" && g.label !== "Analytics" && g.label !== "System").flatMap((g) => g.ids)
    const order: Tab[] = [
      ...NAV_GROUPS[0].ids.filter((id) => !NOT_LANDING.includes(id)), // Appointments, Live Queue
      ...moduleIds,
      ...NOT_LANDING,
      ...TABS.map((t) => t.id),
    ]
    return order.find((id) => isTabVisible(id)) ?? "staff"
  })

  // Queue settings are edited from two places (Live Queue > Queue rules, and
  // Settings > Kiosk > Services). Held here so each always opens with what the
  // other last saved. Null unless the caller has settings.manage.
  const [queueSettings, setQueueSettings] = useState(initialQueueSettings)
  // Which Settings page to open on, set by a shortcut from another area (the Events page's gear).
  // Cleared as soon as Settings is left, so opening Settings from the sidebar starts at Shop details.
  const [settingsStart, setSettingsStart] = useState<SettingsSubTab | null>(null)
  // Where the "Getting started" checklists on Appointments and Live Queue send people. Buttons are left
  // out for anyone who can't open the target page.
  const gettingStartedNav: GettingStartedNav = {
    openSettings: staffPermissions.settingsManage
      ? (page) => {
          setSettingsStart(page)
          setTab("settings")
        }
      : undefined,
    openStaff: staffEnabled && staffPermissions.staffView ? () => setTab("staff") : undefined,
    whatsappEnabled,
  }
  const [shishaStartTab, setShishaStartTab] = useState<"flavours" | "stations" | "devices" | undefined>(undefined)
  useEffect(() => {
    if (tab !== "settings") {
      setSettingsStart(null)
      setShishaStartTab(undefined)
    }
  }, [tab])

  // Booking rules live on the Appointments tab now (Booking rules overlay).
  // Null unless the caller has settings.manage.
  const [bookingSettings, setBookingSettings] = useState(initialBookingSettings)
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  // Hide mode (full-screen work area): the sidebar slides out of view and the page uses the whole
  // width. A small arrow on the left edge (or Ctrl/Cmd + \\) brings it back as an overlay that
  // closes again when the mouse leaves, a page is picked, or Esc is pressed. Remembered per browser.
  const [sidebarHidden, setSidebarHiddenState] = useState(false)
  const [peek, setPeek] = useState(false)
  const expanded = hovered || pinned || (sidebarHidden && peek)
  const sidebarOut = sidebarHidden && !peek

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1") setSidebarHiddenState(true)
    } catch {
      // Storage can be blocked (private mode); hide mode just won't be remembered.
    }
  }, [])

  const setSidebarHidden = (hide: boolean) => {
    setSidebarHiddenState(hide)
    setPeek(false)
    setHovered(false)
    try {
      window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, hide ? "1" : "0")
    } catch {
      // not remembered, still works for this visit
    }
  }

  // Picking a page closes the overlay.
  useEffect(() => {
    setPeek(false)
  }, [tab])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault()
        setSidebarHidden(!sidebarHidden)
      } else if (e.key === "Escape" && sidebarHidden && peek) {
        setPeek(false)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setSidebarHidden only uses stable setters
  }, [sidebarHidden, peek])

  // Services/Settings tabs are hidden from a caller without the matching
  // permission — this mirrors, but does not replace, the data-layer fix
  // in page.tsx: initialServices is already [] and the settings fields
  // are already null for such a caller, so this only controls whether
  // the (now-empty/inapplicable) tab is shown at all.
  // A POS-only shop has no vendors or online orders, so the sidebar says what it really has.
  const tabs = retailOnly ? TABS.map((t) => (t.id === "ordersCatalogue" ? { ...t, label: "Categories" } : t)) : TABS
  const visibleTabs = tabs.filter((t) => isTabVisible(t.id))
  const shishaSection = SHISHA_TAB_SECTION[tab] ?? null
  const passportSection = PASSPORT_TAB_SECTION[tab] ?? null
  const eventsSection = EVENTS_TAB_SECTION[tab] ?? null
  const vvipSection = VVIP_TAB_SECTION[tab] ?? null
  const ordersSection = ORDERS_TAB_SECTION[tab] ?? null
  // Order settings and vendors are shared by Order management (Products, Categories & vendors) and
  // Settings > Order settings, so they live here and both read/write the same copy.
  const [ordersSettings, setOrdersSettings] = useState<AdminOrderSettings | null>(initialOrdersData?.settings ?? null)
  const [ordersVendors, setOrdersVendors] = useState<AdminOrderVendor[]>(initialOrdersData?.vendors ?? [])
  // Control Centre is always first; the other groups follow in NAV_GROUPS order.
  const navGroups = retailOnly
    ? NAV_GROUPS.map((g) => (g.label === "Order management" ? { ...g, label: "Retail" } : g))
    : NAV_GROUPS

  // Branding is lifted into state (seeded from the server-fetched
  // initialBranding) so the sidebar badge and header logo update the
  // moment SettingsManager's Private Label panel saves a new name or
  // logo — not just after a full page reload. SettingsManager calls
  // onBrandingChange with a partial patch after each successful save.
  const [branding, setBranding] = useState({
    displayName: initialBranding.displayName,
    logoUrl: initialBranding.logoUrl,
    sidebarColor: initialBranding.sidebarColor ?? null,
    sidebarTextColor: initialBranding.sidebarTextColor ?? null,
    accentColor: initialBranding.accentColor ?? null,
    adminTheme: (initialBranding.adminTheme === "dark" ? "dark" : "cream") as "cream" | "dark",
  })

  // Pop-ups (drawers, dialogs) can render outside this component's tree, so the dark look is also
  // flagged on <body>. The server layout sets it on first paint; this keeps it in step after a Save.
  useEffect(() => {
    if (branding.adminTheme === "dark") document.body.setAttribute("data-admin-theme", "dark")
    else document.body.removeAttribute("data-admin-theme")
    return () => document.body.removeAttribute("data-admin-theme")
  }, [branding.adminTheme])

  const [themeSaving, startThemeSave] = useTransition()
  const [themeError, setThemeError] = useState<string | null>(null)
  function changeTheme(next: "cream" | "dark") {
    const previous = branding.adminTheme
    setThemeError(null)
    setBranding((b) => ({ ...b, adminTheme: next })) // switch at once, undo if the save fails
    startThemeSave(async () => {
      const result = await updateAdminTheme(next).catch(() => ({ success: false as const, error: "No connection." }))
      if (!result.success) {
        setBranding((b) => ({ ...b, adminTheme: previous }))
        setThemeError(result.error)
      }
    })
  }

  function handleBrandingChange(
    patch: Partial<{
      displayName: string | null
      logoUrl: string | null
      sidebarColor: string | null
      sidebarTextColor: string | null
      accentColor: string | null
      adminTheme: "cream" | "dark"
    }>,
  ) {
    setBranding((prev) => ({ ...prev, ...patch }))
  }

  // Tenant's own sidebar colours, or null for the built-in look. When null every
  // class below is the original admin-* token class, so nothing changes visually.
  const sidebarVars = sidebarStyleVars(branding)
  const custom = sidebarVars !== null
  const SB = custom
    ? {
        bg: "bg-[var(--sb-bg)]",
        line: "border-[color:var(--sb-line)]",
        text: "text-[color:var(--sb-text)]",
        badge: "bg-[var(--sb-accent)] text-[color:var(--sb-on-accent)]",
        // Matches the Rands admin sidebar: see-through tint, thin border, accent-coloured text + icon,
        // and a small glowing bar on the left edge (not a solid fill).
        navActive:
          "relative border-[color-mix(in_srgb,var(--sb-accent)_25%,transparent)] bg-[color-mix(in_srgb,var(--sb-accent)_12%,transparent)] text-[color-mix(in_srgb,var(--sb-accent)_75%,white)] before:absolute before:left-0 before:top-[20%] before:bottom-[20%] before:w-0.5 before:rounded-full before:bg-[var(--sb-accent)] before:shadow-[0_0_8px_var(--sb-accent)]",
        navActiveIcon: "",
        navIdle:
          "text-[color:var(--sb-text-muted)] hover:bg-[var(--sb-hover)] hover:text-[color:var(--sb-text)]",
      }
    : {
        bg: "bg-admin-sidebar",
        line: "border-admin-on-sidebar/10",
        text: "text-admin-on-sidebar",
        badge: "bg-admin-accent text-admin-on-accent",
        // Matches the Rands admin sidebar: see-through tint, thin border, red text + icon,
        // and a small glowing bar on the left edge (not a solid fill).
        navActive:
          "relative border-admin-accent/25 bg-admin-accent/[0.08] font-medium text-admin-nav-active before:absolute before:left-0 before:top-[20%] before:bottom-[20%] before:w-0.5 before:rounded-full before:bg-admin-accent [[data-admin-theme=dark]_&]:bg-admin-accent/[0.12] [[data-admin-theme=dark]_&]:before:shadow-[0_0_8px_var(--color-admin-accent)]",
        navActiveIcon: "",
        navIdle: "text-admin-on-sidebar/60 hover:bg-admin-on-sidebar/[0.07] hover:text-admin-on-sidebar",
      }

  // Display name from Private Label wins; otherwise the shop's own name.
  const brandName = branding.displayName?.trim() || tenantName?.trim() || "Shop admin"
  const brandInitial = brandName.charAt(0).toUpperCase() || "S"

  // The shop's dashboard colours are set on the whole page (not only the sidebar) so settings
  // buttons, toggles and highlights can use them too. Everything that reads var(--sb-bg, ...) falls
  // back to the standard maroon when no custom colours are switched on.
  return (
    <div
      style={{ ...(sidebarVars ?? {}) }}
      // Lets components/admin/brand.ts switch to the tenant's own colours.
      data-brand={custom ? "custom" : "default"}
      data-admin-theme={branding.adminTheme === "dark" ? "dark" : "cream"}
      className="group/admin min-h-screen bg-admin-body text-admin-text"
    >
      {/* ================= SIDEBAR ================= */}
      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false)
          if (sidebarHidden) setPeek(false)
        }}
        onFocus={() => {
          setHovered(true)
          // Tabbing into a hidden sidebar brings it into view.
          if (sidebarHidden) setPeek(true)
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setHovered(false)
            if (sidebarHidden) setPeek(false)
          }
        }}
        style={{ width: expanded ? SIDEBAR_EXPANDED : SIDEBAR_COLLAPSED, ...(sidebarVars ?? {}) }}
        className={`fixed inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-admin-border ${SB.bg} transition-[width,transform] duration-200 ease-out ${
          expanded ? "shadow-2xl" : ""
        } ${sidebarOut ? "-translate-x-full" : "translate-x-0"}`}
      >
        {/* Dark theme only: the thin glowing line down the sidebar's left edge (as in Rands).
            Fades in while the sidebar is open, in the shop's accent colour when one is set. */}
        {branding.adminTheme === "dark" && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-[20%] left-0 top-[20%] w-0.5 bg-[linear-gradient(180deg,transparent,var(--sb-accent,var(--color-admin-accent))_50%,transparent)] transition-opacity duration-200 ease-out ${
              expanded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {/* Brand */}
        <div className={`flex h-16 shrink-0 items-center gap-3 border-b ${SB.line} px-4`}>
          {branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external Storage URL, not a static/local asset
            <img
              src={branding.logoUrl}
              alt=""
              className="h-9 w-9 shrink-0 rounded-full border border-admin-border bg-white object-cover"
            />
          ) : (
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${SB.badge} font-[family-name:var(--font-admin-serif)] text-base`}>
              {brandInitial}
            </span>
          )}
          <span
            className={`truncate font-[family-name:var(--font-admin-serif)] text-base ${SB.text} transition-opacity duration-150 ${
              expanded ? "opacity-100 delay-100" : "opacity-0"
            }`}
          >
            {brandName}
          </span>
        </div>

        {/* Nav */}
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
          {navGroups.map((group, gi) => {
            const items = group.ids
              .map((id) => visibleTabs.find((t) => t.id === id))
              .filter((t): t is (typeof TABS)[number] => !!t)
            if (items.length === 0) return null
            return (
              <div key={group.label} className="flex flex-col gap-1">
                {gi > 0 && <div className={`mx-1 my-2 border-t ${SB.line}`} />}
                {/* Collapsed: a small dot over the icons. Expanded: the section name. */}
                <div className="relative h-5 px-3">
                  <span
                    aria-hidden="true"
                    className={`absolute left-[22px] top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current opacity-30 transition-opacity duration-150 ${SB.text} ${
                      expanded ? "!opacity-0" : ""
                    }`}
                  />
                  <p
                    className={`whitespace-nowrap text-[0.65rem] font-bold uppercase tracking-[0.1em] opacity-0 transition-opacity duration-150 ${SB.text} ${
                      expanded ? "!opacity-50 delay-100" : ""
                    }`}
                  >
                    {group.label}
                  </p>
                </div>
                {items.map((t) => {
                  const Icon = t.icon
                  const active = tab === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      aria-current={active ? "page" : undefined}
                      title={t.label}
                      className={`flex items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 text-sm transition-colors ${
                        active ? SB.navActive : SB.navIdle
                      }`}
                    >
                      <Icon className={`h-5 w-5 shrink-0 ${active ? SB.navActiveIcon : ""}`} />
                      <span
                        className={`whitespace-nowrap transition-opacity duration-150 ${
                          expanded ? "opacity-100 delay-100" : "opacity-0"
                        }`}
                      >
                        {t.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </nav>

        {/* Account section — sign out */}
        <div className={`border-t ${SB.line} px-3 py-3`}>
          <LogoutButton expanded={expanded} />
        </div>

        {/* Pin toggle — lets touch users (no hover) keep it open, and keyboard/mouse users lock it */}
        <div className={`border-t ${SB.line} px-3 py-3`}>
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            aria-pressed={pinned}
            aria-label={pinned ? "Collapse sidebar" : "Keep sidebar expanded"}
            title={pinned ? "Collapse sidebar" : "Keep sidebar expanded"}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 transition-colors ${SB.navIdle}`}
          >
            <ChevronIcon className={`h-5 w-5 shrink-0 transition-transform duration-200 ${pinned ? "rotate-180" : ""}`} />
            <span
              className={`whitespace-nowrap text-sm transition-opacity duration-150 ${
                expanded ? "opacity-100 delay-100" : "opacity-0"
              }`}
            >
              {pinned ? "Collapse" : "Keep open"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarHidden(!sidebarHidden)}
            aria-pressed={sidebarHidden}
            title={sidebarHidden ? "Always show the sidebar (Ctrl+\\)" : "Hide the sidebar for more room (Ctrl+\\)"}
            className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 transition-colors ${SB.navIdle}`}
          >
            <PanelLeftIcon className="h-5 w-5 shrink-0" />
            <span
              className={`whitespace-nowrap text-sm transition-opacity duration-150 ${
                expanded ? "opacity-100 delay-100" : "opacity-0"
              }`}
            >
              {sidebarHidden ? "Always show" : "Hide sidebar"}
            </span>
          </button>
        </div>
      </aside>

      {/* Edge arrow: only while the sidebar is hidden. Hover or tap to bring it back. */}
      {sidebarOut && (
        <button
          type="button"
          onClick={() => setPeek(true)}
          onMouseEnter={() => setPeek(true)}
          aria-label="Show sidebar"
          title="Show sidebar (Ctrl+\\)"
          style={sidebarVars ?? undefined}
          className={`fixed left-0 top-1/2 z-30 flex h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 ${SB.line} ${SB.bg} ${SB.text} opacity-70 shadow-md transition-opacity hover:opacity-100`}
        >
          <ChevronIcon className="h-4 w-4" />
        </button>
      )}

      {/* ================= CONTENT ================= */}
      <div
        style={{ paddingLeft: sidebarHidden ? 0 : SIDEBAR_COLLAPSED }}
        className="transition-[padding] duration-200 ease-out motion-reduce:transition-none"
      >
        {/* Inbox is full-screen and has its own header, so the page header is hidden there. */}
        <header className={`flex items-center gap-3 px-6 pb-3 pt-6 ${tab === "inbox" ? "hidden" : ""}`}>
          {/* The shop's logo and name live in the sidebar, so they are not repeated here. The header
              names the page; the small line above it says which section it belongs to. When the
              sidebar is hidden (focus mode) the logo and shop name move up here so the brand is still
              visible, and go away again when the sidebar comes back. */}
          {sidebarOut &&
            (branding.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- external Storage URL, not a static/local asset
              <img
                src={branding.logoUrl}
                alt=""
                className="h-10 w-10 shrink-0 rounded-lg border border-admin-border bg-card object-contain"
              />
            ) : (
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${SB.badge} font-[family-name:var(--font-admin-serif)] text-lg`}
              >
                {brandInitial}
              </span>
            ))}
          <div>
            {(() => {
              const group = navGroups.find((g) => g.ids.includes(tab))
              const section = group ? group.label : ""
              const eyebrow = [sidebarOut ? brandName : "", section].filter(Boolean).join(" · ")
              return eyebrow ? (
                <p className="text-xs font-medium uppercase tracking-[0.08em] text-stone-500">{eyebrow}</p>
              ) : null
            })()}
            <h1 className="mt-1 font-[family-name:var(--font-admin-serif)] text-2xl tracking-tight text-stone-900">
              {tabs.find((t) => t.id === tab)?.label ?? brandName}
            </h1>
          </div>
          {staffPermissions.settingsManage && (
            <AdminThemeToggle theme={branding.adminTheme} disabled={themeSaving} onChange={changeTheme} />
          )}
        </header>

        {themeError && (
          <p role="alert" className="px-6 pb-2 text-right text-sm text-danger">
            Couldn&apos;t save the dashboard colours. {themeError}
          </p>
        )}

        <main className={tab === "inbox" ? "" : "px-6 pb-24 pt-2"}>
          {tab === "today" && bookingEnabled && staffPermissions.settingsManage && <BookingGettingStarted nav={gettingStartedNav} />}
          {tab === "today" && bookingEnabled && (
            <TodayBookings
              initialBookings={initialBookings}
              timezone={timezone}
              bookingSettings={staffPermissions.settingsManage ? bookingSettings : null}
              onBookingSettingsSaved={setBookingSettings}
              queueEnabled={queueEnabled}
            />
          )}
          {tab === "monitor" && isTabVisible("monitor") && <MonitorView />}
          {tab === "queue" && queueEnabled && staffPermissions.settingsManage && <QueueGettingStarted nav={gettingStartedNav} />}
          {tab === "queue" && queueEnabled && (
            <QueueManager
              initialQueue={initialQueue}
              timezone={timezone}
              queueSettings={staffPermissions.settingsManage ? queueSettings : null}
              onQueueSettingsSaved={setQueueSettings}
            />
          )}
          {/* One Shisha page for all five sidebar entries, so moving between them keeps the live data
              (no reload). The sidebar entry decides which page it shows. */}
          {shishaSection && isTabVisible(tab) && (
            <ShishaManager
              timezone={timezone}
              canOperate={staffPermissions.shishaOperate}
              canManage={staffPermissions.shishaManage}
              posEnabled={shishaPosEnabled}
              section={shishaSection}
              // Falls back to the Counter if an older ShishaManager still asks for the removed Requests page.
              onSectionChange={(next) => {
                if (next === "flavours" || next === "stations" || next === "devices") {
                  if (!staffPermissions.settingsManage) return
                  setShishaStartTab(next)
                  setSettingsStart("shisha")
                  setTab("settings")
                  return
                }
                setTab(SECTION_SHISHA_TAB[next] ?? "shishaCounter")
              }}
              onOpenSettings={
                staffPermissions.settingsManage
                  ? (page) => {
                      setSettingsStart(page)
                      setTab("settings")
                    }
                  : undefined
              }
            />
          )}
          {/* Lounge: one page (members + plans) that loads its own data. */}
          {tab === "lounge" && isTabVisible("lounge") && (
            <LoungeManager
              permissions={loungePermissions}
              timezone={timezone}
              currency={initialTenantSettings?.currency ?? "ZAR"}
            />
          )}
          {tab === "loungeDoor" && isTabVisible(tab) && <LoungeDoor permissions={loungePermissions} timezone={timezone} />}
          {tab === "loungeFloor" && isTabVisible(tab) && (
            <LoungeFloor permissions={loungePermissions} currency={initialTenantSettings?.currency ?? "ZAR"} />
          )}
          {tab === "loungeReports" && isTabVisible(tab) && <LoungeReports timezone={timezone} currency={initialTenantSettings?.currency ?? "ZAR"} />}
          {/* One Customer accounts page for the three sidebar entries, same idea as Shisha above. */}
          {passportSection && isTabVisible(tab) && (
            <PassportManager
              timezone={timezone}
              canOperate={staffPermissions.walletOperate || staffPermissions.walletManage}
              canManage={staffPermissions.walletManage}
              section={passportSection}
              onSectionChange={(next) => setTab(SECTION_PASSPORT_TAB[next])}
            />
          )}
          {/* One Events page for the three sidebar entries, so the event list stays loaded
              while moving between Events, Box office and Gate (same idea as Shisha/Passport). */}
          {eventsSection && isTabVisible(tab) && (
            <EventsManager
              section={eventsSection}
              onSectionChange={(next) => setTab(SECTION_EVENTS_TAB[next])}
              permissions={eventsPermissions}
              boxOfficeEnabled={boxOfficeEnabled}
              onOpenSettings={
                staffPermissions.settingsManage
                  ? () => {
                      setSettingsStart("events")
                      setTab("settings")
                    }
                  : undefined
              }
              timezone={timezone}
              currency={initialTenantSettings?.currency ?? "ZAR"}
              // Passport pays for tickets only when it is on (page.tsx zeroes walletView when off)
              // and this person is allowed to charge one.
              canChargePassport={
                staffPermissions.walletView && (staffPermissions.walletOperate || staffPermissions.walletManage)
              }
            />
          )}
          {/* One VVIP page for both sidebar entries, so packages and bookings stay loaded while moving
              between VVIP tables and VVIP tabs (same idea as Events above). */}
          {vvipSection && isTabVisible(tab) && (
            <VvipManager
              section={vvipSection}
              onSectionChange={(next) => setTab(SECTION_VVIP_TAB[next])}
              permissions={vvipPermissions}
              timezone={timezone}
              currency={initialTenantSettings?.currency ?? "ZAR"}
              canChargePassport={
                staffPermissions.walletView && (staffPermissions.walletOperate || staffPermissions.walletManage)
              }
            />
          )}
          {/* One Order management page for the four sidebar entries, so orders, products and the catalogue
              stay loaded while moving between them (same idea as Shisha/Events above). */}
          {tab === "posTill" && isTabVisible(tab) && (
            <TillPanel shopName={brandName} currency={initialTenantSettings?.currency ?? "ZAR"} timezone={timezone} canVoid={ordersPermissions.manage} />
          )}
          {ordersSection && isTabVisible(tab) && initialOrdersData && ordersSettings && (
            <OrdersManager
              section={ordersSection}
              initialData={initialOrdersData}
              settings={ordersSettings}
              vendors={ordersVendors}
              onVendorsChange={setOrdersVendors}
              permissions={ordersPermissions}
              timezone={timezone}
              currency={initialTenantSettings?.currency ?? "ZAR"}
              stockTakeEnabled={stockTakeEnabled}
              barcodeEnabled={barcodeEnabled}
              retailOnly={retailOnly}
            />
          )}
          {ordersSection && isTabVisible(tab) && (!initialOrdersData || !ordersSettings) && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              Order management couldn&rsquo;t load{initialOrdersError ? `: ${initialOrdersError}` : "."} Check that the orders
              tables exist in the database, then refresh.
            </div>
          )}
          {tab === "inbox" && isTabVisible("inbox") && (
            <InboxManager
              initialConversations={initialConversations}
              initialStats={initialInboxStats}
              timezone={timezone}
            />
          )}
          {tab === "staff" && staffEnabled && (
            <StaffManager
              initialStaff={initialStaff}
              initialActiveShifts={initialActiveShifts}
              permissions={staffPermissions}
              tenantSlug={tenantSlug}
              timezone={timezone}
              shiftsEnabled={shiftsEnabled}
              whatsappEnabled={whatsappEnabled}
            />
          )}
          {tab === "staff" && staffEnabled && staffPermissions.staffManage && <StaffPhones slug={tenantSlug} />}
          {tab === "analytics" && staffPermissions.analyticsView && <AnalyticsDashboard />}
          {tab === "billing" && staffPermissions.settingsManage && <BillingPanel />}
          {/* initialTenantSettings/initialKioskSettings/initialDisplaySettings/
              initialBookingSettings/initialQueueSettings/initialMessageSettings/
              initialBusinessHours are guaranteed non-null exactly when
              staffPermissions.settingsManage is true — page.tsx's
              permissions.settingsManage ternary (getSettingsData vs.
              getTenantIdentity) is the single source of that invariant, so
              the assertions below are safe. */}
          {tab === "settings" && staffPermissions.settingsManage && (
            <SettingsManager
              initialPlan={initialPlan}
              tenantSlug={tenantSlug}
              initialSettings={initialTenantSettings!}
              initialBranding={{ ...initialBranding, adminTheme: branding.adminTheme }}
              onBrandingChange={handleBrandingChange}
              initialKioskEnabled={initialKioskEnabled}
              initialKioskSettings={initialKioskSettings!}
              initialDisplaySettings={initialDisplaySettings!}
              initialClockSettings={initialClockSettings!}
              initialQueueSettings={queueSettings!}
              onQueueSettingsChange={setQueueSettings}
              initialBusinessHours={initialBusinessHours!}
              initialMessageSettings={initialMessageSettings!}
              modules={settingsModules}
              bookingEnabled={bookingEnabled}
              queueEnabled={queueEnabled}
              shishaEnabled={shishaEnabled && staffPermissions.shishaView}
              shishaManage={staffPermissions.shishaManage}
              shishaOperate={staffPermissions.shishaOperate}
              shishaPosEnabled={shishaPosEnabled}
              initialShishaTab={shishaStartTab}
              passportEnabled={staffPermissions.walletView}
              passportManage={staffPermissions.walletManage}
              initialServices={initialServices}
              servicesManage={staffPermissions.servicesManage}
              ordersEnabled={ordersEnabled && ordersPermissions.view}
              ordersManage={ordersPermissions.manage}
              ordersSettings={ordersSettings}
              ordersVendors={ordersVendors}
              onOrdersSettingsSaved={setOrdersSettings}
              ordersError={initialOrdersError}
              eventsManage={eventsEnabled && eventsPermissions.eventsManage}
              initialSubTab={settingsStart ?? undefined}
              voiceNotesSlot={voiceNotesSlot}
            />
          )}
        </main>
      </div>
    </div>
  )
}
