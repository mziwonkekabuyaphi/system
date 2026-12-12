// app/admin/settings/EventsLookEditor.tsx
"use client"

import { EVENTS_LOOK_DATA } from "@/components/site/events-looks"
import { onColor } from "@/components/site/parts"
import { EVENTS_LOOKS, type SiteContent } from "@/lib/site/types"
import { SettingsCard } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Look" (Events & Tables template only). Five looks for the page; each tile is a tiny drawing made from the same
// data the real page uses (components/site/events-looks.ts), so the tile can't drift from what visitors see. The accent colour
// in the tiles is a sample: the real page uses the one from Branding.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const SAMPLE_ACCENT = "#F5B301"

function LookPreview({ id }: { id: (typeof EVENTS_LOOKS)[number]["id"] }) {
  const look = EVENTS_LOOK_DATA[id]
  const on = onColor(SAMPLE_ACCENT)
  const pal = look.pal
  const hero = look.hero
  const center = hero.align === "center"
  return (
    <span className="relative mb-3 block overflow-hidden rounded-lg p-2.5" style={{ background: pal.bg, border: `1px solid ${pal.line}` }} aria-hidden>
      <span className="pointer-events-none absolute inset-x-0 top-0 block" style={{ ...look.backdrop(SAMPLE_ACCENT), height: 70 }} />
      <span className={`relative block overflow-hidden px-2.5 py-3 ${hero.box.className} ${center ? "text-center" : ""}`} style={{ ...hero.box.style(SAMPLE_ACCENT, on), borderWidth: 1 }}>
        <span className="block h-1.5 w-8 rounded-sm" style={{ background: hero.kind === "poster" ? "#1B1325" : hero.kicker.style(SAMPLE_ACCENT, on).color ?? SAMPLE_ACCENT, margin: center ? "0 auto" : undefined }} />
        <span className="mt-1.5 block h-2.5 w-4/5 rounded-sm" style={{ background: hero.kind === "poster" ? on : pal.ink, margin: center ? "6px auto 0" : undefined }} />
        <span className="mt-1 block h-2.5 w-3/5 rounded-sm" style={{ background: hero.kind === "poster" ? on : pal.ink, opacity: 0.85, margin: center ? "4px auto 0" : undefined }} />
      </span>
      <span className="relative mt-2 flex items-center gap-1.5 p-1.5" style={{ ...look.card.style, borderWidth: 1, borderStyle: look.id === "warehouse" ? "dashed" : "solid", borderRadius: look.id === "warehouse" ? 0 : look.id === "gold" ? 2 : 10 }}>
        <span className="block h-5 w-5 shrink-0" style={{ ...look.date.style(SAMPLE_ACCENT, on), borderWidth: 1, borderStyle: "solid", borderRadius: look.id === "warehouse" || look.id === "gold" ? 0 : 6, transform: look.id === "festival" ? "rotate(-4deg)" : undefined }} />
        <span className="block min-w-0 flex-1">
          <span className="block h-1.5 w-3/4 rounded-sm" style={{ background: pal.ink }} />
          <span className="mt-1 block h-1 w-1/2 rounded-sm" style={{ background: pal.muted, opacity: 0.6 }} />
        </span>
        <span className="block h-4 w-9 shrink-0" style={{ ...look.btn.style(SAMPLE_ACCENT, on), borderRadius: look.id === "warehouse" || look.id === "gold" ? 0 : 999 }} />
      </span>
    </span>
  )
}

export function EventsLookCard({ c, set }: { c: SiteContent; set: Setter }) {
  return (
    <SettingsCard title="Look" description="Pick the feel of your page. Every look shows the same sections and buttons. Your accent colour still comes from Branding.">
      <div role="radiogroup" aria-label="Page look" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {EVENTS_LOOKS.map((l) => {
          const selected = c.eventsLook === l.id
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => set("eventsLook", l.id)}
              className={`rounded-xl border p-3 text-left transition ${selected ? "border-transparent ring-2 ring-accent" : "border-line hover:border-ink-muted"}`}
            >
              <LookPreview id={l.id} />
              <span className="block text-sm font-medium text-ink">{l.label}</span>
              <span className="block text-xs text-ink-muted">{l.hint}</span>
            </button>
          )
        })}
      </div>
    </SettingsCard>
  )
}
