// components/site/BookingFooter.tsx
//
// Full-width footer shared by all four templates (Booking & Queue passes no `actions`; the others bring their own buttons). Same edge-to-edge, left-aligned layout as the hero (never a centred
// strip). Top: the "Ready when you are" call to action with the real buttons and opening hours. Middle: shop, links, address
// and contact. Bottom: the copyright / powered-by line. The shop name is an oversized wordmark behind all of it.
//
// Everything is read from the shop's own data. Any piece the shop has not filled in is left out (no empty headings), and all
// colours come from the theme band + accent, so it works on every look the owner can pick. Server component.

import type { ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { PALETTES } from "./shared-sections"
import { WHATSAPP_GREEN, WHATSAPP_INK, mapsHref } from "./parts"
import { WebLink } from "./WebLink"

type Palette = (typeof PALETTES)[keyof typeof PALETTES]

export type FooterLink = { href: string; label: string }

type Props = {
  site: PublishedSite
  p: Palette
  accent: string
  /** Text colour that is readable on the accent colour. */
  on: string
  /** Playfair class name from the template. */
  display: string
  heading: string
  bookLabel: string
  queueLabel: string
  contactLabel: string
  /** wa.me link, or null/empty when the shop has no WhatsApp number. */
  wa?: string | null
  /** Anchor links to the sections the page really has, in the owner's order. */
  links: FooterLink[]
  email: string
  phone: string
  /** Replaces the Book / Queue buttons (Shisha, Events, Orders). Also hides the booking and queue counters. */
  actions?: ReactNode
  /** Replaces the line under the heading. */
  sub?: string
}

// currentColor mixes keep every hairline and muted text right on light and dark bands alike.
const line = "color-mix(in srgb, currentColor 16%, transparent)"
const soft = (pct: number) => `color-mix(in srgb, currentColor ${pct}%, transparent)`

function Icon({ name }: { name: "mail" | "phone" | "pin" | "chat" | "up" }) {
  const paths: Record<typeof name, ReactNode> = {
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
    pin: (
      <>
        <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
    up: <path d="M12 19V5m-6 6 6-6 6 6" />,
  }
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  )
}

function Row({ icon, label, value, href, tint }: { icon: "mail" | "phone" | "pin" | "chat"; label: string; value: string; href: string; tint?: string }) {
  return (
    <a href={href} className="group flex items-start gap-3.5">
      <span className="mt-0.5 shrink-0" style={tint ? { color: tint } : { opacity: 0.7 }}>
        <Icon name={icon} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm" style={{ opacity: 0.6 }}>{label}</span>
        <span className="block break-words text-[15px] underline-offset-4 group-hover:underline">{value}</span>
      </span>
    </a>
  )
}

/** "More than" wording: round DOWN to a friendly milestone so the claim is always true. Too small to brag about = null. */
function milestone(n: number | null | undefined): string | null {
  if (!n || n < 10) return null
  const step = n < 100 ? 10 : n < 1000 ? 100 : n < 10000 ? 500 : 1000
  return (Math.floor(n / step) * step).toLocaleString("en-US")
}

export function BookingFooter({ site, p, accent, on, display, heading, bookLabel, queueLabel, contactLabel, wa, links, email, phone, actions, sub: subText }: Props) {
  const c = site.content
  const canAct = site.canBook || site.canQueue
  const year = new Date().getFullYear()
  const name = site.name.trim() || "Shop"
  const hasContact = Boolean(email || phone || wa)
  const bookedCount = !actions && site.canBook ? milestone(site.stats?.bookings) : null
  const queuedCount = !actions && site.canQueue ? milestone(site.stats?.queue) : null
  const counters = [
    bookedCount && { n: bookedCount, label: "people booked with us" },
    queuedCount && { n: queuedCount, label: "people served through the queue" },
  ].filter((x): x is { n: string; label: string } => Boolean(x))

  const sub = subText ?? (
    site.canBook && site.canQueue
      ? "Pick a time that suits you, or join the walk-in queue from your phone."
      : site.canBook
        ? "Pick a time that suits you and we'll have your spot ready."
        : site.canQueue
          ? "Join the walk-in queue from your phone and skip the standing around."
          : "Message us and we'll get you sorted.")

  // Sized so the whole name fits on one line (the display face averages roughly 0.55em per letter); long names clip off the edge on purpose.
  const wordmarkVw = Math.max(5, Math.min(18, 175 / Math.max(name.length, 1)))

  const primaryBtn = "inline-flex items-center justify-center rounded-xl px-7 py-4 text-base font-bold transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
  const colHead = "mb-5 text-sm font-semibold"

  return (
    <footer className="relative w-full overflow-hidden" style={{ background: p.band, color: p.onBand }} aria-label={`${name} footer`}>
      {/* One accent line across the top is the only decoration; the brand colour does the rest. */}
      <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: accent }} aria-hidden />

      <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60rem 32rem at 85% 0%, color-mix(in srgb, ${accent} 30%, transparent), transparent 70%)` }} aria-hidden />

      {/* The one big gesture: the shop's name, huge, as the footer's background. It sits behind everything (z-0), pinned to the
          bottom-left, and runs off the right edge for long names. Low opacity keeps the text on top readable on every theme. */}
      <div
        className={`${display} pointer-events-none absolute bottom-0 left-0 select-none whitespace-nowrap px-5 font-semibold leading-[0.8] tracking-tight sm:px-8 lg:px-12`}
        style={{ fontSize: `${wordmarkVw}vw`, color: accent, opacity: 0.16, transform: "translateY(12%)" }}
        aria-hidden
      >
        {name}
      </div>

      <div className="relative z-10 w-full px-5 sm:px-8 lg:px-12">
        {/* Call to action */}
        <div className="grid gap-12 pb-16 pt-16 sm:pb-20 sm:pt-24 lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-20">
          <div className="flex flex-col items-start text-left">
            <h2 className={`${display} max-w-3xl text-5xl font-semibold leading-[1.02] tracking-tight sm:text-7xl`}>{heading}</h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed" style={{ opacity: 0.75 }}>{sub}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              {actions ?? (
                <>
                  {site.canBook && (
                    <WebLink slug={site.slug} className={primaryBtn} style={{ background: accent, color: on, boxShadow: `0 14px 34px -14px ${accent}` }}>
                      {bookLabel}
                    </WebLink>
                  )}
                  {site.canQueue && (
                    <WebLink
                      slug={site.slug}
                      className={`${primaryBtn} border-2`}
                      style={site.canBook ? { borderColor: soft(35), color: "inherit" } : { background: accent, color: on, borderColor: accent, boxShadow: `0 14px 34px -14px ${accent}` }}
                    >
                      {queueLabel}
                    </WebLink>
                  )}
                  {!canAct && wa && (
                    <a href={wa} className={primaryBtn} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                      {contactLabel}
                    </a>
                  )}
                </>
              )}
            </div>
          </div>

          {counters.length > 0 && (
            <div className="flex flex-wrap items-end gap-x-14 gap-y-8 text-left lg:justify-self-end">
              {counters.map((x) => (
                <div key={x.label}>
                  <p className="text-sm" style={{ opacity: 0.6 }}>More than</p>
                  <p className={`${display} text-6xl font-semibold leading-none tracking-tight sm:text-7xl`}>{x.n}</p>
                  <p className="mt-3 max-w-[14rem] text-[15px] leading-snug" style={{ opacity: 0.75 }}>{x.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shop, links, address, contact */}
        <div className="grid gap-12 border-t py-14 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr" style={{ borderColor: line }}>
          {links.length > 0 && (
            <nav aria-label="Explore" className="text-left">
              <p className={colHead} style={{ opacity: 0.6 }}>Explore</p>
              <ul className="space-y-3 text-[15px]">
                {links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="underline-offset-4 hover:underline">{l.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {c.address && (
            <div className="text-left">
              <p className={colHead} style={{ opacity: 0.6 }}>Find us</p>
              <Row icon="pin" label="Address" value={c.address} href={mapsHref(site.name, c.address)} />
            </div>
          )}

          {hasContact && (
            <div className="text-left">
              <p className={colHead} style={{ opacity: 0.6 }}>Get in touch</p>
              <div className="space-y-5">
                {email && <Row icon="mail" label="Email" value={email} href={`mailto:${email}`} />}
                {phone && <Row icon="phone" label="Call" value={phone} href={`tel:${phone.replace(/[^\d+]/g, "")}`} />}
                {wa && <Row icon="chat" label="WhatsApp" value="Message us" href={wa} tint={WHATSAPP_GREEN} />}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sits over the wordmark, so no background of its own. The mobile Book button is fixed to the bottom of the screen, so this row gets extra bottom padding there. */}
      <div className="relative z-10 w-full border-t px-5 pb-28 pt-6 sm:px-8 sm:pb-6 lg:px-12" style={{ borderColor: line }}>
        <div className="flex flex-col items-start justify-between gap-3 text-sm sm:flex-row sm:items-center" style={{ opacity: 0.8 }}>
          <span>© {year} {name}. All rights reserved.</span>
          <span className="flex items-center gap-6">
            {!site.removePoweredBy && <span>Powered by {site.template === "booking" ? "ZozoQueue" : "ZozoApp"}</span>}
            <a href="#top" className="inline-flex items-center gap-2 underline-offset-4 hover:underline">
              <Icon name="up" />
              Back to top
            </a>
          </span>
        </div>
      </div>
    </footer>
  )
}
