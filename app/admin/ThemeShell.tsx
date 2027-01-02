"use client"

// Light / dark for the admin. The shop's look is set in Settings > Branding (for the whole team). The
// header toggle is a personal choice on this browser only, kept in a cookie so the first paint is right.

import { createContext, useContext, useState, type ReactNode } from "react"
import { THEME_COOKIE } from "./theme-cookie"

export type AdminTheme = "cream" | "dark"

const write = (value: AdminTheme | null) => {
  document.cookie = `${THEME_COOKIE}=${value ?? ""}; path=/admin; max-age=${value ? 31_536_000 : 0}; samesite=lax`
}

const ThemeContext = createContext<{ theme: AdminTheme; choose: (next: AdminTheme) => void; shopSaved: (next: AdminTheme) => void } | null>(null)

export function useAdminTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useAdminTheme needs <AdminThemeShell>")
  return value
}

export function AdminThemeShell({ shopTheme, personal, className, children }: { shopTheme: AdminTheme; personal: AdminTheme | null; className: string; children: ReactNode }) {
  const [shop, setShop] = useState(shopTheme)
  const [mine, setMine] = useState(personal)
  const theme = mine ?? shop

  function choose(next: AdminTheme) {
    setMine(next)
    write(next)
  }
  // Called after every Branding save. Only a real change to the shop's look replaces the personal choice,
  // so saving a new logo or name leaves the toggle alone.
  function shopSaved(next: AdminTheme) {
    if (next === shop) return
    setShop(next)
    setMine(null)
    write(null)
  }

  return (
    <ThemeContext.Provider value={{ theme, choose, shopSaved }}>
      <div data-admin-theme={theme} className={className}>
        {children}
      </div>
    </ThemeContext.Provider>
  )
}

export function AdminThemeToggle() {
  const { theme, choose } = useAdminTheme()
  return (
    <div role="group" aria-label="Dashboard colours (this browser only)" className="flex shrink-0 gap-1 rounded-full border border-line-strong bg-card p-1">
      {([["cream", "☀", "Light"], ["dark", "☾", "Dark"]] as const).map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          onClick={() => choose(id)}
          className={`min-h-9 whitespace-nowrap rounded-full px-3 text-sm font-semibold ${theme === id ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"}`}
        >
          <span aria-hidden="true">{icon}</span>
          <span className="max-sm:sr-only"> {label}</span>
        </button>
      ))}
    </div>
  )
}
