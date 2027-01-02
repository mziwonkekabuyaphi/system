// app/platform/PlatformNav.tsx — navigation for the platform admin.
// Desktop: the same sidebar behaviour as the shop admin (hover to open, keep open, hide). Mobile: a top bar with a slide-down
// menu that shows the full labels. `badges` are "needs your attention" counts, loaded once in layout.tsx.
"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState, type ReactNode } from "react"

export type NavBadges = Partial<Record<"tenants" | "upgrades" | "leads" | "sales", number>>

type Item = { href: string; label: string; icon: ReactNode; badge?: keyof NavBadges }
type Group = { title: string | null; items: Item[] }

const ico = (d: string, cls = "h-5 w-5") => (
  <svg viewBox="0 0 24 24" className={`${cls} shrink-0`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)

const GROUPS: Group[] = [
  {
    title: null,
    items: [{ href: "/platform", label: "Overview", icon: ico("M4 13h6V4H4zM14 20h6V4h-6zM4 20h6v-3H4z") }],
  },
  {
    title: "Customers",
    items: [
      { href: "/platform/tenants", label: "Shops", icon: ico("M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"), badge: "tenants" },
      { href: "/platform/upgrades", label: "Upgrade requests", icon: ico("M12 20V5M6 11l6-6 6 6"), badge: "upgrades" },
      { href: "/platform/invoices", label: "Invoices", icon: ico("M7 3h10l3 3v15H4V3zM8 9h8M8 13h8M8 17h5") },
    ],
  },
  {
    title: "Products",
    items: [
      { href: "/platform/licences", label: "Licences", icon: ico("M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6zM9 12l2 2 4-4") },
      { href: "/platform/pricing", label: "Pricing", icon: ico("M12 3v18M16 7.5H10a2.5 2.5 0 000 5h4a2.5 2.5 0 010 5H8") },
      { href: "/platform/modules", label: "Modules & add-ons", icon: ico("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM17 13v7M13.5 16.5h7") },
      { href: "/platform/shisha", label: "Shisha", icon: ico("M12 3c2 3-2 4-2 7a2 2 0 004 0M8 21h8M10 21v-4h4v4") },
      { href: "/platform/ads", label: "Kiosk ads", icon: ico("M3 5h18v11H3zM8 20h8M12 16v4") },
    ],
  },
  {
    title: "Growth",
    items: [
      { href: "/platform/sales", label: "Sales & commissions", icon: ico("M4 19V9M10 19V5M16 19v-7M22 19H2"), badge: "sales" },
      { href: "/platform/leads", label: "Enquiries", icon: ico("M4 5h16v11H8l-4 4z"), badge: "leads" },
    ],
  },
]

function isActive(pathname: string, href: string) {
  return href === "/platform" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
}

// Same sizes and behaviour as the shop admin's sidebar (app/admin/AdminView.tsx).
const SIDEBAR_COLLAPSED = 65 // px
const SIDEBAR_EXPANDED = 240 // px
const SIDEBAR_HIDDEN_KEY = "zozoq.platform.sidebarHidden"

const NAV_ACTIVE =
  "relative border-admin-accent/25 bg-admin-accent/[0.08] font-medium text-admin-nav-active before:absolute before:left-0 before:top-[20%] before:bottom-[20%] before:w-0.5 before:rounded-full before:bg-admin-accent"
const NAV_IDLE = "text-admin-on-sidebar/60 hover:bg-admin-on-sidebar/[0.07] hover:text-admin-on-sidebar"

/** Text that fades in when the sidebar opens. Also used by the log out button in layout.tsx. */
const FADE = "whitespace-nowrap opacity-0 transition-opacity duration-150 group-data-[expanded=true]/rail:opacity-100 group-data-[expanded=true]/rail:delay-100"

/** Hover or keyboard focus opens it, "Keep open" pins it, "Hide sidebar" (Ctrl/Cmd + \\) slides it away. */
function useSidebar() {
  const pathname = usePathname()
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [hidden, setHiddenState] = useState(false)
  const [peek, setPeek] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1") setHiddenState(true)
    } catch {
      // Storage can be blocked; hide mode just won't be remembered.
    }
  }, [])

  const setHidden = (hide: boolean) => {
    setHiddenState(hide)
    setPeek(false)
    setHovered(false)
    try {
      window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, hide ? "1" : "0")
    } catch {
      // not remembered, still works for this visit
    }
  }

  // Picking a page closes the overlay.
  useEffect(() => setPeek(false), [pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault()
        setHidden(!hidden)
      } else if (e.key === "Escape" && hidden && peek) setPeek(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setHidden only uses stable setters
  }, [hidden, peek])

  const enter = () => {
    setHovered(true)
    if (hidden) setPeek(true)
  }
  const leave = () => {
    setHovered(false)
    if (hidden) setPeek(false)
  }

  return {
    expanded: hovered || pinned || (hidden && peek),
    out: hidden && !peek,
    hidden, pinned, setPinned, setHidden, setPeek, enter, leave,
  }
}

function Sidebar({ sidebar, badges, railFooter }: { sidebar: ReturnType<typeof useSidebar>; badges: NavBadges; railFooter: ReactNode }) {
  const pathname = usePathname()
  const { expanded, out, hidden, pinned, setPinned, setHidden, setPeek, enter, leave } = sidebar
  const control = `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${NAV_IDLE}`

  return (
    <>
      <aside
        data-expanded={expanded}
        onMouseEnter={enter}
        onMouseLeave={leave}
        onFocus={enter}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) leave()
        }}
        style={{ width: expanded ? SIDEBAR_EXPANDED : SIDEBAR_COLLAPSED }}
        className={`group/rail fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden border-r border-admin-border bg-admin-sidebar transition-[width,transform] duration-200 ease-out motion-reduce:transition-none lg:flex ${
          expanded ? "shadow-2xl" : ""
        } ${out ? "-translate-x-full" : "translate-x-0"}`}
      >
        <Link href="/platform" className="flex h-16 shrink-0 items-center gap-3 border-b border-admin-on-sidebar/10 px-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-admin-accent text-base font-bold text-admin-on-accent">Z</span>
          <span className={`text-base text-admin-on-sidebar ${FADE}`}>Platform admin</span>
        </Link>

        <nav aria-label="Platform admin" className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          {GROUPS.map((g, gi) => (
            <div key={g.title ?? gi} className="flex flex-col gap-1">
              {gi > 0 && <div className="mx-1 my-2 border-t border-admin-on-sidebar/10" />}
              {g.title && (
                <div className="relative h-5 px-3 text-admin-on-sidebar">
                  {/* Collapsed: a small dot. Expanded: the section name. */}
                  <span aria-hidden="true" className={`absolute left-[22px] top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ${expanded ? "opacity-0" : "opacity-30"}`} />
                  <p className={`whitespace-nowrap text-[0.65rem] font-bold uppercase tracking-[0.1em] transition-opacity duration-150 ${expanded ? "opacity-50 delay-100" : "opacity-0"}`}>{g.title}</p>
                </div>
              )}
              {g.items.map((it) => {
                const active = isActive(pathname, it.href)
                const n = it.badge ? badges[it.badge] ?? 0 : 0
                return (
                  <Link
                    key={it.href}
                    href={it.href}
                    title={it.label}
                    aria-label={n > 0 ? `${it.label}, ${n} waiting` : it.label}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 text-sm transition-colors ${active ? NAV_ACTIVE : NAV_IDLE}`}
                  >
                    {it.icon}
                    <span className={`flex-1 ${FADE}`}>{it.label}</span>
                    {n > 0 && (
                      <span
                        aria-hidden="true"
                        className={`flex items-center justify-center rounded-full bg-amber-400 font-bold tabular-nums text-stone-900 ${
                          expanded ? "h-5 min-w-5 px-1.5 text-[11px]" : "absolute right-0.5 top-0.5 h-4 min-w-4 px-1 text-[10px]"
                        }`}
                      >
                        {n > 99 ? "99+" : n}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-admin-on-sidebar/10 px-3 py-3">{railFooter}</div>

        <div className="border-t border-admin-on-sidebar/10 px-3 py-3">
          <button type="button" onClick={() => setPinned((v) => !v)} aria-pressed={pinned} title={pinned ? "Collapse sidebar" : "Keep sidebar expanded"} className={control}>
            {ico("M9 6l6 6-6 6", `h-5 w-5 transition-transform duration-200 ${pinned ? "rotate-180" : ""}`)}
            <span className={FADE}>{pinned ? "Collapse" : "Keep open"}</span>
          </button>
          <button type="button" onClick={() => setHidden(!hidden)} aria-pressed={hidden} title={hidden ? "Always show the sidebar (Ctrl+\\)" : "Hide the sidebar for more room (Ctrl+\\)"} className={`mt-1 ${control}`}>
            {ico("M4 5h16v14H4zM9 5v14")}
            <span className={FADE}>{hidden ? "Always show" : "Hide sidebar"}</span>
          </button>
        </div>
      </aside>

      {/* Edge arrow: only while the sidebar is hidden. Hover or tap to bring it back. */}
      {out && (
        <button
          type="button"
          onClick={() => setPeek(true)}
          onMouseEnter={() => setPeek(true)}
          aria-label="Show sidebar"
          className="fixed left-0 top-1/2 z-40 hidden h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-admin-on-sidebar/10 bg-admin-sidebar text-admin-on-sidebar opacity-70 shadow-md hover:opacity-100 lg:flex"
        >
          {ico("M9 6l6 6-6 6", "h-4 w-4")}
        </button>
      )}
    </>
  )
}

/** Mobile menu: full labels, grouped, with the same badges. */
function NavList({ badges, onNavigate }: { badges: NavBadges; onNavigate?: () => void }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Platform admin" className="space-y-5">
      {GROUPS.map((g, i) => (
        <div key={g.title ?? i} className="space-y-1">
          {g.title && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500">{g.title}</p>}
          {g.items.map((it) => {
            const active = isActive(pathname, it.href)
            const n = it.badge ? badges[it.badge] ?? 0 : 0
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                  active ? "bg-stone-900 font-medium text-white" : "text-stone-700 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className={active ? "text-white" : "text-stone-500"}>{it.icon}</span>
                <span className="flex-1 truncate">{it.label}</span>
                {n > 0 && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-900"}`}>
                    {n > 99 ? "99+" : n}
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

export function PlatformShell({ badges, footer, railFooter, children }: { badges: NavBadges; footer: ReactNode; railFooter: ReactNode; children: ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const sidebar = useSidebar()
  useEffect(() => setOpen(false), [pathname])

  const brand = (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-900 text-sm font-bold text-white">Z</span>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-stone-900">Platform admin</p>
        <p className="text-[11px] text-stone-500">Super admin</p>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-stone-50">
      <Sidebar sidebar={sidebar} badges={badges} railFooter={railFooter} />

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 border-b border-stone-200 bg-white lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          {brand}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label="Toggle menu"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
            </svg>
          </button>
        </div>
        {open && (
          <div className="max-h-[calc(100vh-4rem)] space-y-4 overflow-y-auto border-t border-stone-100 px-3 py-4">
            <NavList badges={badges} onNavigate={() => setOpen(false)} />
            <div className="border-t border-stone-100 pt-3">{footer}</div>
          </div>
        )}
      </div>

      <div className={`min-w-0 transition-[padding] duration-200 ease-out motion-reduce:transition-none ${sidebar.hidden ? "" : "lg:pl-[65px]"}`}>
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</div>
      </div>
    </div>
  )
}
