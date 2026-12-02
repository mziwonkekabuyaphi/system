// components/site/shared-sections.tsx
//
// The optional sections every ZozoWeb landing page can reuse (offer bar, why-us, team, reviews, FAQ, map, social),
// plus the looks (palettes) the templates draw them in. Originally written for Booking & Queue, now shared by all four
// templates. Every section is a plain server component that gets ONLY already-sanitised content
// (lib/site/types.ts), renders text through React (escaped) and links only https URLs.
// A section the owner switched on but left empty simply doesn't render, so the page never shows a hollow box.

import type { CSSProperties, ReactNode } from "react"

import type { SiteContent, SiteTheme, SocialKind } from "@/lib/site/types"
import type { CustomSlot } from "@/lib/site/layout"
import { SOCIAL_KINDS } from "@/lib/site/types"
import { announcementState } from "@/lib/site/announcement"
import type { PublishedSite } from "@/lib/site/load-site"
import { AnnouncementBar } from "./AnnouncementBar"
import { onColor } from "./parts"

export interface Palette {
  bg: string
  ink: string
  muted: string
  line: string
  card: string
  soft: string
  kicker: string
  band: string
  onBand: string
  shadow: string
}

export const PALETTES: Record<SiteTheme, Palette> = {
  warm: { bg: "#FBF7F2", ink: "#2A1F1A", muted: "#5A4A40", line: "#E8D5C4", card: "#FFFFFF", soft: "#EFE2D5", kicker: "#8A6A55", band: "#2A1F1A", onBand: "#FFFFFF", shadow: "0 1px 2px rgba(42,31,26,.05), 0 8px 24px rgba(42,31,26,.06)" },
  light: { bg: "#FFFFFF", ink: "#111827", muted: "#4B5563", line: "#E5E7EB", card: "#F9FAFB", soft: "#F3F4F6", kicker: "#6B7280", band: "#111827", onBand: "#FFFFFF", shadow: "0 1px 2px rgba(17,24,39,.05), 0 8px 24px rgba(17,24,39,.07)" },
  smoke: { bg: "#120F0D", ink: "#F5EDE3", muted: "#CDBFAE", line: "#2F2620", card: "#1A1511", soft: "#241D18", kicker: "#CDBFAE", band: "#1D1713", onBand: "#F5EDE3", shadow: "0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.3)" },
  dark: { bg: "#0E0E11", ink: "#F4F4F5", muted: "#A1A1AA", line: "#2A2A30", card: "#17171B", soft: "#222228", kicker: "#A1A1AA", band: "#1D1D23", onBand: "#FFFFFF", shadow: "0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.35)" },
}

/**
 * The Events and Orders pages have one fixed look each (they don't offer a theme picker), so the shared sections
 * get a palette that matches it. Colours are the ones those templates already use.
 */
export const EVENTS_PALETTE: Palette = { bg: "#0C0919", ink: "#F4F1FF", muted: "#C9C2E6", line: "#2B2547", card: "#171233", soft: "#221C40", kicker: "#A39CC4", band: "#171233", onBand: "#F4F1FF", shadow: "none" }
export const ORDERS_PALETTE: Palette = { bg: "#F7F8FA", ink: "#16181D", muted: "#444A55", line: "#E4E6EB", card: "#FFFFFF", soft: "#EEF0F3", kicker: "#5C6370", band: "#16181D", onBand: "#FFFFFF", shadow: "none" }

type Common = { c: SiteContent; p: Palette; accent: string; display: string }

export function SectionHeading({ id, kicker, children, p, display }: { id: string; kicker?: string; children: ReactNode; p: Palette; display: string }) {
  return (
    <div className="mb-6">
      {kicker && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: p.kicker }}>{kicker}</p>}
      <h2 id={id} className={`${display} text-3xl font-semibold tracking-tight sm:text-4xl`}>{children}</h2>
    </div>
  )
}

/** Notice strip with its own dates and a close button (closures, load-shedding, holidays). Every template puts it above the offer banner. */
export function SiteAnnouncement({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const a = site.content.announcement
  if (!site.content.show.announcement || !a.text) return null
  return <AnnouncementBar a={a} timezone={site.timezone} initiallyLive={announcementState(a, site.timezone) === "live"} preview={preview} />
}

/** Thin promo strip across the very top of the page (with an optional promo code). */
export function OfferBar({ c, accent }: { c: SiteContent; accent: string }) {
  const o = c.offer
  if (!c.show.offer || !(o.title || o.text)) return null
  const on = onColor(accent, "#1A1410")
  return (
    <div className="px-4 py-2.5 text-center text-sm font-medium" style={{ background: accent, color: on }} role="note">
      {o.title && <b className="mr-2">{o.title}</b>}
      {o.text}
      {o.code && (
        <span className="ml-2 inline-block rounded-md border border-current px-2 py-0.5 font-mono text-xs font-bold tracking-wider">
          Use code {o.code}
        </span>
      )}
    </div>
  )
}

export function Highlights({ c, p, display, kicker = "Why choose us", heading = "Done properly, every time" }: Omit<Common, "accent"> & { kicker?: string; heading?: string }) {
  if (!c.show.highlights || c.highlights.length === 0) return null
  return (
    <section className="mt-14" aria-labelledby="why-h">
      <SectionHeading id="why-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      <ul className={`grid gap-4 ${c.highlights.length === 1 ? "" : "sm:grid-cols-2"}`}>
        {c.highlights.map((h, i) => (
          <li key={i} className="flex gap-4 rounded-2xl border p-5" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold" style={{ background: p.soft, color: p.ink }} aria-hidden>
              {i + 1}
            </span>
            <span>
              <b className="block text-[17px]">{h.title}</b>
              {h.text && <span className="mt-1 block text-[15px] leading-relaxed" style={{ color: p.muted }}>{h.text}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function HowItWorks({ c, p, accent, display, canBook, canQueue, heading = "How it works" }: Common & { canBook: boolean; canQueue: boolean; heading?: string }) {
  if (!c.show.howItWorks || !(canBook || canQueue)) return null
  const steps = [
    canBook ? { t: "Pick a service", d: "Choose what you need and a time that suits you." } : { t: "Join the queue", d: "Add your name from your phone, no app needed." },
    canBook ? { t: "Confirm on your phone", d: "You get a confirmation and a reminder." } : { t: "Wait wherever you like", d: "Carry on with your day until it's nearly your turn." },
    { t: "Walk in and relax", d: canBook ? "Arrive, and we'll take it from there." : "We call you when it's your turn." },
  ]
  const on = onColor(accent, "#1A1410")
  return (
    <section className="mt-14" aria-labelledby="how-h">
      <SectionHeading id="how-h" kicker="Simple" p={p} display={display}>{heading}</SectionHeading>
      <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className="rounded-2xl border p-5" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <span className="mb-3 grid h-9 w-9 place-items-center rounded-full text-sm font-extrabold" style={{ background: accent, color: on }} aria-hidden>
              {i + 1}
            </span>
            <b className="block text-[17px]">{s.t}</b>
            <span className="mt-1 block text-[15px] leading-relaxed" style={{ color: p.muted }}>{s.d}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Team({ c, p, accent, display, kicker = "The people", heading = "Meet the team" }: Common & { kicker?: string; heading?: string }) {
  if (!c.show.team || c.team.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="team" aria-labelledby="team-h">
      <SectionHeading id="team-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {c.team.map((m, i) => (
          <li key={i} className="overflow-hidden rounded-2xl border text-center" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <div className="relative aspect-square w-full" style={{ background: `linear-gradient(135deg, ${accent}, ${p.soft})` }}>
              {m.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.photoUrl} alt={m.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <span className={`${display} absolute inset-0 grid place-items-center text-6xl font-semibold`} style={{ color: onColor(accent, "#2A1F1A"), opacity: 0.85 }} aria-hidden>
                  {m.name.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div className="px-3 py-4">
              <b className="block text-[16px]">{m.name}</b>
              {m.role && <span className="text-sm" style={{ color: p.muted }}>{m.role}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Testimonials({ c, p, accent, display, kicker = "Kind words", heading = "What customers say" }: Common & { kicker?: string; heading?: string }) {
  if (!c.show.testimonials || c.testimonials.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="reviews" aria-labelledby="reviews-h">
      <SectionHeading id="reviews-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      <ul className={`grid gap-4 ${c.testimonials.length === 1 ? "" : "sm:grid-cols-2"}`}>
        {c.testimonials.map((t, i) => (
          <li key={i} className="rounded-2xl border p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <p className="text-lg tracking-widest" style={{ color: accent }} role="img" aria-label={`${t.rating} out of 5 stars`}>
              {"★".repeat(t.rating)}
              <span style={{ color: p.line }}>{"★".repeat(5 - t.rating)}</span>
            </p>
            <blockquote className="mt-3 text-[16px] leading-relaxed">“{t.quote}”</blockquote>
            {t.name && <p className="mt-4 text-sm font-semibold" style={{ color: p.muted }}>{t.name}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Faqs({ c, p, display, heading = "Questions, answered" }: Omit<Common, "accent"> & { heading?: string }) {
  const answered = c.faqs.filter((f) => f.q && f.a)
  if (!c.show.faqs || answered.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="faq" aria-labelledby="faq-h">
      <SectionHeading id="faq-h" kicker="Good to know" p={p} display={display}>{heading}</SectionHeading>
      <div className="overflow-hidden rounded-2xl border" style={{ background: p.card, borderColor: p.line }}>
        {answered.map((f, i) => (
          <details key={i} className="group border-t px-6 py-4 first:border-0" style={{ borderColor: p.line }}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
              {f.q}
              <span className="text-xl transition-transform group-open:rotate-45" style={{ color: p.muted }} aria-hidden>+</span>
            </summary>
            <p className="mt-3 text-[15px] leading-relaxed" style={{ color: p.muted }}>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

/** Google Maps embed from the address. No API key and no tracking script on our side; loaded lazily. */
/**
 * One of the owner's own sections (Settings > Website > Custom sections): a title, some text, an optional picture and an
 * optional button. Everything is plain text rendered through React (escaped); the picture and button link are https only
 * (cleaned on the server). A hidden or empty section draws nothing.
 */
export function CustomSection({ c, p, accent, display, slot }: Common & { slot: CustomSlot }) {
  const s = c.customSections.find((x) => x.slot === slot)
  if (!s || !s.visible) return null
  const paragraphs = s.text.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean)
  if (!s.title && paragraphs.length === 0 && !s.imageUrl) return null
  const hasButton = Boolean(s.buttonLabel && s.buttonUrl)
  const side = Boolean(s.imageUrl) && s.imagePosition !== "top"
  const headingId = `custom${slot}-h`

  const picture = s.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.imageUrl} alt={s.imageAlt} loading="lazy" className={`w-full rounded-2xl object-cover ${side ? "h-64 sm:h-80" : "h-56 sm:h-80"}`} />
  ) : null
  const words = (
    <div>
      {s.title && <SectionHeading id={headingId} p={p} display={display}>{s.title}</SectionHeading>}
      {paragraphs.map((t, i) => (
        <p key={i} className="mb-4 max-w-2xl whitespace-pre-line text-[17px] leading-relaxed last:mb-0" style={{ color: p.muted }}>{t}</p>
      ))}
      {hasButton && (
        <a href={s.buttonUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-block rounded-xl px-6 py-3.5 text-[15px] font-bold" style={{ background: accent, color: onColor(accent, "#1A1410") }}>
          {s.buttonLabel}
        </a>
      )}
    </div>
  )

  return (
    <section className="mt-14 scroll-mt-6" id={`custom-${slot}`} {...(s.title ? { "aria-labelledby": headingId } : {})}>
      {side ? (
        <div className="grid items-center gap-6 sm:grid-cols-2 sm:gap-10">
          {s.imagePosition === "left" ? <>{picture}{words}</> : <>{words}{picture}</>}
        </div>
      ) : (
        <>
          {picture && <div className="mb-6">{picture}</div>}
          {words}
        </>
      )}
    </section>
  )
}

export function MapEmbed({ c, name, p }: { c: SiteContent; name: string; p: Palette }) {
  if (!c.show.map || !c.address) return null
  const src = `https://www.google.com/maps?q=${encodeURIComponent(`${name} ${c.address}`)}&output=embed`
  return (
    <div className="overflow-hidden rounded-2xl border sm:col-span-2" style={{ borderColor: p.line, boxShadow: p.shadow }}>
      <iframe title={`Map: ${name}`} src={src} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="block h-64 w-full border-0 sm:h-80" />
    </div>
  )
}

export function SocialLinks({ c, p, style }: { c: SiteContent; p: Palette; style?: CSSProperties }) {
  if (!c.show.social) return null
  const links = SOCIAL_KINDS.filter((k) => c.social[k.key as SocialKind])
  if (links.length === 0) return null
  return (
    <div className="mt-10 flex flex-wrap items-center justify-center gap-2" style={style}>
      {links.map((k) => (
        <a
          key={k.key}
          href={c.social[k.key]}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: p.line, background: p.card, color: p.ink }}
        >
          {k.label}
        </a>
      ))}
    </div>
  )
}
