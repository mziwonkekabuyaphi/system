// components/site/shared-sections.tsx
//
// The optional sections every ZozoWeb landing page can reuse (offer bar, why-us, team, reviews, FAQ, map, social),
// plus the looks (palettes) the templates draw them in. Originally written for Booking & Queue, now shared by all four
// templates. Every section is a plain server component that gets ONLY already-sanitised content
// (lib/site/types.ts), renders text through React (escaped) and links only https URLs.
// A section the owner switched on but left empty simply doesn't render, so the page never shows a hollow box.

import type { CSSProperties, ReactNode } from "react"
import { ArrowUpRight, BadgeCheck, Gift, Plus, Tag } from "lucide-react"

import type { SiteContent, SiteTheme, SocialKind } from "@/lib/site/types"
import type { CustomSlot } from "@/lib/site/layout"
import { DEFAULT_TRUST_ICON, SOCIAL_KINDS, TRUST_BADGES, waLink } from "@/lib/site/types"
import { isAlways, scheduleState, type SiteSchedule } from "@/lib/site/schedule"
import { videoEmbedSrc } from "@/lib/site/video"
import { announcementState } from "@/lib/site/announcement"
import type { PublishedSite } from "@/lib/site/load-site"
import { AnnouncementBar } from "./AnnouncementBar"
import { CopyCode } from "./CopyCode"
import { HowItWorksArt } from "./HowItWorksArt"
import { OfferPopup } from "./OfferPopup"
import { Scheduled } from "./Scheduled"
import { WHATSAPP_GREEN, WHATSAPP_INK, onColor } from "./parts"
import faqStyles from "./site-faq.module.css"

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
  warm: { bg: "#F8F3EC", ink: "#1C1410", muted: "#6B5A4E", line: "#E5D6C6", card: "#FFFFFF", soft: "#EFE4D8", kicker: "#9A7B62", band: "#1C1410", onBand: "#FFFFFF", shadow: "0 1px 2px rgba(28,20,16,.04), 0 12px 32px rgba(28,20,16,.06)" },
  light: { bg: "#FAFAF9", ink: "#0C0A09", muted: "#57534E", line: "#E7E5E4", card: "#FFFFFF", soft: "#F5F5F4", kicker: "#78716C", band: "#0C0A09", onBand: "#FFFFFF", shadow: "0 1px 2px rgba(12,10,9,.04), 0 12px 32px rgba(12,10,9,.06)" },
  smoke: { bg: "#100E0C", ink: "#F7F1E8", muted: "#C4B5A5", line: "#2A241F", card: "#1A1612", soft: "#221C17", kicker: "#C4B5A5", band: "#1A1612", onBand: "#F7F1E8", shadow: "0 1px 2px rgba(0,0,0,.35), 0 16px 40px rgba(0,0,0,.35)" },
  dark: { bg: "#0A0A0B", ink: "#FAFAFA", muted: "#A1A1AA", line: "#27272A", card: "#141416", soft: "#1C1C1F", kicker: "#A1A1AA", band: "#141416", onBand: "#FAFAFA", shadow: "0 1px 2px rgba(0,0,0,.35), 0 16px 40px rgba(0,0,0,.4)" },
}

/**
 * The Events and Orders pages have one fixed look each (they don't offer a theme picker), so the shared sections
 * get a palette that matches it. Colours are the ones those templates already use.
 */
export const EVENTS_PALETTE: Palette = { bg: "#0C0919", ink: "#F4F1FF", muted: "#C9C2E6", line: "#2B2547", card: "#171233", soft: "#221C40", kicker: "#A39CC4", band: "#171233", onBand: "#F4F1FF", shadow: "none" }
export const ORDERS_PALETTE: Palette = { bg: "#F7F8FA", ink: "#16181D", muted: "#444A55", line: "#E4E6EB", card: "#FFFFFF", soft: "#EEF0F3", kicker: "#5C6370", band: "#16181D", onBand: "#FFFFFF", shadow: "none" }

type Common = { c: SiteContent; p: Palette; accent: string; display: string }

// `wide` is switched on by templates whose sections run edge to edge (Booking & Queue). Without it nothing changes, so the
// Events, Orders and Shisha pages (which keep a narrower column) look exactly as before.
const mt = (wide: boolean) => (wide ? "mt-16 lg:mt-28" : "mt-14")
/** Grid columns for a list of n cards: one stays one; wide pages spread 3 to 4 across on desktop. */
function cols(n: number, wide: boolean): string {
  if (n <= 1) return ""
  if (!wide || n === 2) return "sm:grid-cols-2"
  return n === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3"
}

export function SectionHeading({ id, kicker, children, p, display }: { id: string; kicker?: string; children: ReactNode; p: Palette; display: string }) {
  return (
    <div className="mb-8">
      {kicker && <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: p.kicker }}>{kicker}</p>}
      <h2 id={id} className={`${display} text-[1.85rem] font-semibold tracking-tight sm:text-4xl`}>{children}</h2>
    </div>
  )
}

/** Notice strip with its own dates and a close button (closures, load-shedding, holidays). Every template puts it above the offer banner. */
export function SiteAnnouncement({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const a = site.content.announcement
  if (!site.content.show.announcement || !a.text) return null
  return <AnnouncementBar a={a} timezone={site.timezone} initiallyLive={announcementState(a, site.timezone) === "live"} preview={preview} />
}

/**
 * Wraps a section so it only shows while its schedule says so (see ./Scheduled). A section with no schedule is not wrapped
 * at all, so pages that don't use scheduling render exactly as they always did.
 */
export function Timed({ schedule, timezone, preview, what, children }: { schedule: SiteSchedule; timezone?: string; preview?: boolean; what: string; children: ReactNode }) {
  if (!timezone || isAlways(schedule)) return <>{children}</>
  return (
    <Scheduled schedule={schedule} timezone={timezone} initiallyLive={scheduleState(schedule, timezone) === "live"} preview={Boolean(preview)} what={what}>
      {children}
    </Scheduled>
  )
}

/** Thin promo strip across the very top of the page (with an optional promo code). Can be limited to dates / weekdays. */
export function OfferBar({ c, accent, timezone, preview }: { c: SiteContent; accent: string; timezone?: string; preview?: boolean }) {
  const o = c.offer
  if (!c.show.offer || !(o.title || o.text)) return null
  const on = onColor(accent, "#1A1410")
  return (
    <Timed schedule={o.schedule} timezone={timezone} preview={preview} what="offer banner">
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 py-3 text-center text-[15px] font-medium" style={{ background: `linear-gradient(90deg, ${accent}, color-mix(in srgb, ${accent} 80%, ${on === "#FFFFFF" ? "#000" : "#fff"}), ${accent})`, color: on }} role="note">
        <Tag size={18} className="shrink-0" aria-hidden="true" />
        {o.title && <b className="text-base">{o.title}</b>}
        {o.text && <span>{o.text}</span>}
        {o.code && <CopyCode code={o.code} />}
      </div>
    </Timed>
  )
}

export function Highlights({ c, p, display, kicker = "Why choose us", heading = "Done properly, every time", accent, wide = false }: Common & { kicker?: string; heading?: string; wide?: boolean }) {
  if (!c.show.highlights || c.highlights.length === 0) return null
  return (
    <section className={mt(wide)} aria-labelledby="why-h">
      <SectionHeading id="why-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      <ul className={`grid gap-4 ${cols(c.highlights.length, wide)}`}>
        {c.highlights.map((h, i) => (
          // The first reason is the owner's headline one, so it gets the dark, coloured card.
          <li key={i} className={`flex flex-col rounded-3xl border p-6 ${wide ? "lg:p-8" : ""}`} style={i === 0 ? { background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 65%, transparent), transparent 65%), color-mix(in srgb, ${accent} 24%, #0e1211)`, borderColor: "transparent", color: "#fff", boxShadow: p.shadow } : { background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <span className="grid h-12 w-12 place-items-center rounded-2xl" style={{ background: accent, color: onColor(accent, "#2A1F1A") }} aria-hidden>
              <BadgeCheck size={24} />
            </span>
            <b className={`${display} mt-10 block text-2xl leading-tight [overflow-wrap:anywhere]`}>{h.title}</b>
            {h.text && <span className="mt-2 block text-[15px] leading-relaxed" style={{ color: i === 0 ? "rgba(255,255,255,.8)" : p.muted }}>{h.text}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function HowItWorks({ c, p, accent, display, canBook, canQueue, heading = "How it works", wide = false }: Common & { canBook: boolean; canQueue: boolean; heading?: string; wide?: boolean }) {
  if (!c.show.howItWorks || !(canBook || canQueue)) return null
  const steps = [
    canBook ? { art: "pick" as const, t: "Pick a service", d: "Choose what you need and a time that suits you." } : { art: "join" as const, t: "Join the queue", d: "Add your name from your phone, no app needed." },
    canBook ? { art: "confirm" as const, t: "Confirm on your phone", d: "You get a confirmation and a reminder." } : { art: "wait" as const, t: "Wait wherever you like", d: "Carry on with your day until it's nearly your turn." },
    { art: canBook ? ("arrive" as const) : ("call" as const), t: "Walk in and relax", d: canBook ? "Arrive, and we'll take it from there." : "We call you when it's your turn." },
  ]
  const on = onColor(accent, "#1A1410")
  return (
    <section className={mt(wide)} aria-labelledby="how-h">
      <SectionHeading id="how-h" kicker="Simple" p={p} display={display}>{heading}</SectionHeading>
      <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className={`rounded-2xl border p-5 ${wide ? "lg:p-8" : ""}`} style={{ "--how-accent": accent, "--how-ink": p.ink, "--how-card": p.card, "--how-line": p.line, background: p.card, borderColor: p.line, boxShadow: p.shadow } as CSSProperties}>
            <HowItWorksArt art={s.art} index={i} />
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

export function Team({ c, p, accent, display, kicker = "The people", heading = "Meet the team", cta, wide = false }: Common & { kicker?: string; heading?: string; wide?: boolean; /** An optional button under a person ("Book with Thandi"). Return null for people who have none. */ cta?: (member: SiteContent["team"][number]) => ReactNode }) {
  if (!c.show.team || c.team.length === 0) return null
  return (
    <section className={`${mt(wide)} scroll-mt-6`} id="team" aria-labelledby="team-h">
      <SectionHeading id="team-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      <ul className={`grid grid-cols-2 gap-4 sm:grid-cols-3 ${wide ? "lg:grid-cols-4 lg:gap-6 xl:grid-cols-5" : ""}`}>
        {c.team.map((m, i) => (
          <li key={i} className="group flex flex-col overflow-hidden rounded-3xl border transition hover:-translate-y-1 motion-reduce:transform-none" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
            <div className="relative aspect-[3/4] w-full overflow-hidden" style={{ background: `linear-gradient(160deg, ${accent}, color-mix(in srgb, ${accent} 30%, #0e1211))` }}>
              {m.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.photoUrl} alt={m.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transform-none" />
              ) : (
                <span className={`${display} absolute inset-0 grid place-items-center text-7xl font-semibold text-white/85`} aria-hidden>
                  {m.name.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 px-4 pb-4 pt-14 text-left text-white [overflow-wrap:anywhere]" style={{ background: "linear-gradient(to top, rgba(0,0,0,.85), transparent)" }}>
                <b className={`${display} block text-xl leading-tight`}>{m.name}</b>
                {m.role && <span className="mt-0.5 block text-sm text-white/80">{m.role}</span>}
              </div>
            </div>
            {cta && <div className="px-3 pb-3 text-center empty:hidden">{cta(m)}</div>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Testimonials({ c, p, accent, display, kicker = "Kind words", heading = "What customers say", wide = false }: Common & { kicker?: string; heading?: string; wide?: boolean }) {
  if (!c.show.testimonials || c.testimonials.length === 0) return null
  return (
    <section className={`${mt(wide)} scroll-mt-6`} id="reviews" aria-labelledby="reviews-h">
      <SectionHeading id="reviews-h" kicker={kicker} p={p} display={display}>{heading}</SectionHeading>
      {/* Phones swipe through the reviews; wider screens lay them out side by side. */}
      <ul className={`flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 sm:grid sm:overflow-visible sm:pb-0 ${cols(c.testimonials.length, wide)}`} tabIndex={0} aria-labelledby="reviews-h">
        {c.testimonials.map((t, i) => (
          <li key={i} className={`flex shrink-0 snap-start flex-col rounded-3xl border p-6 sm:w-auto ${c.testimonials.length > 1 ? "w-[85%]" : "w-full"} ${wide ? "lg:p-8" : ""}`} style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 16%, transparent), transparent 55%), ${p.card}`, borderColor: p.line, boxShadow: p.shadow }}>
            <p className="text-xl tracking-widest" style={{ color: accent }} role="img" aria-label={`${t.rating} out of 5 stars`}>
              {"★".repeat(t.rating)}
              <span style={{ color: p.line }}>{"★".repeat(5 - t.rating)}</span>
            </p>
            <blockquote className={`${display} mt-4 text-xl leading-snug [overflow-wrap:anywhere]`}>“{t.quote}”</blockquote>
            {t.name && (
              <p className="mt-auto flex items-center gap-3 pt-6 text-sm font-semibold">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-base" style={{ background: accent, color: onColor(accent, "#2A1F1A") }} aria-hidden>
                  {t.name.charAt(0).toUpperCase()}
                </span>
                {t.name}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The FAQ, in the same design as "Pricing questions" on /queue/pricing, coloured with the shop's own theme and accent.
 * Plain <details>, so it works without JavaScript; the shared name keeps one answer open at a time.
 * The contact button is WhatsApp, else email, else phone; with none of them the help block is left out.
 */
export function Faqs({ c, p, accent, display, heading = "Questions, answered", wide = false, email, phone }: Common & { heading?: string; wide?: boolean; email?: string | null; phone?: string | null }) {
  const answered = c.faqs.filter((f) => f.q && f.a)
  if (!c.show.faqs || answered.length === 0) return null
  const wa = waLink(c.whatsappNumber, "Hi, I have a question.")
  const contact = wa
    ? { href: wa, label: "Ask us on WhatsApp" }
    : email?.trim()
      ? { href: `mailto:${email.trim()}`, label: "Email us" }
      : phone?.trim()
        ? { href: `tel:${phone.replace(/[^+\d]/g, "")}`, label: "Call us" }
        : null
  const colours = { "--faq-accent": accent, "--faq-ink": p.ink, "--faq-muted": p.muted, "--faq-line": p.line, "--faq-card": p.card, "--faq-soft": p.soft } as CSSProperties
  return (
    <section className={`${mt(wide)} scroll-mt-24 ${faqStyles.layout}`} style={colours} id="faq" aria-labelledby="faq-h">
      <div className={faqStyles.intro}>
        <h2 id="faq-h" className={`${display} ${faqStyles.title}`}>{heading}</h2>
        <p>Quick answers to what people ask us most.</p>
        {contact && (
          <div className={faqStyles.help}>
            <p>Still have a question?</p>
            <a className={faqStyles.contact} href={contact.href} {...(wa ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {contact.label} <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
      <div className={faqStyles.list}>
        {answered.map((f, i) => (
          <details key={i} className={faqStyles.item} name="site-faq" open={i === 0}>
            <summary>
              <span className={faqStyles.number} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <span className={faqStyles.question}>{f.q}</span>
              <span className={faqStyles.toggle} aria-hidden="true"><Plus size={18} strokeWidth={2.5} /></span>
            </summary>
            <p className={faqStyles.answer}>{f.a}</p>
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
export function CustomSection({ c, p, accent, display, slot, timezone, preview, wide = false }: Common & { slot: CustomSlot; timezone?: string; preview?: boolean; wide?: boolean }) {
  const s = c.customSections.find((x) => x.slot === slot)
  if (!s || !s.visible) return null
  const paragraphs = s.text.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean)
  if (!s.title && paragraphs.length === 0 && !s.imageUrl) return null
  const hasButton = Boolean(s.buttonLabel && s.buttonUrl)
  const side = Boolean(s.imageUrl) && s.imagePosition !== "top"
  const headingId = `custom${slot}-h`

  const picture = s.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.imageUrl} alt={s.imageAlt} loading="lazy" className={`w-full rounded-2xl object-cover ${side ? "h-64 sm:h-80" : "h-56 sm:h-80"} ${wide ? "lg:h-[26rem]" : ""}`} />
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
    <Timed schedule={s.schedule} timezone={timezone} preview={preview} what="section">
    <section className={`${mt(wide)} scroll-mt-6`} id={`custom-${slot}`} {...(s.title ? { "aria-labelledby": headingId } : {})}>
      {side ? (
        <div className={`grid items-center gap-6 sm:grid-cols-2 sm:gap-10 ${wide ? "lg:gap-20" : ""}`}>
          {s.imagePosition === "left" ? <>{picture}{words}</> : <>{words}{picture}</>}
        </div>
      ) : (
        <>
          {picture && <div className="mb-6">{picture}</div>}
          {words}
        </>
      )}
    </section>
    </Timed>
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

// ---------------------------------------------------------------------------
// Phase 5: trust badges, video, Google reviews, voucher / loyalty card, price-list download, WhatsApp bubble, welcome offer.
// Same rules as every section above: only already-sanitised content in, text rendered through React (escaped), https links
// only, and a section the owner switched on but left empty draws nothing.
// ---------------------------------------------------------------------------

/**
 * A row of "good to know" badges (Halaal, Free Wi-Fi...). The ready-made ones come from a fixed list and the owner's own badges are plain
 * text cleaned on save, and both are drawn through React (escaped), so every page reads alike and nothing can be injected.
 * Ready-made badges come first, in catalogue order, then the owner's own in the order they typed them.
 */
/** Per-badge icons for ready-made trust ids (presentation only — ids stay in lib/site/types). */
const TRUST_ICON_BY_ID: Record<string, string> = {
  halaal: "🕌",
  wheelchair: "♿",
  wifi: "📶",
  card: "💳",
  loadshedding: "🔋",
  parking: "🅿️",
  outdoor: "🌳",
  kids: "👶",
  pets: "🐾",
  vegan: "🌱",
  vegetarian: "🥗",
  glutenfree: "🌾",
  alcoholfree: "🚫",
  licensed: "🍸",
  freshdaily: "✨",
  aircon: "❄️",
  securepark: "🔒",
  evcharging: "🔌",
  prayer: "🕌",
  nosmoking: "🚭",
  contactless: "📱",
  eft: "🏦",
  mobilepay: "📲",
  onlinepay: "🔐",
  vouchers: "🎁",
  loyalty: "⭐",
  security: "🛡️",
  cctv: "📹",
  hygiene: "🧼",
  agecheck: "🪪",
  walkins: "🚶",
  onlinebooking: "📅",
  delivery: "🛵",
  collection: "🛍️",
  opendaily: "🗓️",
  openlate: "🌙",
  groups: "👥",
  private: "🚪",
  qualified: "🎓",
  guarantee: "🏆",
  familyowned: "👨‍👩‍👧‍👦",
  localowned: "🇿🇦",
  womenowned: "💜",
  blackowned: "🖤",
  livemusic: "🎵",
  djs: "🎧",
  sports: "📺",
}

export function TrustStrip({ c, p }: { c: SiteContent; p: Palette }) {
  const items = [
    ...TRUST_BADGES.filter((b) => c.trust.includes(b.id)).map((b) => ({
      key: `p-${b.id}`,
      label: b.label,
      icon: TRUST_ICON_BY_ID[b.id] ?? "✦",
    })),
    ...c.trustCustom.map((b, i) => ({
      key: `c-${i}`,
      label: b.label,
      icon: (b.icon && b.icon !== "✓" ? b.icon : "✦") as string,
    })),
  ]
  if (!c.show.trust || items.length === 0) return null

  const loop = [...items, ...items]
  const seconds = Math.max(22, items.length * 5)

  return (
    <section className="trust-marquee mt-12" aria-label="Good to know">
      <style>{`
        .trust-marquee {
          overflow: hidden;
          mask-image: linear-gradient(to right, transparent, #000 5%, #000 95%, transparent);
          -webkit-mask-image: linear-gradient(to right, transparent, #000 5%, #000 95%, transparent);
        }
        .trust-marquee__track {
          display: flex;
          width: max-content;
          gap: 0.75rem;
          animation: trust-marquee-scroll ${seconds}s linear infinite;
        }
        .trust-marquee:hover .trust-marquee__track { animation-play-state: paused; }
        @keyframes trust-marquee-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .trust-badge {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 0.7rem;
          flex-shrink: 0;
          padding: 0.55rem 1.1rem 0.55rem 0.55rem;
          border-radius: 999px;
          border: 1px solid color-mix(in srgb, var(--tb-line) 85%, transparent);
          background:
            linear-gradient(135deg,
              color-mix(in srgb, var(--tb-card) 92%, var(--tb-accent) 8%),
              var(--tb-card) 55%,
              color-mix(in srgb, var(--tb-card) 88%, var(--tb-ink) 6%));
          box-shadow:
            0 1px 0 color-mix(in srgb, #fff 35%, transparent) inset,
            0 8px 24px -10px color-mix(in srgb, var(--tb-ink) 18%, transparent),
            0 0 0 1px color-mix(in srgb, var(--tb-accent) 12%, transparent);
          color: var(--tb-ink);
          font-size: 0.875rem;
          font-weight: 600;
          letter-spacing: -0.01em;
          white-space: nowrap;
        }
        .trust-badge__icon {
          display: grid;
          place-items: center;
          width: 2.15rem;
          height: 2.15rem;
          border-radius: 999px;
          font-size: 1.05rem;
          line-height: 1;
          background:
            radial-gradient(circle at 30% 25%, color-mix(in srgb, #fff 55%, transparent), transparent 55%),
            linear-gradient(145deg, color-mix(in srgb, var(--tb-accent) 35%, var(--tb-card)), color-mix(in srgb, var(--tb-accent) 12%, var(--tb-soft)));
          box-shadow:
            0 0 0 1px color-mix(in srgb, var(--tb-accent) 28%, transparent),
            0 4px 12px -4px color-mix(in srgb, var(--tb-accent) 40%, transparent);
        }
        .trust-badge__label {
          padding-right: 0.35rem;
        }
        @media (prefers-reduced-motion: reduce) {
          .trust-marquee { mask-image: none; -webkit-mask-image: none; overflow: visible; }
          .trust-marquee__track { animation: none; flex-wrap: wrap; width: auto; }
          .trust-marquee__track [data-dup="1"] { display: none; }
        }
      `}</style>
      <ul
        className="trust-marquee__track"
        style={{
          // CSS variables so badges pick up the active theme colours
          ["--tb-card" as string]: p.card,
          ["--tb-ink" as string]: p.ink,
          ["--tb-line" as string]: p.line,
          ["--tb-soft" as string]: p.soft,
          ["--tb-accent" as string]: p.kicker,
        }}
      >
        {loop.map((b, i) => (
          <li key={`${b.key}-${i}`} data-dup={i >= items.length ? "1" : "0"} className="trust-badge">
            <span className="trust-badge__icon" aria-hidden>
              {b.icon}
            </span>
            <span className="trust-badge__label">{b.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One YouTube or Vimeo video, embedded from its privacy-friendly address only (never a link the owner typed). */
export function VideoSection({ c, p, accent, display, heading = "See it for yourself", wide = false }: Common & { heading?: string; wide?: boolean }) {
  const src = c.show.video ? videoEmbedSrc(c.video.url) : null
  if (!src) return null
  return (
    <section className={`${mt(wide)} scroll-mt-6`} id="video" aria-labelledby="video-h">
      <SectionHeading id="video-h" p={p} display={display}>{heading}</SectionHeading>
      {/* A dark, accent-lit surround so the video reads as the centrepiece. */}
      <div className="rounded-3xl p-2 sm:p-5 lg:p-8" style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 65%, transparent), transparent 60%), color-mix(in srgb, ${accent} 24%, #0e1211)`, boxShadow: p.shadow }}>
      <div className={`mx-auto aspect-video overflow-hidden rounded-2xl bg-black ${wide ? "max-w-6xl" : ""}`}>
        <iframe
          src={src}
          title={c.video.title || "Video"}
          loading="lazy"
          className="h-full w-full"
          allow="fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        />
      </div>
      </div>
    </section>
  )
}

/** "Leave us a Google review" button, plus the rating the owner typed in (we never fetch or verify it). */
export function GoogleReviews({ c, p, accent, display, heading = "Our Google reviews", wide = false }: Common & { heading?: string; wide?: boolean }) {
  const g = c.googleReviews
  if (!c.show.googleReviews || (!g.url && !g.rating)) return null
  const filled = Math.round(g.rating)
  return (
    <section className={`${mt(wide)} scroll-mt-6`} id="rate" aria-labelledby="rate-h">
      <SectionHeading id="rate-h" p={p} display={display}>{heading}</SectionHeading>
      <div className={`flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border p-6 ${wide ? "lg:w-fit lg:gap-x-14 lg:p-8" : ""}`} style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        {g.rating > 0 && (
          <div>
            <p className="flex items-baseline gap-3">
              <span className={`${display} text-5xl font-semibold`}>{g.rating.toFixed(1)}</span>
              <span role="img" aria-label={`Rated ${g.rating.toFixed(1)} out of 5 on Google`} className="text-xl tracking-wider">
                {[1, 2, 3, 4, 5].map((n) => <span key={n} style={{ color: n <= filled ? accent : p.line }}>★</span>)}
              </span>
            </p>
            {g.count > 0 && <p className="mt-1 text-sm" style={{ color: p.muted }}>{g.count.toLocaleString("en-ZA")} Google reviews</p>}
          </div>
        )}
        {g.url && (
          <a href={g.url} target="_blank" rel="noopener noreferrer" className="inline-block rounded-xl px-6 py-3.5 text-[15px] font-bold" style={{ background: accent, color: onColor(accent, "#1A1410") }}>
            Leave a Google review
          </a>
        )}
      </div>
    </section>
  )
}

/** A gift-voucher or loyalty card: the owner's words, and a button that opens WhatsApp with their message ready. */
export function PerkCard({ c, p, accent, display, timezone, preview, wide = false }: Common & { timezone?: string; preview?: boolean; wide?: boolean }) {
  const k = c.perk
  if (!c.show.perk || !(k.title || k.text)) return null
  const href = waLink(c.whatsappNumber, k.message || `Hi, I'm interested in: ${k.title || "your offer"}`)
  return (
    <Timed schedule={k.schedule} timezone={timezone} preview={preview} what="voucher card">
      <section className={`${mt(wide)} scroll-mt-6`} id="perk" {...(k.title ? { "aria-labelledby": "perk-h" } : {})}>
        <div className={`relative grid items-center gap-8 overflow-hidden rounded-3xl p-7 text-white sm:grid-cols-[minmax(0,1fr)_auto] sm:p-10 ${wide ? "lg:p-14" : ""}`} style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 70%, transparent), transparent 65%), color-mix(in srgb, ${accent} 26%, #0e1211)`, boxShadow: p.shadow }}>
          <div className="[overflow-wrap:anywhere]">
            {k.title && <h2 id="perk-h" className={`${display} text-3xl font-semibold leading-tight tracking-tight sm:text-5xl`}>{k.title}</h2>}
            {k.text && <p className="mt-4 max-w-2xl whitespace-pre-line text-[17px] leading-relaxed text-white/80">{k.text}</p>}
            {href && (
              <a href={href} className="mt-7 inline-block rounded-full bg-white px-7 py-3.5 text-[15px] font-bold text-black">
                {k.buttonLabel || "Ask on WhatsApp"}
              </a>
            )}
          </div>
          <span className="hidden h-36 w-36 rotate-6 place-items-center rounded-3xl border-2 border-dashed border-white/40 bg-white/10 sm:grid" aria-hidden>
            <Gift size={64} strokeWidth={1.5} />
          </span>
        </div>
      </section>
    </Timed>
  )
}

/** A "download our menu / price list" button that opens the owner's own https link in a new tab. */
export function DownloadCard({ c, p, accent }: Omit<Common, "display">) {
  const d = c.download
  if (!c.show.download || !d.url) return null
  return (
    <section className="mt-10 scroll-mt-6" id="download">
      <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 rounded-2xl border px-5 py-4 text-[15px] font-semibold" style={{ background: p.card, borderColor: p.line, color: p.ink, boxShadow: p.shadow }}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M12 11v6M9.5 14.5 12 17l2.5-2.5" />
        </svg>
        <span>
          {d.label || "Download our price list"}
          <span className="block text-xs font-normal" style={{ color: p.muted }}>Opens in a new tab</span>
        </span>
      </a>
    </section>
  )
}

/**
 * Floating "chat with us" button, bottom corner. Tablet size and up only: every template already has a WhatsApp bar fixed
 * to the bottom of a phone screen, so the bubble would just sit on top of it. It's a plain wa.me link, so the page's
 * WhatsApp-tap counter sees it like any other WhatsApp button.
 */
export function WhatsAppBubble({ c }: { c: SiteContent }) {
  const href = c.show.whatsappBubble ? waLink(c.whatsappNumber, c.bubble.message || c.whatsappMessage || "Hi!") : null
  if (!href) return null
  return (
    <a
      href={href}
      aria-label={`${c.bubble.greeting} on WhatsApp`}
      className={`fixed bottom-5 z-30 hidden items-center gap-2 rounded-full py-3 pl-4 pr-5 text-sm font-bold shadow-xl sm:inline-flex ${c.bubble.side === "left" ? "left-5" : "right-5"}`}
      style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 20.5l1.6-5.4A8.4 8.4 0 1 1 21 11.5z" /></svg>
      {c.bubble.greeting}
    </a>
  )
}

/** The welcome offer pop-up (see ./OfferPopup). Draws nothing unless the owner switched it on and wrote something. */
export function SiteOfferPopup({ site, p, accent, preview = false }: { site: PublishedSite; p: Palette; accent: string; preview?: boolean }) {
  const c = site.content
  const o = c.popup
  if (!c.show.popup || !(o.title || o.text)) return null
  const message = o.message || `Hi, I'd like the offer: ${o.title || o.text}${o.code ? ` (code ${o.code})` : ""}`
  return <OfferPopup popup={o} href={waLink(c.whatsappNumber, message) ?? ""} timezone={site.timezone} preview={preview} p={p} accent={accent} accentInk={onColor(accent, "#1A1410")} />
}
