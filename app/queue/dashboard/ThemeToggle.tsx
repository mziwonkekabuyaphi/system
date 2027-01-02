"use client"

// Light / dark switch for the public demos. Same setting as Settings > Branding > Dark dashboard.
import { setDemoTheme, useDemoTheme } from "./settings/demoActions"

export function ThemeToggle() {
  const theme = useDemoTheme()
  return (
    <div role="group" aria-label="Dashboard colours" className="flex shrink-0 gap-1 rounded-full border border-line-strong bg-card p-1">
      {([["cream", "☀", "Light"], ["dark", "☾", "Dark"]] as const).map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          onClick={() => setDemoTheme(id)}
          className={`min-h-9 whitespace-nowrap rounded-full px-3 text-sm font-semibold ${theme === id ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"}`}
        >
          <span aria-hidden="true">{icon} </span>
          {label}
        </button>
      ))}
    </div>
  )
}
