// components/site/shisha-extras.tsx
//
// Shisha only: specials (tonight's special / flavour of the week), pairing suggestions, the loyalty stamp card and the
// birthday / group booking section. Same rules as shared-sections.tsx: only already-sanitised content in, text rendered
// through React (escaped), https links only, and a section the owner switched on but left empty draws nothing.

import { SPECIAL_KINDS, waLink } from "@/lib/site/types"
import type { PublishedSite } from "@/lib/site/load-site"
import { GroupBookingForm } from "./ShishaInteractive"
import { money, onColor } from "./parts"
import { SectionHeading, Timed, type Palette } from "./shared-sections"

type Look = { p: Palette; accent: string; display: string }

/**
 * Specials. A special can be linked to one of the shop's real flavours: then the price is that flavour's live price, and it carries
 * a "Sold out" tag while the flavour is switched off. If the linked flavour was archived or deleted the special is hidden rather
 * than showing something stale. Each special can run only on certain days or dates (shop time zone, see lib/site/schedule.ts).
 */
export function SpecialsSection({ site, p, accent, display, heading = "Specials", askLabel, preview }: Look & { site: PublishedSite; heading?: string; askLabel: string; preview?: boolean }) {
  const c = site.content
  if (!c.show.specials) return null
  const live = new Map(site.menu.map((m) => [m.id, { ...m, soldOut: false }]))
  const gone = new Map(site.menuSoldOut.map((m) => [m.id, { ...m, soldOut: true }]))
  const items = c.specials
    .map((s) => {
      const flavour = s.productId ? (live.get(s.productId) ?? gone.get(s.productId)) : undefined
      if (s.productId && !flavour) return null // the flavour no longer exists
      const title = s.title || flavour?.name || ""
      if (!title && !s.text) return null
      return { s, flavour, title }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  if (items.length === 0) return null
  const on = onColor(accent, "#1A1410")
  return (
    <section className="mt-14 scroll-mt-6" id="specials" aria-labelledby="specials-h">
      <SectionHeading id="specials-h" p={p} display={display}>{heading}</SectionHeading>
      <ul className={`grid gap-4 ${items.length > 1 ? "sm:grid-cols-2 lg:grid-cols-3" : ""}`}>
        {items.map(({ s, flavour, title }) => {
          const kind = SPECIAL_KINDS.find((k) => k.id === s.kind)?.label ?? ""
          const href = !flavour?.soldOut ? waLink(c.whatsappNumber, `Hi ${site.name}, I'd like the ${title}.`) : null
          return (
            <li key={s.slot}>
              <Timed schedule={s.schedule} timezone={site.timezone} preview={preview} what="special">
                <div className="flex h-full flex-col rounded-2xl border p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>{kind}</p>
                  <h3 className={`${display} text-2xl font-semibold`}>
                    {title}
                    {flavour?.soldOut && <span className="ml-3 rounded-full border px-2 py-0.5 align-middle text-xs font-bold uppercase tracking-wider" style={{ borderColor: p.line, color: p.muted }}>Sold out</span>}
                  </h3>
                  {s.text && <p className="mt-2 text-[16px] leading-relaxed" style={{ color: p.muted }}>{s.text}</p>}
                  {flavour && <p className="mt-3 text-lg font-bold" style={{ color: flavour.soldOut ? p.muted : accent }}>{money(flavour.price, site.currency)}</p>}
                  {href && (
                    <a href={href} className="mt-4 inline-block self-start rounded-xl px-5 py-3 text-[15px] font-bold" style={{ background: accent, color: on }}>
                      {askLabel}<span className="sr-only"> {title}</span>
                    </a>
                  )}
                </div>
              </Timed>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** "Double Apple + Iced Mint Tea": the owner's own pairing ideas. */
export function PairingsSection({ c, p, accent, display, heading = "Perfect pairings" }: Look & { c: PublishedSite["content"]; heading?: string }) {
  const rows = c.pairings.filter((x) => x.mix || x.drink)
  if (!c.show.pairings || rows.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="pairings" aria-labelledby="pairings-h">
      <SectionHeading id="pairings-h" p={p} display={display}>{heading}</SectionHeading>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((x, i) => (
          <li key={i} className="rounded-2xl border p-5" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <p className="text-lg font-bold">
              {x.mix}
              {x.mix && x.drink && <span aria-hidden className="mx-2" style={{ color: accent }}>+</span>}
              {x.mix && x.drink && <span className="sr-only"> paired with </span>}
              {x.drink}
            </p>
            {x.note && <p className="mt-1 text-[15px]" style={{ color: p.muted }}>{x.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * A picture of the shop's own stamp-card offer: N circles, the last one the reward. The shop hands out the stamps by hand. The
 * system does not count them, so the page only describes the offer and lets the customer ask for a card on WhatsApp.
 */
export function StampCardSection({ site, p, accent, display, heading = "Loyalty card", preview }: Look & { site: PublishedSite; heading?: string; preview?: boolean }) {
  const c = site.content
  const k = c.stampCard
  if (!c.show.stampCard || !(k.reward || k.text)) return null
  void preview
  const href = waLink(c.whatsappNumber, `Hi ${site.name}, I'd like a loyalty card.`)
  const on = onColor(accent, "#1A1410")
  const circles = Array.from({ length: k.goal }, (_, i) => i + 1)
  return (
    <section className="mt-14 scroll-mt-6" id="stamps" aria-labelledby="stamps-h">
      <SectionHeading id="stamps-h" p={p} display={display}>{heading}</SectionHeading>
      <div className="rounded-3xl border p-6 sm:p-8" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        <p className="sr-only">A stamp card with {k.goal} stamps{k.reward ? `. The last stamp earns ${k.reward}` : ""}.</p>
        <ol aria-hidden className="flex flex-wrap gap-2.5">
          {circles.map((n) => {
            const last = n === k.goal
            return (
              <li key={n} className="grid h-12 w-12 place-items-center rounded-full border-2 text-sm font-extrabold" style={last ? { background: accent, borderColor: accent, color: on } : { borderColor: p.line, color: p.muted }}>
                {last ? "★" : n}
              </li>
            )
          })}
        </ol>
        {k.reward && <p className="mt-5 text-lg font-semibold">Collect {k.goal} stamps and get {k.reward}</p>}
        {k.text && <p className="mt-2 max-w-2xl whitespace-pre-line text-[16px] leading-relaxed" style={{ color: p.muted }}>{k.text}</p>}
        {href && (
          <a href={href} className="mt-5 inline-block rounded-xl px-6 py-3.5 text-[15px] font-bold" style={{ background: accent, color: on }}>
            {k.buttonLabel || "Ask for your card"}
          </a>
        )}
      </div>
    </section>
  )
}

/** Birthday / group enquiry that opens WhatsApp with the details filled in. Needs the shop's WhatsApp number. */
export function GroupBookingSection({ site, p, accent, display, on, dark, heading = "Birthdays & groups", submitLabel }: Look & { site: PublishedSite; heading?: string; on: string; dark: boolean; submitLabel: string }) {
  const c = site.content
  if (!c.show.groupBooking || !c.whatsappNumber) return null
  const g = c.groupBooking
  return (
    <section className="mt-14 scroll-mt-6" id="group" aria-labelledby="group-h">
      <SectionHeading id="group-h" p={p} display={display}>{g.title || heading}</SectionHeading>
      {g.intro && <p className="-mt-2 mb-5 max-w-2xl text-[17px] leading-relaxed" style={{ color: p.muted }}>{g.intro}</p>}
      <GroupBookingForm waNumber={c.whatsappNumber} shopName={site.name} areas={site.areas.map((a) => a.name)} minGuests={g.minGuests} p={p} accent={accent} on={on} dark={dark} submitLabel={submitLabel} />
    </section>
  )
}
