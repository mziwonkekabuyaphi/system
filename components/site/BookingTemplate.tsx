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
import { BookingFooter, type FooterLink } from "./BookingFooter"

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

  const bizEmail = site.email?.trim() || ""
  const bizPhone = site.phone?.trim() || ""

  const btn = "inline-flex items-center justify-center rounded-full px-7 py-3.5 text-[15px] font-semibold tracking-tight transition active:scale-[0.98]"
  const card = "rounded-2xl border p-6 sm:p-7"
  const cardStyle = { background: p.card, borderColor: p.line, boxShadow: p.shadow }
  const h2 = `${display} mb-2 text-[1.85rem] font-semibold tracking-tight sm:text-4xl`
  const kicker = "mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em]"
  const sectionPad = "mt-16 scroll-mt-24 lg:mt-28"

  const blockOrder = resolveOrder("booking", c.layout.order)
  const navOrder = navOrderOf("booking", c.layout)
  const title = (id: BlockId) => titleOf("booking", c.layout, id)

  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    services: showServices && <a href="#services" className="transition hover:opacity-100" style={{ opacity: 0.75 }}>Services</a>,
    team: showTeam && <a href="#team" className="transition hover:opacity-100" style={{ opacity: 0.75 }}>Team</a>,
    reviews: showReviews && <a href="#reviews" className="transition hover:opacity-100" style={{ opacity: 0.75 }}>Reviews</a>,
    faq: showFaqs && <a href="#faq" className="transition hover:opacity-100" style={{ opacity: 0.75 }}>FAQ</a>,
    visit: showVisit && <a href="#visit" className="transition hover:opacity-100" style={{ opacity: 0.75 }}>Visit</a>,
  }

  const footerAnchors: Partial<Record<BlockId, FooterLink | false>> = {
    services: showServices && { href: "#services", label: "Services" },
    team: showTeam && { href: "#team", label: "Team" },
    reviews: showReviews && { href: "#reviews", label: "Reviews" },
    faq: showFaqs && { href: "#faq", label: "FAQ" },
    visit: Boolean(showVisit) && { href: "#visit", label: "Visit" },
  }
  const footerLinks = navOrder.map((id) => footerAnchors[id]).filter((l): l is FooterLink => Boolean(l))

  const staffNames = new Map(site.staff.map((m) => [m.id, m.name]))
  const staffCta =
    c.show.staffPicker && site.canBook && c.whatsappNumber && staffNames.size > 0
      ? (m: { name: string; staffId: string }) => {
          const real = m.staffId ? staffNames.get(m.staffId) : undefined
          const href = real ? waLink(c.whatsappNumber, `Hi, I'd like to book with ${real}.`) : null
          return href ? (
            <a href={href} className="mt-3 block rounded-full px-3 py-2 text-sm font-semibold" style={{ background: accent, color: on }}>
              {label.staffBook} {m.name}
            </a>
          ) : null
        }
      : undefined
  const showEstimates = c.show.serviceEstimates && site.canQueue && !preview

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    why: (
      <>
        <Highlights c={c} p={p} display={display} heading={title("why")} wide />
      </>
    ),
    how: (
      <>
        <HowItWorks c={c} p={p} accent={accent} display={display} canBook={site.canBook} canQueue={site.canQueue} heading={title("how")} wide />
      </>
    ),
    services: (
      <>
        {showServices && (
          <section className={sectionPad} id="services" aria-labelledby="services-h">
            <p className={kicker} style={{ color: p.kicker }}>
              Menu
            </p>
            <h2 id="services-h" className={h2}>
              {title("services")}
            </h2>
            <p className="mb-8 max-w-xl text-[15px] leading-relaxed" style={{ color: p.muted }}>
              Pick a service to book a time or join the queue.
            </p>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {site.services.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-col rounded-2xl border p-5 transition"
                  style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[1.05rem] font-semibold leading-snug tracking-tight">{s.name}</p>
                      {s.durationMinutes > 0 && (
                        <p className="mt-1 text-sm" style={{ color: p.muted }}>
                          {s.durationMinutes} min
                        </p>
                      )}
                    </div>
                    <b className="shrink-0 text-[1.05rem] tabular-nums tracking-tight">{money(s.price, site.currency)}</b>
                  </div>
                  {showServiceButtons && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {site.canBook && (
                        <WebLink
                          slug={site.slug}
                          query={`service=${encodeURIComponent(s.id)}&mode=booking`}
                          className="rounded-full px-4 py-2 text-center text-sm font-semibold"
                          style={{ background: accent, color: on }}
                        >
                          {label.serviceBook}
                          <span className="sr-only"> {s.name}</span>
                        </WebLink>
                      )}
                      {site.canQueue && (
                        <WebLink
                          slug={site.slug}
                          query={`service=${encodeURIComponent(s.id)}&mode=queue`}
                          className="rounded-full border px-4 py-2 text-center text-sm font-semibold"
                          style={{ borderColor: p.line, color: p.ink }}
                        >
                          {label.serviceQueue}
                          <span className="sr-only"> for {s.name}</span>
                        </WebLink>
                      )}
                    </div>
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
        <Team c={c} p={p} accent={accent} display={display} heading={title("team")} cta={staffCta} wide />
      </>
    ),
    gallery: (
      <>
        {showGallery && (
          <section className={sectionPad} aria-labelledby="gallery">
            <p className={kicker} style={{ color: p.kicker }}>
              Gallery
            </p>
            <h2 id="gallery" className={h2}>
              {title("gallery")}
            </h2>
            <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4">
              {c.gallery.map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={u}
                  src={u}
                  alt=""
                  loading="lazy"
                  className={`w-full rounded-2xl object-cover ${i === 0 ? "col-span-2 row-span-2 h-full min-h-[14rem] sm:min-h-[18rem]" : "h-36 sm:h-44 lg:h-48"}`}
                />
              ))}
            </div>
          </section>
        )}
      </>
    ),
    reviews: (
      <>
        <Testimonials c={c} p={p} accent={accent} display={display} heading={title("reviews")} wide />
      </>
    ),
    faq: (
      <>
        <Faqs c={c} p={p} accent={accent} display={display} heading={title("faq")} wide email={site.email} phone={site.phone} />
      </>
    ),
    custom1: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={1} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom2: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={2} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom3: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display} slot={3} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    trust: (
      <>
        <TrustStrip c={c} p={p} />
      </>
    ),
    video: (
      <>
        <VideoSection c={c} p={p} display={display} heading={title("video")} wide />
      </>
    ),
    rate: (
      <>
        <GoogleReviews c={c} p={p} accent={accent} display={display} heading={title("rate")} wide />
      </>
    ),
    perk: (
      <>
        <PerkCard c={c} p={p} accent={accent} display={display} timezone={site.timezone} preview={preview} wide />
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
          <section className={`${sectionPad} grid gap-4 sm:grid-cols-2 lg:grid-cols-3`} id="visit" aria-labelledby="visit-h">
            <div className="col-span-full mb-2">
              <p className={kicker} style={{ color: p.kicker }}>
                Find us
              </p>
              <h2 id="visit-h" className={h2}>
                {title("visit")}
              </h2>
            </div>
            {showHours && (
              <div className={card} style={cardStyle}>
                <p className={kicker} style={{ color: p.kicker }}>
                  Opening hours
                </p>
                <div className="mt-1 space-y-0.5">
                  {site.businessHours.map((h, i) => (
                    <div key={i} className="flex justify-between gap-4 py-2 text-[15px]" style={{ color: p.muted, borderTop: i ? `1px solid ${p.soft}` : undefined }}>
                      <span>{h.label}</span>
                      <b className="tabular-nums" style={{ color: p.ink }}>
                        {h.value}
                      </b>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {showContact && (
              <div className={card} style={cardStyle}>
                {c.address && (
                  <>
                    <p className={kicker} style={{ color: p.kicker }}>
                      Address
                    </p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-3 inline-block text-sm font-semibold underline underline-offset-4" href={mapsHref(site.name, c.address)}>
                      Open in Maps
                    </a>
                  </>
                )}
                {wa && (
                  <a href={wa} className={`${btn} mt-5 !flex w-full`} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                    {label.contact}
                  </a>
                )}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={p} />
          </section>
        )}
      </>
    ),
    cta: <></>,
  }

  return (
    <div id="top" className={`${body.className} relative min-h-screen overflow-x-hidden scroll-smooth antialiased`} style={{ background: p.bg, color: p.ink }}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={accent} timezone={site.timezone} preview={preview} />

      <div className="relative flex min-h-svh flex-col">
        {/* Sticky nav */}
        <nav
          className="sticky top-0 z-40 flex w-full items-center justify-between gap-4 border-b px-5 py-3.5 backdrop-blur-md sm:px-10 lg:px-16 xl:px-24"
          style={{
            background: `color-mix(in srgb, ${p.bg} 88%, transparent)`,
            borderColor: `color-mix(in srgb, ${p.line} 70%, transparent)`,
          }}
        >
          <span className={`${display} flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight sm:text-xl`}>
            <SiteLogo site={site} />
            <span className="truncate">{site.name}</span>
          </span>
          <span className="hidden items-center gap-7 text-sm font-medium sm:flex" style={{ color: p.ink }}>
            {navOrder.map((id) => (
              <Fragment key={id}>{navLinks[id]}</Fragment>
            ))}
            {canAct && (
              <WebLink slug={site.slug} className="rounded-full px-4 py-2 font-semibold" style={{ background: accent, color: on }}>
                {primaryLabel}
              </WebLink>
            )}
          </span>
        </nav>

        {/* Hero */}
        <header className="relative flex flex-1 flex-col justify-end overflow-hidden sm:justify-center">
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          {hasPhoto ? (
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(to top, rgba(0,0,0,.88) 0%, rgba(0,0,0,.55) 45%, rgba(0,0,0,.25) 100%)" }}
              aria-hidden
            />
          ) : (
            <>
              <div className="absolute inset-0" style={{ background: accent, opacity: 0.1 }} aria-hidden />
              <span
                className={`${display} pointer-events-none absolute -right-4 top-1/2 hidden -translate-y-1/2 select-none text-[16rem] font-semibold leading-none sm:block lg:text-[20rem]`}
                style={{ color: accent, opacity: 0.12 }}
                aria-hidden
              >
                {site.name.trim().charAt(0).toUpperCase()}
              </span>
            </>
          )}
          <div
            className="relative flex w-full flex-col items-start px-5 pb-14 pt-16 text-left sm:px-10 sm:pb-24 sm:pt-20 lg:px-16 xl:px-24"
            style={hasPhoto ? { color: "#fff" } : undefined}
          >
            <div className="mb-4" style={{ color: hasPhoto ? "#fff" : p.ink }}>
              <LiveStatus slug={site.slug} p={p} showOpen={c.show.openNow && !preview} showQueue={c.show.queueStatus && site.canQueue && !preview} />
            </div>
            <p className={kicker} style={{ color: hasPhoto ? "rgba(255,255,255,.75)" : p.kicker }}>
              Book · Queue · Walk in
            </p>
            <h1 className={`${display} max-w-3xl text-[2.35rem] font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl`}>
              {c.headline}
            </h1>
            {c.subheadline && (
              <p className="mt-5 max-w-xl text-base leading-relaxed sm:text-lg" style={hasPhoto ? { color: "rgba(255,255,255,.88)" } : { color: p.muted }}>
                {c.subheadline}
              </p>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              {site.canBook && (
                <WebLink slug={site.slug} className={btn} style={{ background: accent, color: on }}>
                  {label.book}
                </WebLink>
              )}
              {site.canQueue && (
                <WebLink
                  slug={site.slug}
                  className={`${btn} border-2`}
                  style={{ borderColor: hasPhoto ? "rgba(255,255,255,.55)" : accent, color: hasPhoto ? "#fff" : p.ink, background: hasPhoto ? "rgba(255,255,255,.08)" : "transparent" }}
                >
                  {label.queue}
                </WebLink>
              )}
              {!canAct && wa && (
                <a href={wa} className={btn} style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                  {label.contact}
                </a>
              )}
            </div>
          </div>
        </header>
      </div>

      <div className="relative w-full px-5 pb-24 sm:px-10 lg:px-16 lg:pb-32 xl:px-24">
        {c.about && (
          <p className="mt-12 max-w-2xl text-lg leading-relaxed sm:mt-16 sm:text-xl" style={{ color: p.muted }}>
            {c.about}
          </p>
        )}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={p} />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={p} accent={accent} preview={preview} />
      </div>

      <BookingFooter
        site={site}
        p={p}
        accent={accent}
        on={on}
        display={display}
        heading={canAct ? title("cta") : site.name}
        bookLabel={label.book}
        queueLabel={label.queue}
        contactLabel={label.contact}
        wa={wa}
        links={footerLinks}
        email={bizEmail}
        phone={bizPhone}
      />

      {canAct && (
        <WebLink
          slug={site.slug}
          className="fixed inset-x-4 bottom-4 z-40 mx-auto block max-w-md rounded-full py-3.5 text-center text-base font-semibold shadow-xl sm:hidden"
          style={{ background: accent, color: on, boxShadow: `0 12px 32px -8px color-mix(in srgb, ${accent} 55%, transparent)` }}
        >
          {primaryLabel}
        </WebLink>
      )}
      {!preview && <JsonLd site={site} hours={showHours ? site.businessHours : undefined} />}
      {!preview && showFaqs && (
        <script
          type="application/ld+json"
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
