// app/admin/settings/ScheduleFields.tsx
"use client"

import { useState } from "react"

import { WEEKDAYS, emptySchedule, isAlways, type SiteSchedule } from "@/lib/site/schedule"
import { Field } from "./editor-bits"
import { inputClass, secondaryButtonClass } from "./ui"

/**
 * "Only show this on certain dates or days": an optional start date, end date and weekdays (e.g. Friday to Sunday).
 * Dates and days follow the business time zone. Empty = always shows. Used by the offer banner, the voucher card,
 * the welcome pop-up and custom sections, so owners learn it once.
 */
export function ScheduleFields({ value, onChange, what }: { value: SiteSchedule; onChange: (next: SiteSchedule) => void; what: string }) {
  const [open, setOpen] = useState(!isAlways(value))
  const backwards = Boolean(value.startsOn && value.endsOn && value.endsOn < value.startsOn)
  const toggleDay = (id: number) => {
    const days = value.days.includes(id) ? value.days.filter((d) => d !== id) : [...value.days, id].sort()
    onChange({ ...value, days: days.length === 7 ? [] : days })
  }

  if (!open) {
    return (
      <div>
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>Show only on certain dates or days…</button>
      </div>
    )
  }
  return (
    <fieldset className="grid gap-3 rounded-lg border border-line bg-card/50 p-3">
      <legend className="px-1 text-sm font-medium text-ink">When should this {what} show?</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From (optional)"><input type="date" className={inputClass} value={value.startsOn} onChange={(e) => onChange({ ...value, startsOn: e.target.value })} /></Field>
        <Field label="Until, including this day (optional)"><input type="date" className={inputClass} value={value.endsOn} onChange={(e) => onChange({ ...value, endsOn: e.target.value })} /></Field>
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-ink">Only on these days (optional)</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
          {WEEKDAYS.map((d) => {
            const on = value.days.includes(d.id)
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={on}
                aria-label={d.long}
                onClick={() => toggleDay(d.id)}
                className={`h-9 min-w-12 rounded-lg border px-2 text-sm font-medium ${on ? "border-transparent bg-selected text-on-primary" : "border-line bg-card text-ink hover:border-ink-muted"}`}
              >
                {d.short}
              </button>
            )
          })}
        </div>
      </div>
      <p className="text-xs text-ink-muted">Follows your business time zone. It switches itself on and off, no need to Publish again. Leave everything empty to show it all the time.</p>
      {backwards && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The end date is before the start date, so this will never show.</p>}
      {!isAlways(value) && (
        <div><button type="button" className={secondaryButtonClass} onClick={() => { onChange(emptySchedule()); setOpen(false) }}>Show all the time</button></div>
      )}
    </fieldset>
  )
}
