// app/admin/settings/OrdersExtrasEditor.tsx
"use client"

import { useState } from "react"

import type { OrdersEditorFacts } from "@/lib/site/load-site"
import { MAX_MEALS, MEAL_MAX_LINES, MEAL_MAX_QTY, MEAL_MIN_LINES, resolveMeal, type SiteMealDeal } from "@/lib/site/meals"
import { ALLERGEN_REMINDER, ALLERGENS, BADGES, DIET_TAGS, isBadgeId, type AllergenId, type DietId, type SiteMenuTag } from "@/lib/site/menu-tags"
import type { SiteContent } from "@/lib/site/types"
import { Block, Field } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Orders extras" (WhatsApp Orders template only): badges, dietary tags and allergens, the menu filter, delivery fee
// checker, order again, meal deals and order for later. They use the shop's real menu and settings (`facts`). Dietary tags and
// allergens are written by the owner (the products table has no column for them), so the page is built to fail safe: a dish whose
// allergens aren't listed never passes an "avoid" filter. Everything typed is cleaned again on the server (sanitizeContent).
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const warn = (text: string) => <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>
const SHOWN = 40

export function OrdersExtrasCard({ c, set, facts }: { c: SiteContent; set: Setter; facts: OrdersEditorFacts | null }) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const noWa = !c.whatsappNumber
  const waWarn = noWa && warn("Add your WhatsApp number under “Opening hours and address” above, or the WhatsApp button stays hidden.")
  const [find, setFind] = useState("")
  const products = facts?.products ?? []
  const matches = products.filter((p) => !find.trim() || p.name.toLowerCase().includes(find.trim().toLowerCase()))

  // ---- per-dish tags (one entry per dish; an entry with nothing in it is dropped on save) ----------------------------------------
  const tagOf = (id: string): SiteMenuTag => c.menuTags.find((t) => t.productId === id) ?? { productId: id, badge: "", diet: [], allergens: null }
  const putTag = (next: SiteMenuTag) => {
    const rest = c.menuTags.filter((t) => t.productId !== next.productId)
    set("menuTags", next.badge || next.diet.length > 0 || next.allergens !== null ? [...rest, next] : rest)
  }
  const finder = (
    <Field label="Find a dish">
      <input className={inputClass} placeholder="Type part of a dish name" value={find} onChange={(e) => setFind(e.target.value)} />
    </Field>
  )
  const more = matches.length > SHOWN && <p className="text-xs text-ink-muted">Showing the first {SHOWN} of {matches.length}. Type in “Find a dish” to narrow it down.</p>

  // ---- meal deals ---------------------------------------------------------------------------------------------------------------
  const deals = c.mealDeals
  const saveDeals = (next: SiteMealDeal[]) => set("mealDeals", [...next].sort((a, b) => a.slot - b.slot))
  const updateDeal = (slot: number, patch: Partial<SiteMealDeal>) => saveDeals(deals.map((d) => (d.slot === slot ? { ...d, ...patch } : d)))
  const freeSlot = Array.from({ length: MAX_MEALS }, (_, i) => i + 1).find((n) => !deals.some((d) => d.slot === n))
  const fmt = (n: number) => { try { return new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(n) } catch { return String(n) } }

  return (
    <SettingsCard title="Orders extras" description="Built from your real menu and settings, so your page matches what you actually sell.">
      <Block title="Badges on menu items" hint="A small pill after a dish’s name, such as Best seller or New. You choose which dishes get one." on={c.show.menuBadges} onChange={(v) => flip("menuBadges", v)}>
        {!facts || products.length === 0 ? (
          <p className="text-sm text-ink-muted">Add products first, then pick badges here.</p>
        ) : (
          <>
            {finder}
            <div className="grid gap-2">
              {matches.slice(0, SHOWN).map((pr) => {
                const t = tagOf(pr.id)
                return (
                  <label key={pr.id} className="grid items-center gap-2 text-sm sm:grid-cols-[1fr_200px]">
                    <span className="font-medium text-ink">{pr.name}</span>
                    <select className={inputClass} aria-label={`Badge for ${pr.name}`} value={t.badge} onChange={(e) => putTag({ ...t, badge: isBadgeId(e.target.value) ? e.target.value : "" })}>
                      <option value="">No badge</option>
                      {BADGES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </select>
                  </label>
                )
              })}
            </div>
            {more}
          </>
        )}
      </Block>

      <Block title="Dietary tags, allergens and menu filter" hint="Shows Vegan, Halaal and similar tags and the allergens you list under each dish, and adds a filter above the menu." on={c.show.dietFilter} onChange={(v) => flip("dietFilter", v)}>
        {warn("Allergen details are a safety matter. Only list what you are certain of, keep them up to date, and always ask customers about allergies when they order. A dish whose allergens you haven’t listed is hidden whenever a customer asks to avoid an allergen, and the page says so.")}
        <p className="text-xs text-ink-muted">The page tells customers: “{ALLERGEN_REMINDER}”</p>
        {!facts || products.length === 0 ? (
          <p className="text-sm text-ink-muted">Add products first, then describe them here.</p>
        ) : (
          <>
            {finder}
            <div className="grid gap-2">
              {matches.slice(0, SHOWN).map((pr) => {
                const t = tagOf(pr.id)
                const toggleDiet = (d: DietId, on: boolean) => putTag({ ...t, diet: on ? [...t.diet.filter((x) => x !== d), d] : t.diet.filter((x) => x !== d) })
                const listed = t.allergens !== null
                const toggleAllergen = (a: AllergenId, on: boolean) => putTag({ ...t, allergens: on ? [...(t.allergens ?? []).filter((x) => x !== a), a] : (t.allergens ?? []).filter((x) => x !== a) })
                return (
                  <details key={pr.id} className="rounded-lg border border-line bg-white p-3">
                    <summary className="cursor-pointer text-sm font-medium text-ink">
                      {pr.name}
                      <span className="ml-2 text-xs font-normal text-ink-muted">
                        {t.diet.length > 0 ? DIET_TAGS.filter((d) => t.diet.includes(d.id)).map((d) => d.label).join(", ") : "no tags"} · {listed ? (t.allergens!.length === 0 ? "allergens listed: none" : `contains ${t.allergens!.length}`) : "allergens not listed"}
                      </span>
                    </summary>
                    <div className="mt-3 grid gap-3">
                      <div role="group" aria-label={`Dietary tags for ${pr.name}`} className="flex flex-wrap gap-x-4 gap-y-1">
                        {DIET_TAGS.map((d) => (
                          <label key={d.id} className="flex items-center gap-2 text-sm text-ink">
                            <input type="checkbox" className="h-5 w-5" checked={t.diet.includes(d.id)} onChange={(e) => toggleDiet(d.id, e.target.checked)} />
                            {d.label}
                          </label>
                        ))}
                      </div>
                      <label className="flex items-start gap-2 text-sm text-ink">
                        <input type="checkbox" className="mt-0.5 h-5 w-5" checked={listed} onChange={(e) => putTag({ ...t, allergens: e.target.checked ? [] : null })} />
                        <span>I have listed this dish’s allergens<span className="block text-xs text-ink-muted">Leave this unticked if you aren’t sure. The dish is then hidden from anyone avoiding an allergen.</span></span>
                      </label>
                      {listed && (
                        <div role="group" aria-label={`Allergens in ${pr.name}`} className="grid gap-1.5 sm:grid-cols-3">
                          {ALLERGENS.map((a) => (
                            <label key={a.id} className="flex items-center gap-2 text-sm text-ink">
                              <input type="checkbox" className="h-5 w-5" checked={t.allergens!.includes(a.id)} onChange={(e) => toggleAllergen(a.id, e.target.checked)} />
                              Contains {a.label.toLowerCase()}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </details>
                )
              })}
            </div>
            {more}
          </>
        )}
      </Block>

      <Block title="Delivery fee checker" hint="Customers choose their area and see the delivery fee, the free-delivery amount and your minimum order, from your real delivery settings." on={c.show.feeChecker} onChange={(v) => flip("feeChecker", v)}>
        {facts && !facts.hasDelivery && warn("You have no active delivery areas yet, so the checker stays hidden. Add them in your Orders settings.")}
      </Block>

      <Block title="Order again button" hint="A card with an “Order again” button. It sends “Repeat my last order” on WhatsApp, which your ordering assistant understands." on={c.show.reorder} onChange={(v) => flip("reorder", v)}>
        <p className="text-xs text-ink-muted">It works for customers who message from the same phone number they ordered with before.</p>
        {waWarn}
      </Block>

      <Block title="Meal deals" hint={`Group ${MEAL_MIN_LINES} to ${MEAL_MAX_LINES} of your dishes into a deal. Up to ${MAX_MEALS} deals. The button opens WhatsApp with every item filled in.`} on={c.show.mealDeals} onChange={(v) => flip("mealDeals", v)}>
        {!facts || products.length < MEAL_MIN_LINES ? (
          <p className="text-sm text-ink-muted">Add at least {MEAL_MIN_LINES} products first.</p>
        ) : (
          <>
            {deals.map((d) => {
              const resolved = resolveMeal(d, products)
              const gone = d.items.some((l) => !products.some((pr) => pr.id === l.productId))
              return (
                <fieldset key={d.slot} className="grid gap-3 rounded-xl border border-line bg-white p-4">
                  <legend className="px-1 text-sm font-semibold text-ink">Deal {d.slot}{d.name ? `: ${d.name}` : ""}</legend>
                  <Field label="Name"><input className={inputClass} maxLength={60} placeholder="Burger combo" value={d.name} onChange={(e) => updateDeal(d.slot, { name: e.target.value })} /></Field>
                  <Field label="Description (optional)"><input className={inputClass} maxLength={160} placeholder="Mention any saving here" value={d.description} onChange={(e) => updateDeal(d.slot, { description: e.target.value })} /></Field>
                  <div className="grid gap-2">
                    {d.items.map((l, i) => (
                      <div key={i} className="grid grid-cols-[1fr_90px_auto] items-center gap-2">
                        <select className={inputClass} aria-label={`Dish ${i + 1}`} value={products.some((pr) => pr.id === l.productId) ? l.productId : ""} onChange={(e) => updateDeal(d.slot, { items: d.items.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)) })}>
                          <option value="">Choose a dish</option>
                          {products.map((pr) => <option key={pr.id} value={pr.id}>{pr.name} · {fmt(pr.price)}</option>)}
                        </select>
                        <select className={inputClass} aria-label={`How many of dish ${i + 1}`} value={l.qty} onChange={(e) => updateDeal(d.slot, { items: d.items.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)) })}>
                          {Array.from({ length: MEAL_MAX_QTY }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n} ×</option>)}
                        </select>
                        <button type="button" className={secondaryButtonClass} aria-label={`Remove dish ${i + 1}`} onClick={() => updateDeal(d.slot, { items: d.items.filter((_, j) => j !== i) })}>Remove</button>
                      </div>
                    ))}
                    {d.items.length < MEAL_MAX_LINES && (
                      <div><button type="button" className={secondaryButtonClass} onClick={() => updateDeal(d.slot, { items: [...d.items, { productId: "", qty: 1 }] })}>Add a dish</button></div>
                    )}
                  </div>
                  {resolved && <p className="text-sm text-ink">Shown as <b>{fmt(resolved.total)}</b> (your dishes’ prices added up)</p>}
                  {d.items.filter((l) => l.productId).length < MEAL_MIN_LINES && warn(`Add at least ${MEAL_MIN_LINES} different dishes, or this deal stays hidden.`)}
                  {gone && warn("A dish in this deal was removed or switched off, so the deal is hidden on your page until you fix it.")}
                  <div><button type="button" className={secondaryButtonClass} onClick={() => { if (window.confirm(`Remove “${d.name || `Deal ${d.slot}`}”?`)) saveDeals(deals.filter((x) => x.slot !== d.slot)) }}>Remove deal</button></div>
                </fieldset>
              )
            })}
            <div>
              <button type="button" className={secondaryButtonClass} disabled={!freeSlot} onClick={() => freeSlot && saveDeals([...deals, { slot: freeSlot, name: "", description: "", items: [] }])}>
                {freeSlot ? "Add a deal" : `You’ve added the most (${MAX_MEALS})`}
              </button>
            </div>
            <p className="text-xs text-ink-muted">The price shown is your dishes’ prices added up, because that is what the order is charged. To offer a saving, say so in the description.</p>
            {waWarn}
          </>
        )}
      </Block>

      <Block title="Order for later today" hint="Lets customers pick a time later today (pick-up or delivery) and send it on WhatsApp. The times follow your opening hours and minimum notice, the same rules your ordering assistant uses." on={c.show.preorder} onChange={(v) => flip("preorder", v)}>
        {facts && !facts.allowScheduling && warn("Switch on “Let customers schedule an order” in your Orders settings first, or this stays hidden.")}
        <p className="text-xs text-ink-muted">Times are for today only, every 30 minutes. Nothing is ordered from the page: you confirm the order in the WhatsApp chat.</p>
        {waWarn}
      </Block>
    </SettingsCard>
  )
}
