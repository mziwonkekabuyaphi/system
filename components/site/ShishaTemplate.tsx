// components/site/ShishaTemplate.tsx
//
// The Shisha Lounge landing page. A server component: no JS needed to read it, so it is fast and
// cacheable. The menu and areas are the shop's real data (see lib/site/load-site.ts); the words
// come from the owner's published content. "Order on WhatsApp" is a plain wa.me link.
//
// Like the Booking & Queue page, the owner picks a look (theme) and switches optional sections on. Every
// optional section is OFF until switched on, so pages published before these existed look exactly as before,
// and a section left empty doesn't render. Reused from shared-sections.tsx: offer bar, why-us, team,
// reviews, FAQ, map, social. Shisha-only: signature mixes, happy hour, first-timer guide, 18+ notice,
// flavour search/filters, tap-to-build hookah and the reserve-a-table form (ShishaInteractive.tsx).

import { Fraunces, Inter } from "next/font/google"
import { Fragment, type ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink } from "@/lib/site/types"
import { BookingFooter, type FooterLink } from "./BookingFooter"
import { CustomSection, Faqs, Highlights, MapEmbed, OfferBar, SiteAnnouncement, PALETTES, SocialLinks, Team, Testimonials, DownloadCard, GoogleReviews, PerkCard, SiteOfferPopup, TrustStrip, VideoSection, WhatsAppBubble } from "./shared-sections"
import { HeroPhoto, JsonLd, SiteLogo, WHATSAPP_GREEN, WHATSAPP_INK, mapsHref, money, onColor } from "./parts"
import { navOrderOf, resolveOrder, titleOf, type BlockId } from "@/lib/site/layout"
import { LiveStatus } from "./LiveStatus"
import { SignupSection } from "./signup-section"
import { FlavourMenu, HappyHour, ReserveForm } from "./ShishaInteractive"
import { GroupBookingSection, PairingsSection, SpecialsSection, StampCardSection } from "./shisha-extras"

const display = Fraunces({ subsets: ["latin"], display: "swap" })
const body = Inter({ subsets: ["latin"], display: "swap" })

/** The hero is always a dark photo card, whatever look the owner picked, so its "Open now" pill uses the dark colours. */
const HERO_PILLS = PALETTES.smoke

export function ShishaTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, accent } = site
  const p = PALETTES[c.theme]
  const dark = c.theme !== "light"
  const on = onColor(accent)
  const label = buttonLabels(c.buttons, "shisha")
  const wa = waLink(c.whatsappNumber, c.whatsappMessage || "Hi, I'd like to order a shisha.")
  const showAreas = c.show.areas && site.areas.length > 0
  const showHours = c.show.hours && c.hours.length > 0
  const showGallery = c.show.gallery && c.gallery.length > 0
  const showContact = c.show.contact && (c.address || wa)
  const showMap = c.show.map && Boolean(c.address)
  const showVisit = showHours || showContact || showMap
  const showMixes = c.show.mixes && c.mixes.length > 0
  const showHappy = c.show.happyHour && Boolean(c.happyHour.text) && c.happyHour.days.length > 0
  const showReserve = c.show.reserve && Boolean(c.whatsappNumber)
  const showTeam = c.show.team && c.team.length > 0
  const showReviews = c.show.testimonials && c.testimonials.length > 0
  const answeredFaqs = c.faqs.filter((f) => f.q && f.a)
  const showFaqs = c.show.faqs && answeredFaqs.length > 0

  const h2 = `${display.className} mb-5 text-3xl font-semibold tracking-tight sm:text-4xl`
  const card = "rounded-2xl border p-5"
  const cardStyle = { background: p.card, borderColor: p.line, boxShadow: p.shadow }
  const kicker = "mb-2 text-xs font-semibold uppercase tracking-[0.2em]"
  const menuItems = site.menu.map((m) => ({ id: m.id, name: m.name, priceText: money(m.price, site.currency), soldOut: false }))
  // "Show sold-out flavours with a tag": flavours the shop switched to unavailable stay on the menu, marked, instead of vanishing.
  // Off (the default) = exactly the list this page always showed.
  if (c.show.soldOutBadge) {
    menuItems.push(...site.menuSoldOut.map((m) => ({ id: m.id, name: m.name, priceText: money(m.price, site.currency), soldOut: true })))
    menuItems.sort((a, b) => a.name.localeCompare(b.name))
  }
  const showMenu = c.show.menu && menuItems.length > 0

  const steps = [
    { t: "Pick your spot", d: showAreas ? "Choose where you'd like to sit: inside, outside or the lounge." : "Grab a seat, or tell us where you'd like to sit." },
    { t: "Choose your flavour", d: "Browse the menu, or ask us for a mix. First time? We'll help you pick." },
    { t: "We set it up", d: "Your hookah arrives at your table, prepared fresh." },
    { t: "Sit back and relax", d: "We keep an eye on your coals and refresh them when needed." },
  ]

  // Section order and headings come from the owner's layout (lib/site/layout.ts); a blank layout = the order below.
  const blockOrder = resolveOrder("shisha", c.layout.order)
  const navOrder = navOrderOf("shisha", c.layout)
  const title = (id: BlockId) => titleOf("shisha", c.layout, id)

  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    menu: showMenu && <a href="#menu">Menu</a>,
    mixes: showMixes && <a href="#mixes">Mixes</a>,
    areas: showAreas && <a href="#areas">Seating</a>,
    reserve: showReserve && <a href="#reserve">Reserve</a>,
    reviews: showReviews && <a href="#reviews">Reviews</a>,
    visit: showVisit && <a href="#visit">Visit</a>,
  }

  // Footer "Explore" column: the same sections as the menu bar, in the same order.
  const footerAnchors: Partial<Record<BlockId, FooterLink | false>> = {
    menu: showMenu && { href: "#menu", label: "Menu" },
    mixes: showMixes && { href: "#mixes", label: "Mixes" },
    areas: showAreas && { href: "#areas", label: "Seating" },
    reserve: showReserve && { href: "#reserve", label: "Reserve" },
    reviews: showReviews && { href: "#reviews", label: "Reviews" },
    visit: Boolean(showVisit) && { href: "#visit", label: "Visit" },
  }
  const footerLinks = navOrder.map((id) => footerAnchors[id]).filter((l): l is FooterLink => Boolean(l))

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    why: (
      <>
        <Highlights accent={accent} c={c} p={p} display={display.className} kicker="Why people love us" heading={title("why")} wide />
      </>
    ),
    mixes: (
      <>
        {showMixes && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="mixes" aria-labelledby="mixes-h">
            <p className={kicker} style={{ color: accent }}>Our signatures</p>
            <h2 id="mixes-h" className={h2}>{title("mixes")}</h2>
            <ul className={`grid gap-4 ${c.mixes.length === 1 ? "" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
              {c.mixes.map((m, i) => {
                const order = waLink(c.whatsappNumber, `Hi, I'd like the ${m.name} mix${m.blend ? ` (${m.blend})` : ""}.`)
                return (
                  <li key={i} className={`${card} flex flex-col`} style={cardStyle}>
                    <div className="flex items-start justify-between gap-3">
                      <b className={`${display.className} text-xl font-semibold`}>{m.name}</b>
                      {m.badge && <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: accent, color: on }}>{m.badge}</span>}
                    </div>
                    {m.blend && <p className="mt-2 text-[15px] leading-relaxed" style={{ color: p.muted }}>{m.blend}</p>}
                    <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                      {m.price ? <b className="text-lg" style={{ color: accent }}>{m.price}</b> : <span />}
                      {order && (
                        <a href={order} className="rounded-full px-4 py-2 text-sm font-bold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                          {label.mix}<span className="sr-only">: {m.name}</span>
                        </a>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </>
    ),
    first: (
      <>
        {c.show.firstTimer && (
          <section className="mt-14 lg:mt-24" aria-labelledby="first-h">
            <p className={kicker} style={{ color: accent }}>New to shisha?</p>
            <h2 id="first-h" className={h2}>{title("first")}</h2>
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={i} className={`${card} flex gap-4`} style={cardStyle}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-extrabold" style={{ background: accent, color: on }} aria-hidden>{i + 1}</span>
                  <span>
                    <b className="block text-[17px]">{s.t}</b>
                    <span className="mt-1 block text-[15px] leading-relaxed" style={{ color: p.muted }}>{s.d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </>
    ),
    menu: (
      <>
        {showMenu && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="menu" aria-labelledby="menu-h">
            <h2 id="menu-h" className={h2}>{title("menu")}</h2>
            {c.show.flavourFilter || c.show.builder ? (
              <FlavourMenu items={menuItems} p={p} accent={accent} on={on} waNumber={c.whatsappNumber} shopName={site.name} filter={c.show.flavourFilter} builder={c.show.builder} sendLabel={label.send} />
            ) : (
              <ul className="overflow-hidden rounded-2xl border lg:grid lg:grid-cols-2 lg:[&>li:nth-child(2)]:border-t-0" style={cardStyle}>
                {menuItems.map((m) => (
                  <li key={m.id} className="flex items-baseline justify-between gap-4 border-t px-5 py-4 text-base first:border-0" style={{ borderColor: p.soft }}>
                    <span>{m.name}</span>
                    <b className="shrink-0" style={{ color: accent }}>{m.priceText}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </>
    ),
    areas: (
      <>
        {showAreas && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="areas" aria-labelledby="areas-h">
            <h2 id="areas-h" className={h2}>{title("areas")}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {site.areas.map((a) => (
                <div key={a.id} className={`${card} text-center font-medium`} style={cardStyle}>{a.name}</div>
              ))}
            </div>
          </section>
        )}
      </>
    ),
    team: (
      <>
        <Team c={c} p={p} accent={accent} display={display.className} kicker="Behind the coals" heading={title("team")} wide />
      </>
    ),
    gallery: (
      <>
        {showGallery && (
          <section className="mt-14 lg:mt-24" aria-labelledby="vibe">
            <h2 id="vibe" className={h2}>{title("gallery")}</h2>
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
    reserve: (
      <>
        {showReserve && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="reserve" aria-labelledby="reserve-h">
            <p className={kicker} style={{ color: accent }}>Bring the crew</p>
            <h2 id="reserve-h" className={h2}>{title("reserve")}</h2>
            <ReserveForm waNumber={c.whatsappNumber} shopName={site.name} areas={site.areas.map((a) => a.name)} p={p} accent={accent} on={on} dark={dark} submitLabel={label.reserveSend} />
          </section>
        )}
      </>
    ),
    reviews: (
      <>
        <Testimonials c={c} p={p} accent={accent} display={display.className} kicker="Kind words" heading={title("reviews")} wide />
      </>
    ),
    faq: (
      <>
        <Faqs c={c} p={p} accent={accent} display={display.className} heading={title("faq")} wide email={site.email} phone={site.phone} />
      </>
    ),
    custom1: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display.className} slot={1} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom2: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display.className} slot={2} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    custom3: (
      <>
        <CustomSection c={c} p={p} accent={accent} display={display.className} slot={3} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    trust: (
      <>
        <TrustStrip c={c} p={p} accent={accent} />
      </>
    ),
    video: (
      <>
        <VideoSection accent={accent} c={c} p={p} display={display.className} heading={title("video")} wide />
      </>
    ),
    rate: (
      <>
        <GoogleReviews c={c} p={p} accent={accent} display={display.className} heading={title("rate")} wide />
      </>
    ),
    perk: (
      <>
        <PerkCard c={c} p={p} accent={accent} display={display.className} timezone={site.timezone} preview={preview} wide />
      </>
    ),
    download: (
      <>
        <DownloadCard c={c} p={p} accent={accent} />
      </>
    ),
    specials: (
      <>
        <SpecialsSection site={site} p={p} accent={accent} display={display.className} heading={title("specials")} askLabel={label.specialAsk} preview={preview} />
      </>
    ),
    pairings: (
      <>
        <PairingsSection c={c} p={p} accent={accent} display={display.className} heading={title("pairings")} />
      </>
    ),
    stamps: (
      <>
        <StampCardSection site={site} p={p} accent={accent} display={display.className} heading={title("stamps")} preview={preview} />
      </>
    ),
    group: (
      <>
        <GroupBookingSection site={site} p={p} accent={accent} display={display.className} on={on} dark={dark} heading={title("group")} submitLabel={label.groupSend} />
      </>
    ),
    signup: (
      <>
        <SignupSection site={site} p={p} accent={accent} display={display.className} dark={dark} preview={preview} heading={title("signup")} />
      </>
    ),
    visit: (
      <>
        {showVisit && (
          <section className="mt-14 lg:mt-24 grid scroll-mt-6 gap-4 sm:grid-cols-2 lg:grid-cols-3" id="visit" aria-labelledby="visit-h">
            <h2 id="visit-h" className={`${h2} mb-1 col-span-full`}>{title("visit")}</h2>
            {showHours && (
              <div className={card} style={cardStyle}>
                <p className={kicker} style={{ color: accent }}>Opening hours</p>
                {c.hours.map((h, i) => (
                  <div key={i} className="flex justify-between gap-4 py-1.5 text-[15px]" style={{ color: p.muted }}>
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
                    <p className={kicker} style={{ color: accent }}>Find us</p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-2 inline-block text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                  </>
                )}
                {wa && (
                  <a href={wa} className="mt-5 block rounded-xl py-3 text-center text-[15px] font-bold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                    {label.main}
                  </a>
                )}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={p} />
          </section>
        )}
      </>
    ),
  }

  return (
    <div id="top" className={`${body.className} relative min-h-screen overflow-x-hidden scroll-smooth`} style={{ background: p.bg, color: p.ink }}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={accent} timezone={site.timezone} preview={preview} />
      {c.show.ageNotice && (
        <div className="px-4 py-2 text-center text-xs font-semibold tracking-wide" style={{ background: p.soft, color: p.muted }} role="note">
          18+ only · Please bring valid ID. We can&apos;t serve anyone under 18.
        </div>
      )}

      {/* soft glow behind the hero, tinted with the shop's colour (dark looks only) */}
      {dark && <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-30" style={{ background: `radial-gradient(60% 60% at 50% 0%, ${accent}, transparent)` }} aria-hidden />}

      {/* Same layout as the Events page: menu bar + full-bleed hero fill one screen. The sections below keep the centred column. */}
      <div className="relative flex min-h-svh flex-col">
        <nav className="flex w-full items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <span className={`${display.className} flex items-center gap-3 text-xl font-semibold`}>
            <SiteLogo site={site} />
            {site.name}
          </span>
          <span className="hidden items-center gap-6 text-sm sm:flex" style={{ color: p.muted }}>
            {navOrder.map((id) => <Fragment key={id}>{navLinks[id]}</Fragment>)}
            {wa && (
              <a href={wa} className="rounded-full px-4 py-2 font-semibold" style={{ background: accent, color: on }}>
                {label.nav}
              </a>
            )}
          </span>
        </nav>

        <header className="relative flex flex-1 flex-col justify-center overflow-hidden bg-[#1D1713] text-[#F5EDE3]">
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/5" aria-hidden />
          <div className="relative w-full px-5 py-14 sm:px-8 sm:py-24 lg:px-12">
            <LiveStatus slug={site.slug} p={HERO_PILLS} showOpen={c.show.openNow && !preview} showQueue={false} showBusy={c.show.busyStatus && !preview} />
            <p className={kicker} style={{ color: accent }}>Shisha lounge</p>
            <h1 className={`${display.className} max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl`}>{c.headline}</h1>
            {c.subheadline && <p className="mt-4 max-w-xl text-base text-[#E8DCCB] sm:text-lg">{c.subheadline}</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              {wa && (
                <a href={wa} className="inline-block rounded-xl px-6 py-3.5 text-base font-bold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                  {label.main}
                </a>
              )}
              {showReserve && (
                <a href="#reserve" className="inline-block rounded-xl border-2 border-white/70 px-6 py-3.5 text-base font-bold text-white">
                  {label.reserve}
                </a>
              )}
            </div>
          </div>
        </header>
      </div>

      <div className="relative w-full px-5 pb-16 sm:px-8 lg:px-12">
        {showHappy && <HappyHour hh={c.happyHour} timezone={site.timezone} p={p} accent={accent} on={on} display={display.className} />}

        {c.about && <p className="mt-10 max-w-2xl text-lg leading-relaxed" style={{ color: p.muted }}>{c.about}</p>}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={p} />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={p} accent={accent} preview={preview} />
      </div>

      <BookingFooter
        site={site} p={p} accent={accent} on={on} display={display.className}
        heading={wa || showReserve ? "Your table is waiting" : site.name}
        sub={wa || showReserve ? "Send us a message and we'll take it from there." : ""}
        bookLabel="" queueLabel="" contactLabel={label.main}
        links={footerLinks} email={site.email?.trim() || ""} phone={site.phone?.trim() || ""} wa={wa}
        actions={
          <>
            {wa && <a href={wa} className="inline-flex items-center justify-center rounded-xl px-7 py-4 text-base font-bold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>{label.main}</a>}
            {showReserve && <a href="#reserve" className="inline-flex items-center justify-center rounded-xl px-7 py-4 text-base font-bold border-2" style={{ borderColor: "currentColor" }}>{label.reserve}</a>}
          </>
        }
      />

      {wa && (
        <a
          href={wa}
          className="fixed inset-x-5 bottom-5 z-30 mx-auto block max-w-md rounded-2xl py-4 text-center text-base font-extrabold shadow-xl sm:hidden"
          style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}
        >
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
