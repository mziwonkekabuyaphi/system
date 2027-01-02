"use client"

import { useDemoTheme } from "./settings/demoActions"
// A copy of the admin sidebar (labels, order and icons from app/admin/AdminView.tsx) for the public demo.
// Only the tabs in OPEN can be clicked. Copied, so update this when the real sidebar changes.

import { useEffect, useState, type JSX, type SVGProps } from "react"

export type DemoTab = "today" | "queue" | "monitor" | "inbox" | "posTill" | "ordersProducts" | "ordersCatalogue" | "analytics" | "staff" | "billing" | "settings"
const OPEN: readonly string[] = ["today", "queue", "monitor", "inbox", "posTill", "ordersProducts", "ordersCatalogue", "analytics", "staff", "billing", "settings"]
type Tab = "ordersProducts" | "ordersCatalogue" | "today" | "queue" | "monitor" | "inbox" | "posTill" | "analytics" | "staff" | "billing" | "settings"

function CalendarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
      <path d="M3.5 9.5h17" />
      <path d="M8 3v4M16 3v4" />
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

function CreditCardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <path d="M6.5 14.5h4" />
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

function MonitorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="12.5" rx="2" />
      <path d="M8 20h8M12 16.5V20" />
      <path d="M6.5 11.5 9 9l2.5 2.5L15 8l2.5 2" />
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

function TicketIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 8.2A1.8 1.8 0 0 1 5.8 6.4h12.4A1.8 1.8 0 0 1 20 8.2v1.9a1.9 1.9 0 0 0 0 3.8v1.9a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 15.8v-1.9a1.9 1.9 0 0 0 0-3.8Z" />
      <path d="M12 7.3v1.1M12 11.5v1M12 15.6v1.1" />
    </svg>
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

// The admin uses a Font Awesome glyph here, which only loads inside /admin, so the demo draws a chat bubble.
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <span className={`flex items-center justify-center ${className ?? ""}`} aria-hidden="true">
      <i className="fa-brands fa-whatsapp text-[1.35rem] leading-none" />
    </span>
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

function ChevronIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="m9 6 6 6-6 6" />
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

function LogoutIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M15 4.5H7.8A1.8 1.8 0 0 0 6 6.3v11.4a1.8 1.8 0 0 0 1.8 1.8H15" />
      <path d="M11 12h9.5" />
      <path d="m17 8 4 4-4 4" />
    </svg>
  )
}

const TABS: Array<{ id: Tab; label: string; icon: (props: SVGProps<SVGSVGElement>) => JSX.Element }> = [
  { id: "today", label: "Appointments", icon: CalendarIcon },
  { id: "queue", label: "Live Queue", icon: TicketIcon },
  { id: "monitor", label: "Monitor", icon: MonitorIcon },
  { id: "posTill", label: "Till", icon: OrdersBoardIcon },
  { id: "ordersProducts", label: "Products", icon: OrdersProductsIcon },
  { id: "ordersCatalogue", label: "Categories & vendors", icon: OrdersCatalogueIcon },
  { id: "inbox", label: "Inbox", icon: WhatsAppIcon },
  { id: "staff", label: "Workforce", icon: UsersIcon },
  { id: "analytics", label: "Analytics", icon: ChartIcon },
  { id: "billing", label: "Billing & Plans", icon: CreditCardIcon },
  { id: "settings", label: "Settings", icon: GearIcon },
]

// Only what a booking and queue shop uses.
const NAV_GROUPS: Array<{ label: string; ids: Tab[] }> = [
  { label: "Control Centre", ids: ["today", "queue", "monitor", "inbox"] },
  { label: "Retail", ids: ["posTill", "ordersProducts", "ordersCatalogue"] },
  { label: "Analytics", ids: ["analytics"] },
  { label: "System", ids: ["staff", "billing", "settings"] },
]

const SHOP = "Mzido’s Barbershop" // sample shop name

const HIDDEN_KEY = "zozoq.demo.sidebarHidden"

// Collapses, opens on hover, pins and hides the same way as the sidebar in AdminView.tsx.
export function DemoSidebar({ active, onSelect, spotlight }: { active: DemoTab; onSelect: (tab: DemoTab) => void; spotlight?: DemoTab }) {
  const theme = useDemoTheme()
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [hidden, setHiddenState] = useState(false)
  const [peek, setPeek] = useState(false)
  const expanded = hovered || pinned || (hidden && peek)
  const out = hidden && !peek

  useEffect(() => {
    try {
      if (window.localStorage.getItem(HIDDEN_KEY) === "1") setHiddenState(true)
    } catch {
      // storage blocked: hide mode just isn't remembered
    }
  }, [])

  function setHidden(hide: boolean) {
    setHiddenState(hide)
    setPeek(false)
    setHovered(false)
    try {
      window.localStorage.setItem(HIDDEN_KEY, hide ? "1" : "0")
    } catch {
      // not remembered, still works for this visit
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault()
        setHidden(!hidden)
      } else if (e.key === "Escape") setPeek(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [hidden])

  const fade = `whitespace-nowrap transition-opacity duration-150 ${expanded ? "opacity-100 delay-100" : "opacity-0"}`
  const foot = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm"
  const live = `${foot} text-admin-on-sidebar/60 hover:bg-admin-on-sidebar/[0.07] hover:text-admin-on-sidebar`

  return (
    <div data-admin-theme={theme} className="hidden md:block">
      {/* Keeps room for the collapsed rail; the open sidebar floats over the page. */}
      <div className="transition-[width] duration-200" style={{ width: hidden ? 0 : 65 }} />

      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false)
          setPeek(false)
        }}
        onFocus={() => {
          setHovered(true)
          if (hidden) setPeek(true)
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setHovered(false)
            setPeek(false)
          }
        }}
        style={{ width: expanded ? 240 : 65 }}
        className={`fixed inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-admin-on-sidebar/10 bg-admin-sidebar transition-[width,transform] duration-200 ease-out motion-reduce:transition-none ${
          expanded ? "shadow-2xl" : ""
        } ${out ? "-translate-x-full" : "translate-x-0"}`}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-admin-on-sidebar/10 px-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-admin-accent font-[family-name:var(--font-admin-serif)] text-base text-admin-on-accent">
            {SHOP.charAt(0)}
          </span>
          <span className={`truncate font-[family-name:var(--font-admin-serif)] text-base text-admin-on-sidebar ${fade}`}>{SHOP}</span>
        </div>

        <nav aria-label="Demo dashboard" className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          {NAV_GROUPS.map((group, gi) => (
            <div key={group.label} className="flex flex-col gap-1">
              {gi > 0 && <div className="mx-1 my-2 border-t border-admin-on-sidebar/10" />}
              <div className="relative h-5 px-3 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-admin-on-sidebar/50">
                {!expanded && <span aria-hidden="true" className="absolute left-[20px] top-2 h-1 w-1 rounded-full bg-current" />}
                <span className={fade}>{group.label}</span>
              </div>
              {group.ids.map((id) => {
                const t = TABS.find((x) => x.id === id)
                if (!t) return null
                const Icon = t.icon
                const open = OPEN.includes(id)
                const on = active === id
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!open}
                    title={open ? t.label : `${t.label}: not part of this demo`}
                    aria-current={on ? "page" : undefined}
                    onClick={() => {
                      onSelect(id as DemoTab)
                      setPeek(false)
                    }}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${spotlight === id ? "ring-2 ring-inset ring-admin-accent motion-safe:animate-pulse " : ""}${
                      on
                        ? "border-admin-accent/25 bg-admin-accent/[0.08] font-medium text-admin-nav-active"
                        : open
                          ? "border-transparent text-admin-on-sidebar/80 hover:bg-admin-on-sidebar/[0.07]"
                          : "cursor-not-allowed border-transparent text-admin-on-sidebar/35"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className={fade}>{t.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-admin-on-sidebar/10 px-3 py-3">
          <button type="button" disabled title="Sign out: not part of this demo" className={`${foot} cursor-not-allowed text-admin-on-sidebar/35`}>
            <LogoutIcon className="h-5 w-5 shrink-0" />
            <span className={fade}>Sign out</span>
          </button>
        </div>
        <div className="border-t border-admin-on-sidebar/10 px-3 py-3">
          <button type="button" className={live} aria-pressed={pinned} onClick={() => setPinned((v) => !v)}>
            <ChevronIcon className={`h-5 w-5 shrink-0 transition-transform ${pinned ? "rotate-180" : ""}`} />
            <span className={fade}>{pinned ? "Collapse" : "Keep open"}</span>
          </button>
          <button type="button" className={`${live} mt-1`} aria-pressed={hidden} onClick={() => setHidden(!hidden)} title="Ctrl+\\">
            <PanelLeftIcon className="h-5 w-5 shrink-0" />
            <span className={fade}>{hidden ? "Always show" : "Hide sidebar"}</span>
          </button>
        </div>
      </aside>

      {out && (
        <button
          type="button"
          onClick={() => setPeek(true)}
          onMouseEnter={() => setPeek(true)}
          aria-label="Show sidebar"
          className="fixed left-0 top-1/2 z-30 flex h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg bg-admin-sidebar text-admin-on-sidebar opacity-70 shadow-md hover:opacity-100"
        >
          <ChevronIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
