// app/admin/lounge/lounge-ui.tsx
//
// Small shared UI pieces for the Lounge admin screens: field styles, a titled group, a labelled
// field, an on/off row, and the right-hand sliding panel (same look as the Shisha display drawer).
"use client"

import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"

import { BRAND_BG, BRAND_FOCUS_BORDER, BRAND_ON } from "@/components/admin/brand"
import { SettingsSwitch } from "@/components/admin/SettingsSwitch"

export const FIELD = `w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none ${BRAND_FOCUS_BORDER} disabled:bg-tint`
export const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"
export const BTN_PRIMARY = `rounded-md ${BRAND_BG} ${BRAND_ON} px-3 py-1.5 text-sm font-medium hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`
export const BTN_SMALL =
  "rounded-md border border-line-strong bg-card px-2.5 py-1 text-xs text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50"

export function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
    </label>
  )
}

export function ToggleRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line rounded-lg border border-line bg-card px-4">{children}</div>
}

export function ToggleRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string
  description?: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{title}</p>
        {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
      </div>
      <div className="mt-0.5">
        <SettingsSwitch checked={checked} disabled={disabled} onChange={onChange} label={title} />
      </div>
    </div>
  )
}

/** Right-hand panel that slides in. The parent decides whether closing needs a "discard changes?" check. */
export function SidePanel({
  open,
  title,
  subtitle,
  onRequestClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  subtitle?: string
  onRequestClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (open) {
      setMounted(true)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(id)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onRequestClose()
    document.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    ref.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [open, onRequestClose])

  if (!mounted) return null
  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <div
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
        onClick={onRequestClose}
      />
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`absolute right-0 top-0 flex h-full w-full max-w-[560px] flex-col bg-panel shadow-2xl outline-none transition-transform duration-200 ease-out motion-reduce:transition-none ${
          shown ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-[family-name:var(--font-admin-serif)] text-lg text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={onRequestClose} aria-label="Close" className="rounded-md px-2 py-1 text-lg leading-none text-ink-muted hover:bg-tint">
            ×
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
      </aside>
    </div>
  )
}

export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

export function dateText(iso: string | null, timezone: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  try {
    return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: timezone })
  } catch {
    return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })
  }
}
