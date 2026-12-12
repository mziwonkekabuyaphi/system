// components/site/MenuFilterBar.tsx
"use client"

import { useEffect, useRef, useState } from "react"

import { ALLERGENS, ALLERGEN_REMINDER, DIET_TAGS, decodeFacts, hiddenAsUnlisted, itemVisible, type AllergenId, type DietId } from "@/lib/site/menu-tags"
import type { Palette } from "./shared-sections"

/**
 * The menu's dietary and allergen filter. The menu rows themselves are drawn on the server (with data-diet / data-allergens on each),
 * so without JavaScript the whole menu simply shows. This bar then hides rows that don't fit, using the SAME rule as the tests
 * (lib/site/menu-tags.ts itemVisible): a dish whose allergens the restaurant never listed is hidden whenever someone asks to avoid
 * an allergen, and the bar says how many were hidden for that reason. It always carries the reminder to mention allergies when ordering.
 */
export function MenuFilterBar({ p, accent, on }: { p: Palette; accent: string; on: string }) {
  const [diet, setDiet] = useState<DietId[]>([])
  const [avoid, setAvoid] = useState<AllergenId[]>([])
  const [counts, setCounts] = useState<{ shown: number; total: number; unlisted: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const menu = ref.current?.closest("section")
    if (!menu) return
    const rows = Array.from(menu.querySelectorAll<HTMLElement>("li[data-diet]"))
    const filter = { diet, avoid }
    const facts = rows.map((r) => decodeFacts(r.dataset.diet ?? "", r.dataset.allergens ?? "?"))
    let shown = 0
    rows.forEach((r, i) => {
      const ok = itemVisible(facts[i], filter)
      r.style.display = ok ? "" : "none"
      if (ok) shown++
    })
    menu.querySelectorAll<HTMLElement>("[data-cat]").forEach((cat) => {
      const any = Array.from(cat.querySelectorAll<HTMLElement>("li[data-diet]")).some((r) => r.style.display !== "none")
      cat.style.display = any ? "" : "none"
    })
    setCounts({ shown, total: rows.length, unlisted: hiddenAsUnlisted(facts, filter) })
  }, [diet, avoid])

  const toggle = <T extends string>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const chip = (on_: boolean) => `rounded-full border px-3.5 py-1.5 text-sm font-medium ${on_ ? "border-transparent" : ""}`
  const active = diet.length > 0 || avoid.length > 0

  return (
    <div ref={ref} className="mb-6 rounded-2xl border p-4 sm:p-5" style={{ background: p.card, borderColor: p.line }}>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Show me</legend>
        <div className="flex flex-wrap gap-2">
          {DIET_TAGS.map((d) => (
            <button key={d.id} type="button" aria-pressed={diet.includes(d.id)} onClick={() => setDiet(toggle(diet, d.id))} className={chip(diet.includes(d.id))} style={diet.includes(d.id) ? { background: accent, color: on } : { borderColor: p.line, color: p.ink }}>
              {d.label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold">Avoid</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <button key={a.id} type="button" aria-pressed={avoid.includes(a.id)} onClick={() => setAvoid(toggle(avoid, a.id))} className={chip(avoid.includes(a.id))} style={avoid.includes(a.id) ? { background: accent, color: on } : { borderColor: p.line, color: p.ink }}>
              {a.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" role="status" aria-live="polite">
        <span style={{ color: p.muted }}>
          {counts && active ? `Showing ${counts.shown} of ${counts.total} items.` : ""}
          {counts && counts.unlisted > 0 ? ` ${counts.unlisted} item${counts.unlisted === 1 ? " is" : "s are"} hidden because we haven’t listed ${counts.unlisted === 1 ? "its" : "their"} allergens. Ask us about ${counts.unlisted === 1 ? "it" : "them"}.` : ""}
        </span>
        {active && <button type="button" className="underline underline-offset-4" onClick={() => { setDiet([]); setAvoid([]) }}>Clear filters</button>}
      </div>
      <p className="mt-3 text-xs" style={{ color: p.muted }}>{ALLERGEN_REMINDER}</p>
    </div>
  )
}
