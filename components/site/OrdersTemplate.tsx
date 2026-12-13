// components/site/OrdersTemplate.tsx
//
// The WhatsApp Orders landing page (takeaways, bottle stores, bakeries, shops). Server component.
// The catalogue, delivery areas and fees, order options and opening hours are the shop's real data
// (lib/site/load-site.ts). Ordering itself stays on WhatsApp where the shop's order flow already runs:
// every "Order" button is a wa.me link with the item pre-filled. No cart, no checkout, nothing to keep in sync.

import { Bricolage_Grotesque, Inter } from "next/font/google"
import { Fragment, type ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink } from "@/lib/site/types"
import { navOrderOf, resolveOrder, titleOf, type BlockId } from "@/lib/site/layout"
import { encodeFacts } from "@/lib/site/menu-tags"
import { LiveStatus } from "./LiveStatus"
import { SignupSection } from "./signup-section"
import { MenuFilterBar } from "./MenuFilterBar"
import { AgainSection, FeeCheckerSection, ItemBadge, ItemMeta, MealDealsSection, PreorderSection } from "./orders-extras"
import { HeroPhoto, JsonLd, SiteFooter, SiteLogo, WHATSAPP_GREEN, WHATSAPP_INK, mapsHref, money, onColor } from "./parts"
import { CustomSection, Faqs, Highlights, MapEmbed, ORDERS_PALETTE, OfferBar, SiteAnnouncement, SocialLinks, Team, Testimonials, DownloadCard, GoogleReviews, PerkCard, SiteOfferPopup, TrustStrip, VideoSection, WhatsAppBubble } from "./shared-sections"

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap" })
const body = Inter({ subsets: ["latin"], display: "swap" })

export function OrdersTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, accent, orderInfo: info } = site
  const on = onColor(accent, "#16181D")
  const m = (n: number) => money(n, site.currency)
  const label = buttonLabels(c.buttons, "orders")
  const general = waLink(c.whatsappNumber, c.whatsappMessage || "Hi, I'd like to place an order.")

  const showMenu = c.show.menu && site.catalogue.length > 0
  const showAreas = c.show.areas && site.deliveryAreas.length > 0
  const showHours = c.show.hours && site.businessHours.length > 0
  const showContact = c.show.contact && Boolean(c.address)
  const showGallery = c.show.gallery && c.gallery.length > 0
  const showMap = c.show.map && Boolean(c.address)
  const showFind = showHours || showContact || showMap || Boolean(info?.collectionInstructions)
  const showTeam = c.show.team && c.team.length > 0
  const showReviews = c.show.testimonials && c.testimonials.length > 0
  const answeredFaqs = c.faqs.filter((f) => f.q && f.a)
  const showFaqs = c.show.faqs && answeredFaqs.length > 0
  const p = ORDERS_PALETTE

  // Badges, dietary tags and allergens the owner wrote for each dish (the products table has no column for them).
  const tagFor = new Map(c.menuTags.map((t) => [t.productId, t]))
  const showBadges = c.show.menuBadges
  const showFilter = c.show.dietFilter && site.catalogue.some((g) => g.items.some((i) => tagFor.has(i.id)))

  const ways: string[] = []
  if (info?.collection) ways.push(info.prepMinutes > 0 ? `Collection · ready in about ${info.prepMinutes} min` : "Collection")
  if (info?.delivery && site.deliveryAreas.length > 0) ways.push(info.deliveryMinutes > 0 ? `Delivery · about ${info.deliveryMinutes} min` : "Delivery")
  if (info?.dineIn) ways.push("Dine-in")

  const card = "rounded-2xl border border-[#E4E6EB] bg-white p-5"
  const h2 = `${display.className} mb-5 text-3xl font-bold tracking-tight sm:text-4xl`
  const kicker = "mb-2 text-xs font-semibold uppercase tracking-[0.2em]"

  // Section order and headings come from the owner's layout (lib/site/layout.ts); a blank layout = the order below.
  const blockOrder = resolveOrder("orders", c.layout.order)
  const navOrder = navOrderOf("orders", c.layout)
  const title = (id: BlockId) => titleOf("orders", c.layout, id)

  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    menu: showMenu && <a href="#menu" className="hover:text-black">Menu</a>,
    delivery: showAreas && <a href="#delivery" className="hover:text-black">Delivery</a>,
    reviews: showReviews && <a href="#reviews" className="hover:text-black">Reviews</a>,
    faq: showFaqs && <a href="#faq" className="hover:text-black">FAQ</a>,
    visit: showFind && <a href="#find" className="hover:text-black">Find us</a>,
  }

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    menu: (
      <>
        {showMenu && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="menu" aria-labelledby="menu-h">
            <h2 id="menu-h" className={h2}>{title("menu")}</h2>
            {showFilter && <MenuFilterBar p={p} accent={accent} on={on} />}
            {site.catalogue.length > 1 && (
              <nav aria-label="Categories" className="mb-6 flex flex-wrap gap-2">
                {site.catalogue.map((g) => (
                  <a key={g.key} href={`#cat-${g.key}`} className="rounded-full border border-[#D5D8DE] bg-white px-4 py-1.5 text-sm font-medium hover:bg-[#EEF0F3]">
                    {g.label}
                  </a>
                ))}
              </nav>
            )}
            {site.catalogue.map((g) => (
              <div key={g.key} id={`cat-${g.key}`} data-cat={showFilter ? "" : undefined} className="mb-8 scroll-mt-4">
                <h3 className="mb-2 flex items-center text-lg font-bold">
                  {g.label}
                  {g.ageRestricted && <span className="ml-2 rounded bg-[#16181D] px-1.5 py-0.5 text-xs font-semibold text-white">18+</span>}
                </h3>
                <ul className="overflow-hidden rounded-2xl border border-[#E4E6EB] bg-white lg:grid lg:grid-cols-2 lg:[&>li:nth-child(2)]:border-t-0">
                  {g.items.map((it) => {
                    const link = waLink(c.whatsappNumber, `Hi, I'd like to order: ${it.name}.`)
                    const tag = tagFor.get(it.id)
                    const facts = showFilter ? encodeFacts({ diet: tag?.diet ?? [], allergens: tag ? tag.allergens : null }) : null
                    return (
                      <li key={it.id} data-diet={facts?.diet} data-allergens={facts?.allergens} className="flex items-center justify-between gap-4 border-t border-[#EEF0F3] px-5 py-3.5 first:border-0">
                        {it.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{it.name}{showBadges && tag?.badge ? <ItemBadge id={tag.badge} accent={accent} on={on} /> : null}</p>
                          {it.description && <p className="mt-0.5 text-sm text-[#5C6370]">{it.description}</p>}
                          {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <b>{m(it.price)}</b>
                          {link && (
                            <a href={link} aria-label={`Order ${it.name} on WhatsApp`} className="rounded-lg px-3 py-1.5 text-sm font-bold" style={{ background: accent, color: on }}>
                              {label.item}
                            </a>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            {info?.minOrder ? <p className="text-sm text-[#5C6370]">Minimum order {m(info.minOrder)}.</p> : null}
          </section>
        )}
      </>
    ),
    delivery: (
      <>
        {showAreas && (
          <section className="mt-14 lg:mt-24 scroll-mt-6" id="delivery" aria-labelledby="delivery-h">
            <h2 id="delivery-h" className={h2}>{title("delivery")}</h2>
            <div className={`${card} max-w-3xl divide-y divide-[#EEF0F3]`}>
              {site.deliveryAreas.map((a) => (
                <div key={a.id} className="flex justify-between gap-4 py-2.5 text-[15px] first:pt-0 last:pb-0">
                  <span>{a.name}</span>
                  <span className="text-right text-[#444A55]">
                    <b className="text-[#16181D]">{a.fee === 0 ? "Free" : m(a.fee)}</b>
                    {a.fee > 0 && a.freeOver ? ` · free over ${m(a.freeOver)}` : ""}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </>
    ),
    why: (
      <>
        <Highlights c={c} p={p} display={display.className} kicker="Why us" heading={title("why")} wide />
      </>
    ),
    team: (
      <>
        <Team c={c} p={p} accent={accent} display={display.className} heading={title("team")} wide />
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
                <img key={u} src={u} alt="" loading="lazy" className="h-36 w-full rounded-xl object-cover" />
              ))}
            </div>
          </section>
        )}
      </>
    ),
    reviews: (
      <>
        <Testimonials c={c} p={p} accent={accent} display={display.className} heading={title("reviews")} wide />
      </>
    ),
    faq: (
      <>
        <Faqs c={c} p={p} display={display.className} heading={title("faq")} wide />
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
        <TrustStrip c={c} p={p} />
      </>
    ),
    video: (
      <>
        <VideoSection c={c} p={p} display={display.className} heading={title("video")} wide />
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
    again: (
      <>
        <AgainSection site={site} accent={accent} on={on} display={display.className} heading={title("again")} label={label.reorder} />
      </>
    ),
    deals: (
      <>
        <MealDealsSection site={site} accent={accent} on={on} display={display.className} heading={title("deals")} orderLabel={label.mealOrder} />
      </>
    ),
    fees: (
      <>
        <FeeCheckerSection site={site} accent={accent} on={on} display={display.className} heading={title("fees")} />
      </>
    ),
    later: (
      <>
        <PreorderSection site={site} accent={accent} on={on} display={display.className} heading={title("later")} submitLabel={label.laterSend} />
      </>
    ),
    signup: (
      <>
        <SignupSection site={site} p={p} accent={accent} display={display.className} dark={false} preview={preview} heading={title("signup")} />
      </>
    ),
    visit: (
      <>
        {showFind && (
          <section className="mt-14 lg:mt-24 grid scroll-mt-6 gap-4 sm:grid-cols-2 lg:grid-cols-3" id="find" aria-labelledby="find-h">
            <h2 id="find-h" className={`${h2} mb-1 col-span-full`}>{title("visit")}</h2>
            {showHours && (
              <div className={card}>
                <p className={kicker} style={{ color: "#5C6370" }}>Opening hours</p>
                {site.businessHours.map((h, i) => (
                  <div key={i} className="flex justify-between gap-4 py-1.5 text-[15px] text-[#444A55]">
                    <span>{h.label}</span>
                    <b className="text-[#16181D]">{h.value}</b>
                  </div>
                ))}
              </div>
            )}
            {(showContact || info?.collectionInstructions) && (
              <div className={card}>
                {showContact && (
                  <>
                    <p className={kicker} style={{ color: "#5C6370" }}>Address</p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-2 inline-block text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                  </>
                )}
                {info?.collectionInstructions && <p className="mt-3 text-sm text-[#444A55]">{info.collectionInstructions}</p>}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={p} />
          </section>
        )}
      </>
    ),
  }

  return (
    <div className={`${body.className} relative min-h-screen overflow-x-hidden bg-[#F7F8FA] text-[#16181D] scroll-smooth`}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={accent} timezone={site.timezone} preview={preview} />
      {/* Same layout as the Events page: menu bar + full-bleed hero fill one screen. The sections below keep the centred column. */}
      <div className="relative flex min-h-svh flex-col">
        <nav className="flex w-full items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <span className={`${display.className} flex items-center gap-3 text-xl font-bold`}>
            <SiteLogo site={site} />
            {site.name}
          </span>
          <span className="hidden items-center gap-6 text-sm text-[#444A55] sm:flex">
            {navOrder.map((id) => <Fragment key={id}>{navLinks[id]}</Fragment>)}
            {general && <a href={general} className="rounded-full px-4 py-2 font-semibold" style={{ background: accent, color: on }}>{label.nav}</a>}
          </span>
        </nav>

        <header className="relative flex flex-1 flex-col justify-center overflow-hidden bg-[#16181D] text-white">
          <HeroPhoto url={c.heroImageUrl} alt={site.name} />
          {c.heroImageUrl ? (
            <div className="absolute inset-0 bg-black/60" aria-hidden />
          ) : (
            <div className="absolute inset-0 opacity-50" style={{ background: `radial-gradient(70% 90% at 100% 0%, ${accent}, transparent)` }} aria-hidden />
          )}
          <div className="relative w-full px-5 py-14 sm:px-8 sm:py-24 lg:px-12">
            <LiveStatus slug={site.slug} p={p} showOpen={c.show.openNow && !preview} showQueue={false} />
            <p className={kicker} style={{ color: c.heroImageUrl ? "#fff" : accent }}>Order online</p>
            <h1 className={`${display.className} max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl`}>{c.headline}</h1>
            {c.subheadline && <p className="mt-3 max-w-xl text-base text-[#E4E6EB] sm:text-lg">{c.subheadline}</p>}
            {general && (
              <a href={general} className="mt-6 inline-block rounded-xl px-6 py-3.5 text-base font-bold" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
                {label.main}
              </a>
            )}
            {ways.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2 text-sm">
                {ways.map((w) => (
                  <li key={w} className="rounded-full bg-white/15 px-3 py-1">{w}</li>
                ))}
              </ul>
            )}
          </div>
        </header>
      </div>

      <div className="w-full px-5 pb-28 sm:px-8 sm:pb-16 lg:px-12">
        {c.about && <p className="mt-8 text-lg leading-relaxed text-[#444A55]">{c.about}</p>}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={p} />
        <SiteFooter site={site} className="text-[#5C6370]" />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={p} accent={accent} preview={preview} />
      </div>

      {general && (
        <a href={general} className="fixed inset-x-5 bottom-5 z-40 mx-auto block max-w-md rounded-2xl py-4 text-center text-base font-extrabold shadow-xl sm:hidden" style={{ background: WHATSAPP_GREEN, color: WHATSAPP_INK }}>
          {label.main}
        </a>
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
