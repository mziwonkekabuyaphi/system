"use client"

// Light / dark switch at the top of the admin. Same setting as Settings > Branding > Dark dashboard.
const OPTIONS = [["cream", "☀", "Light"], ["dark", "☾", "Dark"]] as const

export function AdminThemeToggle({ theme, disabled, onChange }: {
  theme: "cream" | "dark"
  disabled?: boolean
  onChange: (next: "cream" | "dark") => void
}) {
  return (
    <div role="group" aria-label="Dashboard colours" className="ml-auto flex shrink-0 gap-1 rounded-full border border-line-strong bg-card p-1">
      {OPTIONS.map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          disabled={disabled}
          onClick={() => theme !== id && onChange(id)}
          className={`min-h-9 whitespace-nowrap rounded-full px-3 text-sm font-semibold ${theme === id ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"}`}
        >
          <span aria-hidden="true">{icon} </span>
          {label}
        </button>
      ))}
    </div>
  )
}
