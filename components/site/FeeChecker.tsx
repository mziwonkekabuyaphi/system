// components/site/FeeChecker.tsx
"use client"

import { useState } from "react"

import { deliveryQuote, matchAreas, type AreaFee } from "@/lib/site/delivery"
import { waLink } from "@/lib/site/types"
import { money } from "./parts"
import type { Palette } from "./shared-sections"

/**
 * "What will delivery cost me?" The customer picks their area and, if they like, types their basket total. The fee, the free-delivery
 * rule and the minimum order are the shop's own (the same numbers the ordering assistant uses), worked out in lib/site/delivery.ts.
 * Not in the list? They can type their suburb and ask on WhatsApp.
 */
export function FeeChecker({ areas, minOrder, currency, waNumber, shopName, p, accent, on, dark }: {
  areas: (AreaFee & { id: string })[]
  minOrder: number | null
  currency: string
  waNumber: string
  shopName: string
  p: Palette
  accent: string
  on: string
  dark: boolean
}) {
  const [areaId, setAreaId] = useState("")
  const [basket, setBasket] = useState("")
  const [typed, setTyped] = useState("")

  const area = areas.find((a) => a.id === areaId)
  const total = Number(basket.replace(",", "."))
  const quote = area ? deliveryQuote(area, total, minOrder) : null
  const m = (n: number) => money(n, currency)
  const suggestions = typed.trim() ? matchAreas(areas, typed) : []
  const ask = waLink(waNumber, `Hi ${shopName}, do you deliver to ${typed.trim() || "my area"}?`)

  const field = "w-full rounded-xl border px-3.5 py-3 text-base outline-none"
  const style = { background: p.soft, borderColor: p.line, color: p.ink, colorScheme: dark ? "dark" : "light" } as const
  const label = "mb-1 block text-sm font-semibold"

  return (
    <div className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 sm:p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
      <label className="block">
        <span className={label}>Where should we deliver?</span>
        <select className={field} style={style} value={areaId} onChange={(e) => setAreaId(e.target.value)}>
          <option value="">Choose your area</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className={label}>Your order total (optional)</span>
        <input className={field} style={style} inputMode="decimal" placeholder="e.g. 250" value={basket} maxLength={9} onChange={(e) => setBasket(e.target.value.replace(/[^0-9.,]/g, ""))} />
      </label>

      <div className="sm:col-span-2" role="status" aria-live="polite">
        {quote && area ? (
          <div className="rounded-xl p-4" style={{ background: p.soft }}>
            <p className="text-lg font-bold">
              {quote.free ? `Free delivery to ${area.name}` : `Delivery to ${area.name}: ${m(quote.fee)}`}
            </p>
            {!quote.free && quote.toFree !== null && (
              <p className="mt-1 text-sm" style={{ color: p.muted }}>
                {total > 0 ? `Add ${m(quote.toFree)} more to get free delivery.` : `Free delivery on orders over ${m(quote.toFree)}.`}
              </p>
            )}
            {quote.belowMinimum !== null && minOrder !== null && (
              <p className="mt-1 text-sm font-semibold" style={{ color: p.ink }}>The minimum order is {m(minOrder)}. Add {m(quote.belowMinimum)} more.</p>
            )}
          </div>
        ) : (
          <p className="text-sm" style={{ color: p.muted }}>Choose your area to see the delivery fee.</p>
        )}
      </div>

      {ask && (
        <div className="sm:col-span-2">
          <label className="block">
            <span className={label}>Can’t find your area? Type your suburb and ask us</span>
            <input className={field} style={style} value={typed} maxLength={60} placeholder="Your suburb" onChange={(e) => setTyped(e.target.value)} />
          </label>
          {suggestions.length > 0 && (
            <p className="mt-2 text-sm" style={{ color: p.muted }}>
              Did you mean:{" "}
              {suggestions.slice(0, 4).map((a) => (
                <button key={a.id} type="button" className="mr-2 underline underline-offset-4" onClick={() => { setAreaId(a.id); setTyped("") }}>{a.name}</button>
              ))}
            </p>
          )}
          {typed.trim() && (
            <a href={ask} className="mt-3 inline-block rounded-xl px-5 py-3 text-sm font-bold" style={{ background: accent, color: on }}>
              Ask if you deliver to {typed.trim()}
            </a>
          )}
        </div>
      )}
    </div>
  )
}
