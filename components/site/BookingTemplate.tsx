// components/site/BookingTemplate.tsx
//
// The Booking & Queue landing page (salon, barber, clinic...). Server component. Services, prices and
// opening hours are the shop's real data (lib/site/load-site.ts). "Book now" and "Join the queue" go to
// the shop's existing /web page (WebLink), which already runs the real flow, so nothing is rebuilt here.
// There is deliberately no "people waiting" badge: the page is cached for minutes, and a stale count
// would mislead walk-ins.
//
// The owner chooses a look (theme) and which optional sections to show (shared-sections.tsx). Every
// optional section is off until switched on, and hides itself when it has nothing to show.

import { DM_Sans, Playfair_Display } from "next/font/google"
import { Fragment, type ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink } from "@/lib/site/types"
import { CustomSection, Faqs, Highlights, HowItWorks, MapEmbed, OfferBar, SiteAnnouncement, PALETTES, SocialLinks, Team, Testimonials, DownloadCard, GoogleReviews, PerkCard, SiteOfferPopup, TrustStrip, VideoSection, WhatsAppBubble } from "./shared-sections"
import { BeforeAfterSection, BookingPolicySection, BundlesSection } from "./booking-extras"
import { ServiceEstimate } from "./ServiceEstimate"
import { HeroPhoto, JsonLd, SiteLogo, WHATSAPP_GREEN, WHATSAPP_INK, mapsHref, money, onColor } from "./parts"
import { navOrderOf, resolveOrder, titleOf, type BlockId } from "@/lib/site/layout"
import { LiveStatus } from "./LiveStatus"
import { SignupSection } from "./signup-section"
import { WebLink } from "./WebLink"

const displayFont = Playfair_Display({ subsets: ["latin"], display: "swap" })
const body = DM_Sans({ subsets: ["latin"], display: "swap" })

export function BookingTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, accent } = site
  const p = PALETTES[c.theme]
  const display = displayFont.className
  const on = onColor(accent, "#2A1F1A")
  const hasPhoto = Boolean(c.heroImageUrl)
  const wa = waLink(c.whatsappNumber, c.whatsappMessage || "Hi, I'd like to book.")
  const showServices = c.show.services && site.services.length > 0
  const showServiceButtons = c.show.serviceButtons && (site.canBook || site.canQueue)
  const showHours = c.show.hours && site.businessHours.length > 0
  const showContact = c.show.contact && (c.address || wa)
  const showMap = c.show.map && Boolean(c.address)
  const showGallery = c.show.gallery && c.gallery.length > 0
  const showTeam = c.show.team && c.team.length > 0
  const showReviews = c.show.testimonials && c.testimonials.length > 0
  const answeredFaqs = c.faqs.filter((f) => f.q && f.a)
  const showFaqs = c.show.faqs && answeredFaqs.length > 0
  const showVisit = showHours || showContact || showMap
  const canAct = site.canBook || site.canQueue
  const label = buttonLabels(c.buttons, "booking")
  const primaryLabel = site.canBook ? label.book : label.queue

  // Business contact details captured when the shop was created (lib/site/load-site.ts).
  const bizEmail = site.email?.trim() || ""
  const bizPhone = site.phone?.trim() || ""
  const hasFooterContact = Boolean(bizEmail || bizPhone || c.address || wa)

  const btn = "inline-block rounded-xl px-6 py-3.5 text-[15px] font-bold"
  const card = "rounded-2xl border p-6"
  const cardStyle = { background: p.card, borderColor: p.line, boxShadow: p.shadow }
  const h2 = `${display} mb-5 text-3xl font-semibold tracking-tight sm:text-4xl`
  const kicker = "mb-2 text-xs font-semibold uppercase tracking-[0.2em]"

  // Section order and headings come from the owner's layout (lib/site/layout.ts); a blank layout = the order below.
  const blockOrder = resolveOrder("booking", c.layout.order)
  const navOrder = navOrderOf("booking", c.layout)
  const title = (id: BlockId) => titleOf("booking", c.layout, id)

  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    services: showServices && <a href="#services">Services</a>,
    team: showTeam && <a href="#team">Team</a>,
    reviews: showReviews && <a href="#reviews">Reviews</a>,
    faq: showFaqs && <a href="#faq">FAQ</a>,
    visit: showVisit && <a href="#visit">Visit</a>,
  }

  // "Book with Thandi": only for team members linked to a real, active staff member, only while the shop lets customers choose
  // (site.staff is empty otherwise), and only on WhatsApp, where the bot understands the sentence. It uses the staff member's
  // real name, so the bot always recognises them.
  const staffNames = new Map(site.staff.map((m) => [m.id, m.name]))
  const staffCta =
    c.show.staffPicker && site.canBook && c.whatsappNumber && staffNames.size > 0
      ? (m: { name: string; staffId: string }) => {
          const real = m.staffId ? staffNames.get(m.staffId) : undefined
          const href = real ? waLink(c.whatsappNumber, `Hi, I'd like to book with ${real}.`) : null
          return href ? (
            <a href={href} className="mt-3 block rounded-full px-3 py-2 text-sm font-bold" style={{ background: accent, color: on }}>
              {label.staffBook} {m.name}
            </a>
          ) : null
        }
      : undefined
  const showEstimates = c.show.serviceEstimates && site.canQueue && !preview

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    why: (
      <>
        <Highlights c={c} p={p} display={display} heading={title("why")} />
      </>
    ),
    how: (
      <>
        <HowItWorks c={c} p={p} accent={accent} display={display} canBook={site.canBook} canQueue={site.canQueue} heading={title("how")} />
      </>
    ),
    services: (
      <>
        {showServices && (
          <section className="mt-14 scroll-mt-6" id="services" aria-labelledby="services-h">
            <h2 id="services-h" className={h2}>{title("services")}</h2>
            <ul className="overflow-hidden rounded-2xl border" style={cardStyle}>
              {site.services.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t px-6 py-4 text-lg first:border-0" style={{ borderColor: p.soft }}>
                  <span className="min-w-0 flex-1">
                    {s.name}
                    {s.durationMinutes > 0 && <span className="ml-2 text-sm" style={{ color: p.muted }}>{s.durationMinutes} min</span>}
                  </span>
                  <b className="shrink-0">{money(s.price, site.currency)}</b>
                  {showServiceButtons && (
                    <span className="flex w-full gap-2 sm:w-auto">
                      {site.canBook && (
                        <WebLink slug={site.slug} query={`service=${encodeURIComponent(s.id)}&mode=booking`} className="flex-1 rounded-full px-4 py-2 text-center text-sm font-bold sm:flex-none" style={{ background: accent, color: on }}>
                          {label.serviceBook}<span className="sr-only"> {s.name}</span>
                        </WebLink>
                      )}
                      {site.canQueue && (
                        <WebLink slug={site.slug} query={`service=${encodeURIComponent(s.id)}&mode=queue`} className="flex-1 rounded-full border-2 px-4 py-1.5 text-center text-sm font-bold sm:flex-none" style={{ borderColor: accent, color: p.ink }}>
                          {label.serviceQueue}<span className="sr-only"> for {s.name}</span>
                        </WebLink>
                      )}
                    </span>
                  )}
                  {showEstimates && <ServiceEstimate slug={site.slug} durationMinutes={s.durationMinutes} color={p.muted} />}
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    ),
    team: (
      <>
        <Team c={c} p={p} accent={accent} display={display} heading={title("team")} cta={staffCta} />
      </>
    ),
    gallery: (
      <>
        {showGallery && (
          <section className="mt-14" aria-labelledby="gallery">
            <h2 id="gallery" className={h2}>{title("gallery")}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {c.gallery.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="" loading="lazy" className="h-36 w-full rounded-xl object-cover sm:h-44" />
              ))}
            </div>
          </section>
        )}
      </>
    ),
    reviews: (
      <>
        <Testimonials c={c} p={p} accent={accent} display={display} heading={title("reviews")} />
      </>
    ),
    faq: (
      <>
        <Faqs c={c} p={p} display={display} heading={title("faq")} />
      </>
    ),
    custom1: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={1} timezone={site.timezone} preview={preview} />
      </>
    ),
    custom2: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={2} timezone={site.timezone} preview={preview} />
      </>
    ),
    custom3: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={3} timezone={site.timezone} preview={preview} />
      </>
    ),
    trust: (
      <>
        <TrustStrip c={c} p={p} />
      </>
    ),
    video: (
      <>
        <VideoSection c={c} p={p} display={display} heading={title("video")} />
      </>
    ),
    rate: (
      <>
        <GoogleReviews c={c} p={p} accent={accent} display={display} heading={title("rate")} />
      </>
    ),
    perk: (
      <>
        <PerkCard c={c} p={p} accent={accent} display={display} timezone={site.timezone} preview={preview} />
      </>
    ),
    download: (
      <>
        <DownloadCard c={c} p={p} accent={accent} />
      </>
    ),
    bundles: (
      <>
        <BundlesSection site={site} p={p} accent={accent} display={display} heading={title("bundles")} bookLabel={label.bundleBook} queueLabel={label.bundleQueue} />
      </>
    ),
    results: (
      <>
        <BeforeAfterSection site={site} p={p} display={display} heading={title("results")} />
      </>
    ),
    policy: (
      <>
        <BookingPolicySection site={site} p={p} display={display} heading={title("policy")} />
      </>
    ),
    signup: (
      <>
        <SignupSection site={site} p={p} accent={accent} display={display} dark={false} preview={preview} heading={title("signup")} />
      </>
    ),
    visit: (
      <>
        {showVisit && (
          <section className="mt-14 grid scroll-mt-6 gap-5 sm:grid-cols-2" id="visit" aria-labelledby="visit-h">
            <h2 id="visit-h" className={`${h2} mb-0 sm:col-span-2`}>{title("visit")}</h2>
            {showHours && (
              <div className={card} style={cardStyle}>
                <p className={kicker} style={{ color: p.kicker }}>Opening hours</p>
                {site.businessHours.map((h, i) => (
                  <div key={i} className="flex justify-between gap-4 py-2 text-[15px]" style={{ color: p.muted }}>
                    <span>{h.label}</span>
                    <b style={{ color: p.ink }}>{h.value}</b>
                  </div>
                ))}
              </div>
            )}
            {showContact && (
              <div className={card} style={cardStyle}>
                {c.address && (
                  <>
                    <p className={kicker} style={{ color: p.kicker }}>Address</p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-2 inline-block text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                  </>
                )}
                {wa && <a href={wa} className={`${btn} mt-5 !block text-center`} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>{label.contact}</a>}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={p} />
          </section>
        )}
      </>
    ),
    // The "Ready when you are" call to action now lives inside the full-width footer below.
    cta: <></>,
  }

  return (
    <div className={`${body.className} relative min-h-screen overflow-x-hidden scroll-smooth`} style={{ background: p.bg, color: p.ink }}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={accent} timezone={site.timezone} preview={preview} />
      {/* Same layout as the Events page: menu bar + full-bleed hero fill one screen. Both run to the screen edges;
          the sections below keep the narrower centred column. */}
      <div className="relative flex min-h-svh flex-col">
        <nav className="flex w-full items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <span className={`${display} flex items-center gap-3 text-xl font-semibold`}>
            <SiteLogo site={site} />
            {site.name}
          </span>
          <span className="hidden items-center gap-6 text-sm sm:flex" style={{ color: p.muted }}>
            {navOrder.map((id) => <Fragment key={id}>{navLinks[id]}</Fragment>)}
            {canAct && (
              <WebLink slug={site.slug} className="rounded-full px-4 py-2 font-semibold" style={{ background: accent, color: on }}>
                {primaryLabel}
              </WebLink>
            )}
          </span>
        </nav>

        <header className="relative flex flex-1 flex-col justify-center overflow-hidden">
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          {hasPhoto ? (
            // Darkens the photo so white text stays readable on any picture.
            <div className="absolute inset-0" style={{ background: "linear-gradient(to top, rgba(0,0,0,.82), rgba(0,0,0,.6) 55%, rgba(0,0,0,.35))" }} aria-hidden />
          ) : (
            <>
              <div className="absolute inset-0" style={{ background: accent, opacity: 0.14 }} aria-hidden />
              <span className={`${display} pointer-events-none absolute right-12 top-1/2 hidden -translate-y-1/2 select-none text-[18rem] font-semibold leading-none sm:block`} style={{ color: accent, opacity: 0.25 }} aria-hidden>
                {site.name.trim().charAt(0).toUpperCase()}
              </span>
            </>
          )}
          <div className="relative flex w-full flex-col items-start px-5 py-14 text-left sm:px-8 sm:py-24 lg:px-12" style={hasPhoto ? { color: "#fff" } : undefined}>
            <div style={{ color: p.ink }}>
              <LiveStatus slug={site.slug} p={p} showOpen={c.show.openNow && !preview} showQueue={c.show.queueStatus && site.canQueue && !preview} />
            </div>
            <p className={kicker} style={{ color: hasPhoto ? "#fff" : p.kicker }}>Book · Queue · Walk in</p>
            <h1 className={`${display} max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl`}>{c.headline}</h1>
            {c.subheadline && <p className="mt-4 max-w-xl text-lg" style={hasPhoto ? { opacity: 0.9 } : { color: p.muted }}>{c.subheadline}</p>}
            <div className="mt-7 flex flex-wrap gap-3">
              {site.canBook && (
                <WebLink slug={site.slug} className={btn} style={{ background: accent, color: on }}>{label.book}</WebLink>
              )}
              {site.canQueue && (
                <WebLink slug={site.slug} className={`${btn} border-2`} style={{ borderColor: accent, color: hasPhoto ? "#fff" : p.ink }}>{label.queue}</WebLink>
              )}
              {!canAct && wa && (
                <a href={wa} className={btn} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>{label.contact}</a>
              )}
            </div>
          </div>
        </header>
      </div>

      <div className="relative mx-auto max-w-4xl px-5 pb-16">
        {c.about && <p className="mt-10 max-w-2xl text-lg leading-relaxed" style={{ color: p.muted }}>{c.about}</p>}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={p} />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={p} accent={accent} preview={preview} />
      </div>

      {/* Full-width footer: same edge-to-edge, left-aligned layout as the hero. Holds the call to action, the shop's
          contact details and the copyright / powered-by line. */}
      <footer className="w-full" style={{ background: p.band, color: p.onBand, borderTop: c.theme === "dark" ? `1px solid ${p.line}` : undefined }}>
        <div className="grid w-full gap-12 px-5 py-14 text-left sm:px-8 sm:py-20 lg:grid-cols-[1.4fr_1fr] lg:px-12">
          <div className="flex flex-col items-start">
            <h2 className={`${display} max-w-xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl`}>
              {canAct ? title("cta") : site.name}
            </h2>
            {canAct && (
              <WebLink slug={site.slug} className={`${btn} mt-7`} style={{ background: accent, color: on }}>
                {primaryLabel}
              </WebLink>
            )}
          </div>

          {hasFooterContact && (
            <div className="flex flex-col items-start gap-5 text-[15px]">
              <p className={`${kicker} !mb-0`} style={{ opacity: 0.7 }}>Contact</p>
              {bizEmail && (
                <div>
                  <p className="text-xs uppercase tracking-[0.15em]" style={{ opacity: 0.6 }}>Email</p>
                  <a className="underline-offset-4 hover:underline" href={`mailto:${bizEmail}`}>{bizEmail}</a>
                </div>
              )}
              {bizPhone && (
                <div>
                  <p className="text-xs uppercase tracking-[0.15em]" style={{ opacity: 0.6 }}>Phone</p>
                  <a className="underline-offset-4 hover:underline" href={`tel:${bizPhone.replace(/[^\d+]/g, "")}`}>{bizPhone}</a>
                </div>
              )}
              {c.address && (
                <div>
                  <p className="text-xs uppercase tracking-[0.15em]" style={{ opacity: 0.6 }}>Address</p>
                  <p className="leading-relaxed">{c.address}</p>
                  <a className="text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                </div>
              )}
              {wa && (
                <a href={wa} className={btn} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>{label.contact}</a>
              )}
            </div>
          )}
        </div>

        {/* pb-28 on mobile keeps this row clear of the fixed Book button */}
        <div
          className="flex w-full flex-col items-start justify-between gap-1 px-5 pb-28 pt-6 text-sm sm:flex-row sm:items-center sm:px-8 sm:pb-6 lg:px-12"
          style={{ borderTop: "1px solid color-mix(in srgb, currentColor 18%, transparent)" }}
        >
          <span style={{ opacity: 0.75 }}>© {new Date().getFullYear()} {site.name}</span>
          <span style={{ opacity: 0.75 }}>Powered by ZozoQueue</span>
        </div>
      </footer>

      {canAct && (
        <WebLink
          slug={site.slug}
          className="fixed inset-x-5 bottom-5 z-40 mx-auto block max-w-md rounded-2xl py-4 text-center text-base font-extrabold shadow-xl sm:hidden"
          style={{ background: accent, color: on }}
        >
          {primaryLabel}
        </WebLink>
      )}
      {!preview && <JsonLd site={site} hours={showHours ? site.businessHours : undefined} />}
      {!preview && showFaqs && (
        <script
          type="application/ld+json"
          // "<" is escaped so shop text can never close the script tag.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: answeredFaqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            }).replace(/</g, "\\u003c"),
          }}
        />
      )}
    </div>
  )
}
