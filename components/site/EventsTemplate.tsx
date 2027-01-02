// components/site/EventsTemplate.tsx
//
// The Events & Tables landing page. Server component. Events, ticket tiers and VVIP packages are the
// venue's real data (lib/site/load-site.ts), so adding an event in admin puts it on the site by itself
// (within the cache window, or at once on Publish). Tickets are sold on WhatsApp today, so every
// "Buy tickets" / "Reserve" button is a wa.me link that names the event or package.

import { Archivo, Bricolage_Grotesque, DM_Sans, Jost, Playfair_Display, Sora, Space_Grotesk, Space_Mono, Unbounded } from "next/font/google"
import { Fragment, type ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink } from "@/lib/site/types"
import { responsiveImage } from "@/lib/images/variants"
import { navOrderOf, resolveOrder, titleOf, type BlockId } from "@/lib/site/layout"
import { CalendarLinks, CountdownSection, LineupSection, PastEventsSection, VenueSection } from "./events-extras"
import { eventsLook, type EventsFont } from "./events-looks"
import { LiveStatus } from "./LiveStatus"
import { TicketCart } from "./TicketCart"
import { HeroPhoto, JsonLd, SiteLogo, WHATSAPP_GREEN, WHATSAPP_INK, mapsHref, money, onColor } from "./parts"
import { BookingFooter, type FooterLink } from "./BookingFooter"
import { CustomSection, Faqs, Highlights, MapEmbed, OfferBar, SiteAnnouncement, SocialLinks, Team, Testimonials, DownloadCard, GoogleReviews, PerkCard, SiteOfferPopup, TrustStrip, VideoSection, WhatsAppBubble } from "./shared-sections"

// One pair of fonts per look. Next requires every font loader call to be assigned to its own module-level const, so they are
// listed one by one. The original look's fonts load with the page; the others are only fetched when a page uses them (preload: false).
const nightDisplay = Unbounded({ subsets: ["latin"], display: "swap" })
const nightBody = Space_Grotesk({ subsets: ["latin"], display: "swap" })
const goldDisplay = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false })
const goldBody = Jost({ subsets: ["latin"], display: "swap", preload: false })
const festivalDisplay = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", preload: false })
const festivalBody = Archivo({ subsets: ["latin"], display: "swap", preload: false })
const warehouseDisplay = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], display: "swap", preload: false })
const auroraDisplay = Sora({ subsets: ["latin"], display: "swap", preload: false })
const auroraBody = DM_Sans({ subsets: ["latin"], display: "swap", preload: false })
const FONTS: Record<EventsFont, { display: { className: string }; body: { className: string } }> = {
  night: { display: nightDisplay, body: nightBody },
  gold: { display: goldDisplay, body: goldBody },
  festival: { display: festivalDisplay, body: festivalBody },
  warehouse: { display: warehouseDisplay, body: nightBody },
  aurora: { display: auroraDisplay, body: auroraBody },
}

/** A tier is "almost gone" at this many tickets or fewer. Only shown when the owner switches "Tickets left" on. */
const LOW_STOCK = 10

export function EventsTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, accent, timezone } = site
  const on = onColor(accent)
  const label = buttonLabels(c.buttons, "events")
  const wa = (msg: string) => waLink(c.whatsappNumber, msg)
  const generalWa = wa(c.whatsappMessage || "Hi, I'd like to book.")
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-ZA", { ...o, timeZone: timezone }).format(new Date(iso))
  const day = (iso: string) => fmt(iso, { day: "2-digit" })
  const mon = (iso: string) => fmt(iso, { month: "short" }).toUpperCase()
  const when = (iso: string) => fmt(iso, { weekday: "long", hour: "2-digit", minute: "2-digit", hour12: false })

  const showEvents = c.show.events
  const showPackages = c.show.packages && site.packages.length > 0
  const showGallery = c.show.gallery && c.gallery.length > 0
  const showHours = c.show.hours && c.hours.length > 0
  const showContact = c.show.contact && (c.address || generalWa)
  const showMap = c.show.map && Boolean(c.address)
  const showFind = showHours || showContact || showMap
  const showTeam = c.show.team && c.team.length > 0
  const showReviews = c.show.testimonials && c.testimonials.length > 0
  const answeredFaqs = c.faqs.filter((f) => f.q && f.a)
  const showFaqs = c.show.faqs && answeredFaqs.length > 0
  const next = site.events[0]

  // The look the owner picked (Settings > Website > Look). Everything below draws from it; what each section says and does never changes.
  const look = eventsLook(c.eventsLook)
  const pal = look.pal
  const fonts = FONTS[look.font]
  const displayCls = `${fonts.display.className} ${look.displayExtra}`.trim()
  const hero = look.hero
  const hasPhoto = Boolean(c.heroImageUrl)
  // The hero copy always reads from the left edge, in line with the column below, whatever the look's own alignment says.
  /** Text on the hero: the poster look prints on the accent colour (or on its dark photo overlay); the others use the page ink. */
  const heroInk = hero.kind === "poster" ? (hasPhoto ? hero.onPhoto : on) : undefined
  /** Accent used as TEXT: pale accents vanish on a white card, so the light look prints in ink instead. */
  const accentText = look.accentAsText ? accent : pal.ink
  const green = look.btn.style(WHATSAPP_GREEN, WHATSAPP_INK)

  const btn = look.btn.className
  const btnStyle = look.btn.style(accent, on)
  const card = look.card.className
  const cardStyle = look.card.style
  const h2 = `${displayCls} mb-6 text-2xl font-bold tracking-tight sm:text-3xl`
  const kicker = "mb-2 text-xs font-semibold uppercase tracking-[0.2em]"
  const skin = {
    p: pal,
    btnClass: btn,
    btnStyle,
    sendStyle: green,
    panelClass: look.panel.className,
    panelBg: look.panel.background,
    panelBorder: look.panel.border,
    stepClass: look.panel.stepClassName,
    stepBorder: look.panel.stepBorder,
  }

  // Section order and headings come from the owner's layout (lib/site/layout.ts); a blank layout = the order below.
  const blockOrder = resolveOrder("events", c.layout.order)
  const navOrder = navOrderOf("events", c.layout)
  const title = (id: BlockId) => titleOf("events", c.layout, id)

  const navA = "hover:opacity-70"
  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    events: showEvents && <a href="#events" className={navA}>Events</a>,
    tables: showPackages && <a href="#tables" className={navA}>Tables</a>,
    team: showTeam && <a href="#team" className={navA}>Team</a>,
    reviews: showReviews && <a href="#reviews" className={navA}>Reviews</a>,
    faq: showFaqs && <a href="#faq" className={navA}>FAQ</a>,
    visit: showFind && <a href="#visit" className={navA}>Find us</a>,
  }

  // Footer "Explore" column: the same sections as the menu bar, in the same order.
  const footerAnchors: Partial<Record<BlockId, FooterLink | false>> = {
    events: showEvents && { href: "#events", label: "Events" },
    tables: showPackages && { href: "#tables", label: "Tables" },
    team: showTeam && { href: "#team", label: "Team" },
    reviews: showReviews && { href: "#reviews", label: "Reviews" },
    faq: showFaqs && { href: "#faq", label: "FAQ" },
    visit: Boolean(showFind) && { href: "#visit", label: "Find us" },
  }
  const footerLinks = navOrder.map((id) => footerAnchors[id]).filter((l): l is FooterLink => Boolean(l))

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    events: (
      <>
        {showEvents && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="events" aria-labelledby="events-h">
            <h2 id="events-h" className={h2}>{title("events")}</h2>
            {site.events.length === 0 ? (
              <p className={card} style={{ ...cardStyle, color: pal.muted }}>No events on sale right now. Check back soon.</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {site.events.map((e, index) => {
                  const link = wa(`Hi, I'd like tickets for ${e.name}.`)
                  const onSale = e.tickets.filter((t) => !t.soldOut)
                  // The banner is shown whole (16:9, the shape it is cropped to in admin): full width on a phone and for the
                  // next event, beside the details for the rest. Events without one keep the plain card.
                  const side = index > 0
                  return (
                    <article key={e.id} className={`${card} flex flex-col overflow-hidden !p-0 ${side ? "sm:flex-row" : "lg:col-span-2 lg:flex-row"}`} style={cardStyle}>
                      {e.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          {...responsiveImage(e.imageUrl)}
                          // The next event gets a bigger banner (36rem) beside its details on desktop; 20rem beside the details for the rest.
                          sizes={side ? "(min-width: 640px) 20rem, 100vw" : "(min-width: 1024px) 36rem, 100vw"}
                          alt={`Banner for ${e.name}`}
                          loading={index === 0 ? "eager" : "lazy"}
                          decoding="async"
                          className={`aspect-video w-full object-cover ${side ? "sm:w-80 sm:shrink-0 sm:self-start" : "lg:w-[36rem] lg:shrink-0 lg:self-start"}`}
                        />
                      )}
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-5 p-5">
                        <div className={`${look.date.className} ${look.dateDisplay ? displayCls : ""}`} style={look.date.style(accent, on)}>
                          <span className="block text-3xl leading-none">{day(e.startTime)}</span>
                          <small className="text-xs tracking-wider">{mon(e.startTime)}</small>
                        </div>
                        <div className="min-w-[200px] flex-1">
                          <h3 className={`text-lg font-bold ${look.dateDisplay ? displayCls : ""}`}>{e.name}</h3>
                          <p className="mt-1 text-sm" style={{ color: pal.muted }}>
                            {when(e.startTime)}
                            {e.location ? ` · ${e.location}` : ""}
                          </p>
                          {e.tickets.length > 0 && (
                            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: look.text2 }}>
                              {e.tickets.map((t) => (
                                <span key={t.id} className={t.soldOut ? "opacity-60" : ""}>
                                  {t.name} <b>{t.soldOut ? "sold out" : money(t.price, site.currency)}</b>
                                  {c.show.ticketsLeft && !t.soldOut && t.left !== null && t.left <= LOW_STOCK && (
                                    <span className="ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: accent, color: on }}>Only {t.left} left</span>
                                  )}
                                </span>
                              ))}
                            </p>
                          )}
                          <CalendarLinks site={site} event={e} p={pal} />
                        </div>
                        {link && onSale.length > 0 ? (
                          <TicketCart
                            slug={site.slug}
                            eventName={e.name}
                            tickets={e.tickets}
                            currency={site.currency}
                            waNumber={c.whatsappNumber}
                            skin={skin}
                            openLabel={label.tickets}
                            sendLabel={label.ticketSend}
                            fallbackHref={link}
                          />
                        ) : (
                          e.tickets.length > 0 && onSale.length === 0 && (
                            <span className="flex flex-col items-end gap-2">
                              <span className="text-sm font-semibold" style={{ color: pal.muted }}>Sold out</span>
                              {c.show.waitlist && wa(`Hi, please add me to the waitlist for ${e.name}.`) && (
                                <a href={wa(`Hi, please add me to the waitlist for ${e.name}.`)!} className={btn} style={btnStyle}>
                                  {label.waitlist}<span className="sr-only"> for {e.name}</span>
                                </a>
                              )}
                            </span>
                          )
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}
      </>
    ),
    tables: (
      <>
        {showPackages && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="tables" aria-labelledby="tables-h">
            <h2 id="tables-h" className={h2}>{title("tables")}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {site.packages.map((p) => {
                const link = wa(`Hi, I'd like to reserve the ${p.name}${p.eventName ? ` for ${p.eventName}` : ""}.`)
                return (
                  <article key={p.id} className={`${card} flex flex-col overflow-hidden !p-0`} style={cardStyle}>
                    {(p.imageUrl || p.eventImageUrl) && (
                      // Its own picture, else the event's banner, so a table never shows an empty strip. Same 16:9 as the banner.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img {...responsiveImage(p.imageUrl || p.eventImageUrl || "")} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" alt={p.imageUrl ? p.name : `Banner for ${p.eventName ?? p.name}`} loading="lazy" decoding="async" className="aspect-video w-full object-cover" />
                    )}
                    <div className="flex flex-1 flex-col p-5">
                      <h3 className={`text-lg font-bold ${look.dateDisplay ? displayCls : ""}`}>{p.name}</h3>
                      <p className="mt-1 text-sm" style={{ color: pal.muted }}>
                        {p.eventName}
                        {p.seats ? ` · Seats ${p.seats}` : ""}
                      </p>
                      <p className={`mt-3 text-2xl font-extrabold ${look.dateDisplay ? displayCls : ""}`} style={{ color: accentText }}>
                        {money(p.price, site.currency)}
                      </p>
                      {p.tabCredit > 0 && <p className="text-sm" style={{ color: look.text2 }}>includes {money(p.tabCredit, site.currency)} bar tab</p>}
                      {p.description && <p className="mt-2 text-sm" style={{ color: look.text2 }}>{p.description}</p>}
                      {p.benefits.length > 0 && (
                        <ul className="mt-2 list-disc pl-5 text-sm" style={{ color: look.text2 }}>
                          {p.benefits.map((b, i) => <li key={i}>{b}</li>)}
                        </ul>
                      )}
                      {link && <a href={link} className={`${btn} mt-5 self-start`} style={btnStyle}>{label.reserve}</a>}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )}
      </>
    ),
    why: (
      <>
        <Highlights accent={accent} c={c} p={pal} display={displayCls} kicker="The night" heading={title("why")} wide />
      </>
    ),
    team: (
      <>
        <Team c={c} p={pal} accent={accent} display={displayCls} kicker="The crew" heading={title("team")} wide />
      </>
    ),
    gallery: (
      <>
        {showGallery && (
          <section className="mt-14 lg:mt-24" aria-labelledby="gallery">
            <h2 id="gallery" className={h2}>{title("gallery")}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {c.gallery.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="" loading="lazy" className={`h-36 w-full object-cover sm:h-44 ${look.media}`} style={{ borderColor: pal.line }} />
              ))}
            </div>
          </section>
        )}
      </>
    ),
    reviews: (
      <>
        <Testimonials c={c} p={pal} accent={accent} display={displayCls} heading={title("reviews")} wide />
      </>
    ),
    faq: (
      <>
        <Faqs c={c} p={pal} accent={accent} display={displayCls} heading={title("faq")} wide email={site.email} phone={site.phone} />
      </>
    ),
    custom1: (
      <>
        <CustomSection c={c} p={pal} accent={accent} display={displayCls} slot={1} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom2: (
      <>
        <CustomSection c={c} p={pal} accent={accent} display={displayCls} slot={2} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom3: (
      <>
        <CustomSection c={c} p={pal} accent={accent} display={displayCls} slot={3} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    trust: (
      <>
        <TrustStrip c={c} p={pal} accent={accent} />
      </>
    ),
    video: (
      <>
        <VideoSection accent={accent} c={c} p={pal} display={displayCls} heading={title("video")} wide />
      </>
    ),
    rate: (
      <>
        <GoogleReviews c={c} p={pal} accent={accent} display={displayCls} heading={title("rate")} wide />
      </>
    ),
    perk: (
      <>
        <PerkCard c={c} p={pal} accent={accent} display={displayCls} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    download: (
      <>
        <DownloadCard c={c} p={pal} accent={accent} />
      </>
    ),
    countdown: (
      <>
        <CountdownSection site={site} accent={accent} p={pal} />
      </>
    ),
    lineup: (
      <>
        <LineupSection site={site} accent={accent} display={displayCls} p={pal} heading={title("lineup")} />
      </>
    ),
    past: (
      <>
        <PastEventsSection site={site} display={displayCls} p={pal} heading={title("past")} />
      </>
    ),
    venue: (
      <>
        <VenueSection site={site} accent={accent} display={displayCls} p={pal} heading={title("venue")} />
      </>
    ),
    visit: (
      <>
        {showFind && (
          <section className="mt-14 lg:mt-24 grid scroll-mt-6 gap-4 sm:grid-cols-2 lg:grid-cols-3" id="visit" aria-labelledby="visit-h">
            <h2 id="visit-h" className={`${h2} mb-1 col-span-full`}>{title("visit")}</h2>
            {showHours && (
              <div className={card} style={cardStyle}>
                <p className={kicker} style={{ color: accentText }}>Opening hours</p>
                {c.hours.map((h, i) => (
                  <div key={i} className="flex justify-between gap-4 py-1.5 text-[15px]" style={{ color: pal.muted }}>
                    <span>{h.label}</span>
                    <b style={{ color: pal.ink }}>{h.value}</b>
                  </div>
                ))}
              </div>
            )}
            {showContact && (
              <div className={card} style={cardStyle}>
                {c.address && (
                  <>
                    <p className={kicker} style={{ color: accentText }}>Address</p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-2 inline-block text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                  </>
                )}
                {generalWa && (
                  <a href={generalWa} className={`${btn} mt-5 !block text-center`} style={green}>{label.contact}</a>
                )}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={pal} />
          </section>
        )}
      </>
    ),
  }

  return (
    <div id="top" className={`${fonts.body.className} relative min-h-screen overflow-x-hidden scroll-smooth`} style={{ background: pal.bg, color: pal.ink }} data-events-look={look.id}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={accent} timezone={site.timezone} preview={preview} />
      <div className="pointer-events-none absolute inset-x-0 top-0" style={look.backdrop(accent)} aria-hidden />

      {/* Menu bar + full-bleed hero fill one screen: the hero stretches to both screen edges and takes whatever height the menu bar leaves. The menu bar and hero copy hug the real screen edges (shop name far left, links far right); the sections below keep the narrower column. */}
      <div className="relative flex min-h-svh flex-col">
        <div className="relative w-full px-5 sm:px-8 lg:px-12">
        <nav className="flex items-center justify-between py-5">
          <span className={`flex items-center gap-3 text-lg font-bold ${look.dateDisplay ? displayCls : ""}`}>
            <SiteLogo site={site} />
            {site.name}
          </span>
          <span className="hidden items-center gap-6 text-sm sm:flex" style={{ color: pal.muted }}>
            {navOrder.map((id) => <Fragment key={id}>{navLinks[id]}</Fragment>)}
            {generalWa && <a href={generalWa} className={`${btn} !px-4 !py-2`} style={btnStyle}>{label.nav}</a>}
          </span>
        </nav>
        </div>

        {/* The look's own colours, photo shading and decorations are kept; only its card shape (rounding, border, shadow) is dropped so it can run edge to edge. */}
        <header className={`relative flex flex-1 flex-col justify-center overflow-hidden ${hero.box.className} !m-0 !rounded-none !border-0 !shadow-none`} style={hero.box.style(accent, on)}>
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          {hasPhoto && <div className="absolute inset-0" style={{ background: `linear-gradient(to top, ${hero.fade}, ${hero.fade}99 55%, transparent)` }} aria-hidden />}
          {hero.kind === "grid" && (
            <>
              <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} aria-hidden />
              <div className="absolute inset-0 opacity-70" style={{ backgroundImage: "linear-gradient(rgba(233,238,229,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(233,238,229,.045) 1px, transparent 1px)", backgroundSize: "28px 28px" }} aria-hidden />
            </>
          )}
          {hero.kind === "poster" && !hasPhoto && (
            <>
              <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full border-2" style={{ borderColor: pal.ink, opacity: 0.25 }} aria-hidden />
              <div className="absolute -right-4 top-6 h-28 w-28 rounded-full border-2" style={{ borderColor: pal.ink, opacity: 0.25 }} aria-hidden />
            </>
          )}
          <div className="relative flex w-full flex-col items-start px-5 py-14 text-left sm:px-8 sm:py-24 lg:px-12" style={heroInk ? { color: heroInk } : undefined}>
            <LiveStatus slug={site.slug} p={look.heroPills} showOpen={c.show.openNow && !preview} showQueue={false} />
            {hero.kind === "frame" && <p className="mb-4 text-lg tracking-[0.6em]" style={{ color: pal.kicker }} aria-hidden>✦</p>}
            <p className={`${hero.kicker.className} !text-left`} style={hero.kicker.style(accent, on)}>
              {hero.kickerPrefix}
              {next ? `Next up · ${day(next.startTime)} ${mon(next.startTime)}` : "Events & tables"}
            </p>
            <h1 className={`${displayCls} ${hero.headline} !text-left`}>{c.headline}</h1>
            {c.subheadline && <p className="mt-4 max-w-xl text-left text-lg" style={heroInk ? { opacity: 0.9 } : { color: pal.muted }}>{c.subheadline}</p>}
            {generalWa && (
              <a href={generalWa} className={`${btn} mt-7 !px-6 !py-3.5 !text-base`} style={green}>
                {label.main}
              </a>
            )}
          </div>
        </header>
      </div>

      <div className="relative w-full px-5 pb-16 sm:px-8 lg:px-12">
        {c.about && <p className="mt-10 max-w-2xl text-lg leading-relaxed" style={{ color: look.text2 }}>{c.about}</p>}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={pal} />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={pal} accent={accent} preview={preview} />
      </div>

      <BookingFooter
        site={site} p={pal} accent={accent} on={on} display={displayCls}
        heading={showEvents || generalWa ? "See you on the night" : site.name}
        sub={generalWa ? "Get your tickets or ask about a table on WhatsApp." : ""}
        bookLabel="" queueLabel="" contactLabel={label.main}
        links={footerLinks} email={site.email?.trim() || ""} phone={site.phone?.trim() || ""} wa={generalWa}
        actions={
          <>
            {generalWa && <a href={generalWa} className={btn} style={green}>{label.main}</a>}
            {showEvents && site.events.length > 0 && <a href="#events" className={btn} style={btnStyle}>See events</a>}
          </>
        }
      />

      {generalWa && (
        <a href={generalWa} className={`${btn} fixed inset-x-5 bottom-5 z-40 mx-auto !block max-w-md !py-4 text-center !text-base shadow-xl sm:hidden`} style={green}>
          {label.main}
        </a>
      )}
      {!preview && <JsonLd site={site} hours={showHours ? c.hours : undefined} />}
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
