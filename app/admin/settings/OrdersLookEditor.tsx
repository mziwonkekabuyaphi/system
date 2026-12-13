// app/admin/settings/OrdersLookEditor.tsx
"use client"

import { ordersLookFor } from "@/components/site/orders-looks"
import { DEFAULT_ACCENT, ORDERS_LOOKS, type SiteContent } from "@/lib/site/types"
import { SettingsCard } from "./ui"

// Landing Page > "Look" (WhatsApp Orders only). Each tile is a tiny drawing made from the same data the shop page uses
// (components/site/orders-looks.ts), so the tile can't drift from what customers see.

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

export function OrdersLookCard({ c, set, brandColor }: { c: SiteContent; set: Setter; brandColor: string | null }) {
  return (
    <SettingsCard title="Look" description="Pick the feel of your shop. Every look has the same menu, cart and checkout.">
      <div role="radiogroup" aria-label="Shop look" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ORDERS_LOOKS.map((l) => {
          const look = ordersLookFor(l.id, brandColor ?? DEFAULT_ACCENT)
          const selected = c.ordersLook === l.id
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => set("ordersLook", l.id)}
              className={`rounded-xl border p-3 text-left transition ${selected ? "border-transparent ring-2 ring-accent" : "border-line hover:border-ink-muted"}`}
            >
              <span className="mb-3 block overflow-hidden rounded-lg" style={{ background: look.pal.bg, border: `1px solid ${look.pal.line}` }} aria-hidden>
                <span className="flex items-center justify-between p-3" style={{ background: look.header }}>
                  <span className="block h-2.5 w-20 rounded-sm" style={{ background: look.onHeader }} />
                  <span className="block h-7 w-12" style={{ background: look.accent, borderRadius: look.radius }} />
                </span>
                <span className="grid grid-cols-3 gap-1.5 p-2">
                  {look.tints.slice(0, 3).map((t) => (
                    <span key={t} className="block p-1" style={{ background: look.pal.card, borderRadius: look.radius / 2 }}>
                      <span className="block h-7" style={{ background: t, borderRadius: look.radius / 3 }} />
                      <span className="mt-1 block h-2" style={{ background: look.button, borderRadius: look.pill }} />
                    </span>
                  ))}
                </span>
              </span>
              <span className="block text-sm font-medium text-ink">{l.label}</span>
              <span className="block text-xs text-ink-muted">{l.hint}</span>
            </button>
          )
        })}
      </div>
    </SettingsCard>
  )
}
