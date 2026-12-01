// app/admin/settings/editor-bits.tsx
"use client"

// Small building blocks for the Landing Page section editors (switch + editor panel, add/move/remove rows, labelled field).
// Same look as the ones inside BookingSectionsEditor; kept here so the Shisha editor can use them too.

import type { ReactNode } from "react"

import { Toggle, secondaryButtonClass } from "./ui"

export function Block({ title, hint, on, onChange, children }: { title: string; hint: string; on: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-canvas p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">{title}</p>
          <p className="text-xs text-ink-muted">{hint}</p>
        </div>
        <Toggle checked={on} onChange={onChange} label={title} />
      </div>
      {on && children && <div className="mt-3 space-y-3 border-t border-line pt-3">{children}</div>}
    </div>
  )
}

export function Rows<T>({ items, max, blank, addLabel, onChange, render }: {
  items: T[]
  max: number
  blank: T
  addLabel: string
  onChange: (next: T[]) => void
  render: (item: T, update: (next: T) => void) => ReactNode
}) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-line bg-white/50 p-3">
          {render(item, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}
          <div className="flex gap-2">
            <button type="button" className={secondaryButtonClass} disabled={i === 0} aria-label="Move up" onClick={() => onChange(move(items, i, i - 1))}>↑</button>
            <button type="button" className={secondaryButtonClass} disabled={i === items.length - 1} aria-label="Move down" onClick={() => onChange(move(items, i, i + 1))}>↓</button>
            <button type="button" className={secondaryButtonClass} onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
      {items.length < max && <button type="button" className={secondaryButtonClass} onClick={() => onChange([...items, { ...blank }])}>{addLabel}</button>}
      <p className="text-xs text-ink-muted">{items.length} of {max}</p>
    </div>
  )
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
    </label>
  )
}
