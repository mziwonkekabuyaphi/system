// components/site/ShishaTemplate.tsx
//
// The Shisha Lounge landing page. A server component: no JS needed to read it, so it is fast and
// cacheable. The menu and areas are the shop's real data (see lib/site/load-site.ts); the words
// come from the owner's published content. "Order on WhatsApp" is a plain wa.me link.
//
// Like the Booking & Queue page, the owner picks a look (theme) and switches optional sections on. Every
// optional section is OFF until switched on, so pages published before these existed look exactly as before,
// and a section left empty doesn't render. Reused from booking-sections.tsx: offer bar, why-us, team,
// reviews, FAQ, map, social. Shisha-only: signature mixes, happy hour, first-timer guide, 18+ notice,
// flavour search/filters, tap-to-build hookah and the reserve-a-table form (ShishaInteractive.tsx).

import { Fraunces, Inter } from "next/font/google"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink } from "@/lib/site/types"
import { Faqs, Highlights, MapEmbed, OfferBar, PALETTES, SocialLinks, Team, Testimonials } from "./booking-sections"
import { HeroPhoto, JsonLd, SiteFooter, SiteLogo, WHATSAPP_GREEN, WHATSAPP_INK, mapsHref, money, onColor } from "./parts"
import { FlavourMenu, HappyHour, ReserveForm } from "./ShishaInteractive"

const display = Fraunces({ subsets: ["latin"], display: "swap" })
const body = Inter({ subsets: ["latin"], display: "swap" })

export function ShishaTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, accent } = site
  const p = PALETTES[c.theme]
  const dark = c.theme !== "light"
  const on = onColor(accent)
  const label = buttonLabels(c.buttons, "shisha")
  const wa = waLink(c.whatsappNumber, c.whatsappMessage || "Hi, I'd like to order a shisha.")
  const showMenu = c.show.menu && site.menu.length > 0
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
  const menuItems = site.menu.map((m) => ({ id: m.id, name: m.name, priceText: money(m.price, site.currency) }))

  const steps = [
    { t: "Pick your spot", d: showAreas ? "Choose where you'd like to sit: inside, outside or the lounge." : "Grab a seat, or tell us where you'd like to sit." },
    { t: "Choose your flavour", d: "Browse the menu, or ask us for a mix. First time? We'll help you pick." },
    { t: "We set it up", d: "Your hookah arrives at your table, prepared fresh." },
    { t: "Sit back and relax", d: "We keep an eye on your coals and refresh them when needed." },
  ]

  return (
    <div className={`${body.className} relative min-h-screen overflow-x-hidden scroll-smooth`} style={{ background: p.bg, color: p.ink }}>
      <OfferBar c={c} accent={accent} />
      {c.show.ageNotice && (
        <div className="px-4 py-2 text-center text-xs font-semibold tracking-wide" style={{ background: p.soft, color: p.muted }} role="note">
          18+ only · Please bring valid ID. We can&apos;t serve anyone under 18.
        </div>
      )}

      {/* soft glow behind the hero, tinted with the shop's colour (dark looks only) */}
      {dark && <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-30" style={{ background: `radial-gradient(60% 60% at 50% 0%, ${accent}, transparent)` }} aria-hidden />}

      <div className="relative mx-auto max-w-4xl px-5 pb-28 sm:pb-16">
        <nav className="flex items-center justify-between py-5">
          <span className={`${display.className} flex items-center gap-3 text-xl font-semibold`}>
            <SiteLogo site={site} />
            {site.name}
          </span>
          <span className="hidden items-center gap-6 text-sm sm:flex" style={{ color: p.muted }}>
            {showMenu && <a href="#menu">Menu</a>}
            {showMixes && <a href="#mixes">Mixes</a>}
            {showAreas && <a href="#areas">Seating</a>}
            {showReserve && <a href="#reserve">Reserve</a>}
            {showReviews && <a href="#reviews">Reviews</a>}
            {showVisit && <a href="#visit">Visit</a>}
            {wa && (
              <a href={wa} className="rounded-full px-4 py-2 font-semibold" style={{ background: accent, color: on }}>
                {label.nav}
              </a>
            )}
          </span>
        </nav>

        <header className="relative mt-2 flex min-h-[340px] items-end overflow-hidden rounded-3xl border bg-[#1D1713] p-6 text-[#F5EDE3] sm:min-h-[460px] sm:p-10" style={{ borderColor: p.line }}>
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/5" aria-hidden />
          <div className="relative max-w-2xl">
            <p className={kicker} style={{ color: accent }}>Shisha lounge</p>
            <h1 className={`${display.className} text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl`}>{c.headline}</h1>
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

        {showHappy && <HappyHour hh={c.happyHour} timezone={site.timezone} p={p} accent={accent} on={on} display={display.className} />}

        {c.about && <p className="mt-10 max-w-2xl text-lg leading-relaxed" style={{ color: p.muted }}>{c.about}</p>}

        <Highlights c={c} p={p} display={display.className} kicker="Why people love us" heading="The lounge, done right" />

        {showMixes && (
          <section className="mt-14 scroll-mt-6" id="mixes" aria-labelledby="mixes-h">
            <p className={kicker} style={{ color: accent }}>Our signatures</p>
            <h2 id="mixes-h" className={h2}>Signature mixes</h2>
            <ul className={`grid gap-4 ${c.mixes.length === 1 ? "" : "sm:grid-cols-2"}`}>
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

        {c.show.firstTimer && (
          <section className="mt-14" aria-labelledby="first-h">
            <p className={kicker} style={{ color: accent }}>New to shisha?</p>
            <h2 id="first-h" className={h2}>Your first visit</h2>
            <ol className="grid gap-4 sm:grid-cols-2">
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

        {showMenu && (
          <section className="mt-14 scroll-mt-6" id="menu" aria-labelledby="menu-h">
            <h2 id="menu-h" className={h2}>The menu</h2>
            {c.show.flavourFilter || c.show.builder ? (
              <FlavourMenu items={menuItems} p={p} accent={accent} on={on} waNumber={c.whatsappNumber} shopName={site.name} filter={c.show.flavourFilter} builder={c.show.builder} sendLabel={label.send} />
            ) : (
              <ul className="overflow-hidden rounded-2xl border" style={cardStyle}>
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

        {showAreas && (
          <section className="mt-14 scroll-mt-6" id="areas" aria-labelledby="areas-h">
            <h2 id="areas-h" className={h2}>Where to sit</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {site.areas.map((a) => (
                <div key={a.id} className={`${card} text-center font-medium`} style={cardStyle}>{a.name}</div>
              ))}
            </div>
          </section>
        )}

        <Team c={c} p={p} accent={accent} display={display.className} kicker="Behind the coals" heading="Meet the hookah crew" />

        {showGallery && (
          <section className="mt-14" aria-labelledby="vibe">
            <h2 id="vibe" className={h2}>The vibe</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {c.gallery.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="" loading="lazy" className="h-36 w-full rounded-xl object-cover sm:h-44" />
              ))}
            </div>
          </section>
        )}

        {showReserve && (
          <section className="mt-14 scroll-mt-6" id="reserve" aria-labelledby="reserve-h">
            <p className={kicker} style={{ color: accent }}>Bring the crew</p>
            <h2 id="reserve-h" className={h2}>Reserve a table</h2>
            <ReserveForm waNumber={c.whatsappNumber} shopName={site.name} areas={site.areas.map((a) => a.name)} p={p} accent={accent} on={on} dark={dark} submitLabel={label.reserveSend} />
          </section>
        )}

        <Testimonials c={c} p={p} accent={accent} display={display.className} kicker="Kind words" heading="What our regulars say" />
        <Faqs c={c} p={p} display={display.className} />

        {showVisit && (
          <section className="mt-14 grid scroll-mt-6 gap-4 sm:grid-cols-2" id="visit" aria-labelledby="visit-h">
            <h2 id="visit-h" className={`${h2} mb-1 sm:col-span-2`}>Visit us</h2>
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

        <SocialLinks c={c} p={p} />
        <div style={{ color: p.muted }}><SiteFooter site={site} /></div>
      </div>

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
