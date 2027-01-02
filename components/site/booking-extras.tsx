// components/site/booking-extras.tsx
//
// Booking & Queue only: before/after pictures, the booking policy (written from the shop's real payment rules) and service
// combos. Same rules as shared-sections.tsx: only already-sanitised content in, text rendered through React (escaped), https
// pictures only, and a section the owner switched on but left empty draws nothing.

import { Check } from "lucide-react"
import { resolveBundle, bundleQuery } from "@/lib/site/bundles"
import { policyLines } from "@/lib/site/policy"
import type { PublishedSite } from "@/lib/site/load-site"
import { onColor, money } from "./parts"
import { SectionHeading, type Palette } from "./shared-sections"
import { WebLink } from "./WebLink"

type Look = { p: Palette; accent: string; display: string }

/** Pairs of "before" and "after" pictures. A pair with only one picture is skipped, never shown half-empty. */
export function BeforeAfterSection({ site, p, display, heading = "Before & after" }: Omit<Look, "accent"> & { site: PublishedSite; heading?: string }) {
  const c = site.content
  const pairs = c.beforeAfter.filter((b) => b.before && b.after)
  if (!c.show.beforeAfter || pairs.length === 0) return null
  const tag = "absolute left-2 top-2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-bold text-white"
  return (
    <section className="mt-14 scroll-mt-6 lg:mt-24" id="results" aria-labelledby="results-h">
      <SectionHeading id="results-h" p={p} display={display}>{heading}</SectionHeading>
      <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {pairs.map((b, i) => (
          <li key={i}>
            <figure>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative overflow-hidden rounded-xl" style={{ background: p.soft }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={b.before} alt={`${b.caption || "Result"}: before`} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                  <span className={tag} aria-hidden>Before</span>
                </div>
                <div className="relative overflow-hidden rounded-xl" style={{ background: p.soft }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={b.after} alt={`${b.caption || "Result"}: after`} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                  <span className={tag} aria-hidden>After</span>
                </div>
              </div>
              {b.caption && <figcaption className="mt-2 text-sm" style={{ color: p.muted }}>{b.caption}</figcaption>}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Deposit, payment deadline and refund rules in plain sentences, taken from the shop's real settings (see lib/site/policy.ts),
 * then the owner's "Note for customers" from the payment rules and their own extra line. Nothing here can disagree with
 * what the booking system really does.
 */
export function BookingPolicySection({ site, p, display, heading = "Booking policy" }: Omit<Look, "accent"> & { site: PublishedSite; heading?: string }) {
  const c = site.content
  if (!c.show.bookingPolicy) return null
  const lines = site.bookingPolicy ? policyLines(site.bookingPolicy, (n) => money(n, site.currency)) : []
  const notes = [site.bookingPolicy?.refundNote ?? "", c.policyNote].filter(Boolean)
  if (lines.length === 0 && notes.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6 lg:mt-24" id="policy" aria-labelledby="policy-h">
      <SectionHeading id="policy-h" p={p} display={display}>{heading}</SectionHeading>
      <div className="max-w-4xl rounded-2xl border p-6 lg:p-8" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        {lines.length > 0 && (
          <ul className="grid gap-2.5">
            {lines.map((l) => (
              <li key={l} className="flex gap-3 text-[16px] leading-relaxed">
                <span aria-hidden style={{ color: p.kicker }}>✓</span>
                <span>{l}</span>
              </li>
            ))}
          </ul>
        )}
        {notes.map((n) => (
          <p key={n} className={`whitespace-pre-line text-[16px] leading-relaxed ${lines.length > 0 ? "mt-4 border-t pt-4" : ""}`} style={{ color: p.muted, borderColor: p.soft }}>{n}</p>
        ))}
      </div>
    </section>
  )
}

/**
 * Service combos ("Cut + Beard"). Price and time are the services' own, added up, because that is what the booking charges.
 * A combo whose service was removed is skipped. The Book / Queue buttons open the booking page with all of the combo's
 * services already chosen, and only appear while the shop's own limit on services per visit allows that many.
 */
export function BundlesSection({ site, p, accent, display, heading = "Combos & packages", bookLabel, queueLabel }: Look & { site: PublishedSite; heading?: string; bookLabel: string; queueLabel: string }) {
  const c = site.content
  if (!c.show.bundles) return null
  const items = c.bundles.map((b) => resolveBundle(b, site.services)).filter((r): r is NonNullable<typeof r> => r !== null)
  if (items.length === 0) return null
  const on = onColor(accent, "#1A1410")
  return (
    <section className="mt-14 scroll-mt-6 lg:mt-24" id="bundles" aria-labelledby="bundles-h">
      <SectionHeading id="bundles-h" p={p} display={display}>{heading}</SectionHeading>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((r) => {
          const ids = r.services.map((s) => s.id)
          const canBook = site.canBook && ids.length <= site.maxServices.booking
          const canQueue = site.canQueue && ids.length <= site.maxServices.queue
          return (
            <li key={r.bundle.slot} className="flex flex-col overflow-hidden rounded-3xl border p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
              <div className="-mx-6 -mt-6 mb-5 px-6 py-6 text-white [overflow-wrap:anywhere]" style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 65%, transparent), transparent 65%), color-mix(in srgb, ${accent} 24%, #0e1211)` }}>
                <h3 className={`${display} text-2xl font-semibold leading-tight`}>{r.bundle.name}</h3>
                {r.bundle.description && <p className="mt-2 text-[15px] text-white/80">{r.bundle.description}</p>}
              </div>
              <ul className="mb-4 grid gap-2 text-[15px]">
                {r.services.map((s) => (
                  <li key={s.id} className="flex items-start gap-2.5">
                    <Check size={18} className="mt-0.5 shrink-0" style={{ color: `color-mix(in srgb, ${accent} 65%, ${p.ink})` }} aria-hidden="true" />
                    {s.name}
                  </li>
                ))}
              </ul>
              <p className="mt-auto flex items-baseline justify-between gap-3 border-t-2 border-dashed pt-4" style={{ borderColor: p.line, marginTop: "auto" }}>
                <b className="text-3xl tabular-nums tracking-tight">{money(r.totalPrice, site.currency)}</b>
                {r.totalMinutes > 0 && <span className="text-sm" style={{ color: p.muted }}>about {r.totalMinutes} min</span>}
              </p>
              {(canBook || canQueue) && (
                <span className="mt-4 flex w-full gap-2">
                  {canBook && (
                    <WebLink slug={site.slug} query={bundleQuery(ids, "booking")} className="flex-1 rounded-full px-4 py-3 text-center text-sm font-bold" style={{ background: accent, color: on }}>
                      {bookLabel}<span className="sr-only"> {r.bundle.name}</span>
                    </WebLink>
                  )}
                  {canQueue && (
                    <WebLink slug={site.slug} query={bundleQuery(ids, "queue")} className="flex-1 rounded-full border-2 px-4 py-2.5 text-center text-sm font-bold" style={{ borderColor: accent, color: p.ink }}>
                      {queueLabel}<span className="sr-only"> for {r.bundle.name}</span>
                    </WebLink>
                  )}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
