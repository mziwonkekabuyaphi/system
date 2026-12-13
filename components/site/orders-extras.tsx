// components/site/orders-extras.tsx
//
// WhatsApp Orders only: menu badges and dietary / allergen labels, "Order again", meal deals, the delivery fee checker and "Order
// for later today". Same rules as shared-sections.tsx: only already-sanitised content in, text rendered through React (escaped),
// https links only, and a section the owner switched on but left empty draws nothing.

import { ALLERGEN_REMINDER, BADGES, DIET_TAGS, allergenLine, type BadgeId, type SiteMenuTag } from "@/lib/site/menu-tags"
import { REORDER_MESSAGE, mealMessage, resolveMeal } from "@/lib/site/meals"
import type { PublishedSite } from "@/lib/site/load-site"
import { waLink } from "@/lib/site/types"
import { FeeChecker } from "./FeeChecker"
import { PreorderForm } from "./PreorderForm"
import { money } from "./parts"
import { ORDERS_PALETTE, SectionHeading, type Palette } from "./shared-sections"

type Look = { accent: string; on: string; display: string; pal?: Palette; dark?: boolean }

/** The small pill after a dish's name: "Best seller", "New"... (the owner picks which dish gets which). */
export function ItemBadge({ id, accent, on }: { id: BadgeId; accent: string; on: string }) {
  const b = BADGES.find((x) => x.id === id)
  if (!b) return null
  return <span className="ml-2 rounded-full px-2 py-0.5 align-middle text-xs font-bold" style={{ background: accent, color: on }}>{b.label}</span>
}

/** Dietary tags and the allergens the restaurant listed, under a dish. Says nothing about a dish whose allergens aren't listed. */
export function ItemMeta({ tag }: { tag: SiteMenuTag }) {
  const diet = DIET_TAGS.filter((d) => tag.diet.includes(d.id))
  const allergens = allergenLine(tag.allergens)
  if (diet.length === 0 && !allergens) return null
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6370]">
      {diet.map((d) => <span key={d.id} className="rounded-full border border-[#D5D8DE] px-2 py-0.5 font-medium">{d.label}</span>)}
      {allergens && <span>{allergens}</span>}
    </div>
  )
}

/** "Ordered before?": one tap sends the words the ordering assistant understands as "repeat my last order". */
export function AgainSection({ site, accent, on, display, heading = "Ordered before?", label, pal: p = ORDERS_PALETTE }: Look & { site: PublishedSite; heading?: string; label: string }) {
  const c = site.content
  const href = c.show.reorder ? waLink(c.whatsappNumber, REORDER_MESSAGE) : null
  if (!href) return null
  return (
    <section className="mt-10 scroll-mt-6" id="again" aria-labelledby="again-h">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6" style={{ background: p.card, borderColor: p.line }}>
        <div className="min-w-[220px] flex-1">
          <SectionHeading id="again-h" p={p} display={display}>{heading}</SectionHeading>
          <p className="-mt-2 text-[16px]" style={{ color: p.muted }}>Tap the button and we’ll repeat your last order. It works when you message from the phone number you ordered with before.</p>
        </div>
        <a href={href} className="inline-block rounded-xl px-6 py-3.5 text-[15px] font-bold" style={{ background: accent, color: on }}>{label}</a>
      </div>
    </section>
  )
}

/**
 * Meal deals: a named set of the shop's own dishes with quantities. A deal has no price of its own (the order is charged each dish's
 * price), so the page shows exactly their sum. A deal whose dish is sold out or removed is hidden, never offered half-built.
 */
export function MealDealsSection({ site, accent, on, display, heading = "Meal deals", orderLabel, pal: p = ORDERS_PALETTE }: Look & { site: PublishedSite; heading?: string; orderLabel: string }) {
  const c = site.content
  if (!c.show.mealDeals) return null
  const menu = site.catalogue.flatMap((g) => g.items.map((i) => ({ id: i.id, name: i.name, price: i.price })))
  const deals = c.mealDeals.map((d) => resolveMeal(d, menu)).filter((r): r is NonNullable<typeof r> => r !== null)
  if (deals.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="deals" aria-labelledby="deals-h">
      <SectionHeading id="deals-h" p={p} display={display}>{heading}</SectionHeading>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {deals.map((r) => {
          const href = waLink(c.whatsappNumber, mealMessage(site.name, r))
          return (
            <li key={r.deal.slot} className="flex flex-col rounded-2xl border border-[#E4E6EB] bg-white p-6">
              <h3 className={`${display} text-2xl font-bold`}>{r.deal.name}</h3>
              {r.deal.description && <p className="mt-1 text-[15px]" style={{ color: p.muted }}>{r.deal.description}</p>}
              <ul className="mt-3 grid gap-1 text-[15px]">
                {r.lines.map((l) => <li key={l.id}>{l.qty} × {l.name}</li>)}
              </ul>
              <p className="mt-4 text-lg font-bold">{money(r.total, site.currency)}</p>
              {href && (
                <a href={href} className="mt-4 inline-block self-start rounded-xl px-5 py-3 text-[15px] font-bold" style={{ background: accent, color: on }}>
                  {orderLabel}<span className="sr-only"> {r.deal.name}</span>
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** "What will delivery cost me?": the shop's real areas, fees, free-over amounts and minimum order. */
export function FeeCheckerSection({ site, accent, on, display, heading = "Check your delivery fee", pal: p = ORDERS_PALETTE, dark = false }: Look & { site: PublishedSite; heading?: string }) {
  const c = site.content
  if (!c.show.feeChecker || !site.orderInfo?.delivery || site.deliveryAreas.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="fees" aria-labelledby="fees-h">
      <SectionHeading id="fees-h" p={p} display={display}>{heading}</SectionHeading>
      <FeeChecker
        areas={site.deliveryAreas.map((a) => ({ id: a.id, name: a.name, fee: a.fee, freeOver: a.freeOver }))}
        minOrder={site.orderInfo.minOrder}
        currency={site.currency}
        waNumber={c.whatsappNumber}
        shopName={site.name}
        p={p}
        accent={accent}
        on={on}
        dark={dark}
      />
    </section>
  )
}

/** "Order for later today": the times still open today, worked out with the ordering assistant's own rules. Needs scheduling switched on in Orders settings. */
export function PreorderSection({ site, accent, on, display, heading = "Order for later", submitLabel, pal: p = ORDERS_PALETTE, dark = false }: Look & { site: PublishedSite; heading?: string; submitLabel: string }) {
  const c = site.content
  if (!c.show.preorder || !site.scheduling.allow || !c.whatsappNumber) return null
  const methods: ("collection" | "delivery")[] = []
  if (site.orderInfo?.collection) methods.push("collection")
  if (site.orderInfo?.delivery && site.deliveryAreas.length > 0) methods.push("delivery")
  if (methods.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="later" aria-labelledby="later-h">
      <SectionHeading id="later-h" p={p} display={display}>{heading}</SectionHeading>
      <PreorderForm rows={site.hourRows} timeZone={site.timezone} leadMinutes={site.scheduling.leadMinutes} methods={methods} waNumber={c.whatsappNumber} shopName={site.name} p={p} accent={accent} on={on} dark={dark} submitLabel={submitLabel} />
    </section>
  )
}

export { ALLERGEN_REMINDER }
