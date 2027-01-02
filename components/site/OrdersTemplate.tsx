// components/site/OrdersTemplate.tsx
//
// The WhatsApp Orders shop (takeaways, bottle stores, bakeries, shops). Server component.
// The catalogue, delivery areas and fees, order options, payment options and opening hours are the shop's real data
// (lib/site/load-site.ts). Customers fill a cart here (./ShopCart) and send it on WhatsApp, where the shop's ordering
// assistant places the order and sends the payment link. Its looks are in ./orders-looks.

import { Archivo_Black, DM_Sans, Fredoka, Inter, Nunito, Playfair_Display, Space_Grotesk, Syne, Work_Sans } from "next/font/google"
import { Fragment, type CSSProperties, type ReactNode } from "react"

import type { PublishedSite } from "@/lib/site/load-site"
import { buttonLabels } from "@/lib/site/buttons"
import { waLink, type OrdersLookId } from "@/lib/site/types"
import { resolveMeal } from "@/lib/site/meals"
import type { WebOrderMethod } from "@/lib/site/web-order"
import { navOrderOf, resolveOrder, titleOf, type BlockId } from "@/lib/site/layout"
import { encodeFacts } from "@/lib/site/menu-tags"
import { LiveStatus } from "./LiveStatus"
import { SignupSection } from "./signup-section"
import { MenuFilterBar } from "./MenuFilterBar"
import { AgainSection, FeeCheckerSection, ItemBadge, ItemMeta, PreorderSection } from "./orders-extras"
import { ordersLookFor } from "./orders-looks"
import { ShopArt, artFor } from "./ShopArt"
import { AddManyToCart, AddToCart, CartButton, ShopProvider, type ShopOptions } from "./ShopCart"
import { HeroPhoto, JsonLd, SiteLogo, mapsHref, money } from "./parts"
import { BookingFooter, type FooterLink } from "./BookingFooter"
import { CustomSection, Faqs, Highlights, MapEmbed, OfferBar, SiteAnnouncement, SocialLinks, Team, Testimonials, DownloadCard, GoogleReviews, PerkCard, SiteOfferPopup, TrustStrip, VideoSection, WhatsAppBubble } from "./shared-sections"

const syne = Syne({ subsets: ["latin"], display: "swap" })
const dmSans = DM_Sans({ subsets: ["latin"], display: "swap" })
const grotesk = Space_Grotesk({ subsets: ["latin"], display: "swap" })
const inter = Inter({ subsets: ["latin"], display: "swap" })
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", display: "swap" })
const work = Work_Sans({ subsets: ["latin"], display: "swap" })
const fredoka = Fredoka({ subsets: ["latin"], display: "swap" })
const nunito = Nunito({ subsets: ["latin"], display: "swap" })
const playfair = Playfair_Display({ subsets: ["latin"], display: "swap" })

const FONTS: Record<OrdersLookId, { display: string; body: string }> = {
  fresh: { display: syne.className, body: dmSans.className },
  midnight: { display: grotesk.className, body: inter.className },
  market: { display: archivo.className, body: work.className },
  sorbet: { display: fredoka.className, body: nunito.className },
  minimal: { display: playfair.className, body: inter.className },
  white: { display: inter.className, body: inter.className },
}

// Every part of the page (header, category bar, sections) sits in the same centred column, so on wide screens the content
// is balanced left and right instead of pushed to the left edge. Narrow blocks (forms, lists, video) are centred inside it.
const COLUMN = "mx-auto w-full max-w-[90rem]"
function Centered({ children, max = "max-w-5xl" }: { children: ReactNode; max?: string }) {
  return <div className={`mx-auto w-full ${max}`}>{children}</div>
}

export function OrdersTemplate({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { content: c, orderInfo: info } = site
  const look = ordersLookFor(c.ordersLook, site.accent)
  const display = { className: FONTS[c.ordersLook].display }
  const p = look.pal
  // The look decides the colours (only "Clean white" takes the Branding one), so the sections below use its button colour.
  const accent = look.button
  const on = look.onButton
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

  // Badges, dietary tags and allergens the owner wrote for each dish (the products table has no column for them).
  const tagFor = new Map(c.menuTags.map((t) => [t.productId, t]))
  const showBadges = c.show.menuBadges
  const showFilter = c.show.dietFilter && site.catalogue.some((g) => g.items.some((i) => tagFor.has(i.id)))

  const ways: string[] = []
  if (info?.collection) ways.push(info.prepMinutes > 0 ? `Collection · ready in about ${info.prepMinutes} min` : "Collection")
  if (info?.delivery && site.deliveryAreas.length > 0) ways.push(info.deliveryMinutes > 0 ? `Delivery · about ${info.deliveryMinutes} min` : "Delivery")
  if (info?.dineIn) ways.push("Dine-in")

  const card = "border p-5"
  const cardStyle: CSSProperties = { background: p.card, borderColor: p.line, borderRadius: look.radius }
  const h2 = `${display.className} mb-5 text-3xl font-bold tracking-tight sm:text-4xl`
  const kicker = "mb-2 text-xs font-semibold uppercase tracking-[0.2em]"

  const minAge = info?.minAge ?? 18
  const canDeliver = Boolean(info?.delivery) && site.deliveryAreas.length > 0
  const methods: WebOrderMethod[] = []
  if (info?.collection) methods.push("collection")
  if (canDeliver) methods.push("delivery")
  if (info?.dineIn) methods.push("dine_in")
  // Only what the menu shows can go in the cart: a hidden menu means an empty cart.
  const shop: ShopOptions = {
    slug: site.slug,
    waNumber: c.whatsappNumber,
    currency: site.currency,
    items: showMenu ? site.catalogue.flatMap((g) => g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, max: i.max ?? 50, restricted: g.ageRestricted }))) : [],
    areas: canDeliver ? site.deliveryAreas : [],
    methods,
    payMethods: info?.payMethods ?? [],
    walletLabel: info?.walletLabel ?? "Wallet",
    minOrder: info?.minOrder ?? null,
    maxOrder: info?.maxOrder ?? null,
    minAge,
    displayClass: display.className,
  }
  const addLabel = c.buttons.item || "Add"
  const deals = c.show.mealDeals && showMenu
    ? c.mealDeals.map((d) => resolveMeal(d, shop.items)).filter((r): r is NonNullable<typeof r> => r !== null)
    : []

  // Section order and headings come from the owner's layout (lib/site/layout.ts); a blank layout = the order below.
  const blockOrder = resolveOrder("orders", c.layout.order)
  const navOrder = navOrderOf("orders", c.layout)
  const title = (id: BlockId) => titleOf("orders", c.layout, id)

  const navLinks: Partial<Record<BlockId, ReactNode>> = {
    menu: showMenu && <a href="#menu" className="hover:underline">Menu</a>,
    delivery: showAreas && <a href="#delivery" className="hover:underline">Delivery</a>,
    reviews: showReviews && <a href="#reviews" className="hover:underline">Reviews</a>,
    faq: showFaqs && <a href="#faq" className="hover:underline">FAQ</a>,
    visit: showFind && <a href="#find" className="hover:underline">Find us</a>,
  }

  // Footer "Explore" column: the same sections as the menu bar, in the same order.
  const footerAnchors: Partial<Record<BlockId, FooterLink | false>> = {
    menu: showMenu && { href: "#menu", label: "Menu" },
    delivery: showAreas && { href: "#delivery", label: "Delivery" },
    reviews: showReviews && { href: "#reviews", label: "Reviews" },
    faq: showFaqs && { href: "#faq", label: "FAQ" },
    visit: showFind && { href: "#find", label: "Find us" },
  }
  const footerLinks = navOrder.map((id) => footerAnchors[id]).filter((l): l is FooterLink => Boolean(l))

  // The footer takes the header's colours so the page opens and closes alike. A look whose header matches the page
  // (Clean white) keeps the palette's dark band instead, so the footer still stands apart.
  const plainHeader = look.header === p.bg
  const footerPal = plainHeader ? p : { ...p, band: look.header, onBand: look.onHeader }

  const blocks: Partial<Record<BlockId, ReactNode>> = {
    menu: (
      <>
        {showMenu && (
          <section className="mx-auto mt-12 w-full max-w-5xl scroll-mt-20" id="menu" aria-labelledby="menu-h">
            <h2 id="menu-h" className={`${h2} text-center`}>{title("menu")}</h2>
            {showFilter && <MenuFilterBar p={p} accent={accent} on={on} />}
            {site.catalogue.map((g, gi) => (
              <div key={g.key} id={`cat-${g.key}`} data-cat={showFilter ? "" : undefined} className="mb-10 scroll-mt-20">
                <h3 className={`${display.className} mb-3 flex items-center justify-center gap-2 text-2xl font-bold`}>
                  {g.label}
                  {g.ageRestricted && <span className="px-2 py-0.5 text-xs font-semibold" style={{ background: p.ink, color: p.bg, borderRadius: look.pill }}>{minAge}+</span>}
                </h3>
                <ul className="flex flex-wrap justify-center gap-3">
                  {g.items.map((it) => {
                    const tag = tagFor.get(it.id)
                    const facts = showFilter ? encodeFacts({ diet: tag?.diet ?? [], allergens: tag ? tag.allergens : null }) : null
                    return (
                      <li key={it.id} data-diet={facts?.diet} data-allergens={facts?.allergens} className="flex w-[calc(50%-0.375rem)] flex-col gap-2 border p-2.5 sm:w-48" style={cardStyle}>
                        <div className="flex h-36 items-center justify-center overflow-hidden" style={{ background: look.tints[gi % look.tints.length], borderRadius: look.radius * 0.7 }}>
                          {it.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={it.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <ShopArt kind={artFor(it.name, g.label)} name={it.name} />
                          )}
                        </div>
                        <p className="font-bold leading-snug">{it.name}{showBadges && tag?.badge ? <ItemBadge id={tag.badge} accent={accent} on={on} /> : null}</p>
                        {it.description && <p className="text-[13px] leading-snug" style={{ color: p.muted }}>{it.description}</p>}
                        {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5">
                          <b className={`${display.className} text-lg`}>{m(it.price)}</b>
                          <AddToCart id={it.id} name={it.name} max={it.max ?? 50} label={addLabel} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            {info?.minOrder ? <p className="text-center text-sm" style={{ color: p.muted }}>Minimum order {m(info.minOrder)}.</p> : null}
          </section>
        )}
      </>
    ),
    delivery: (
      <>
        {showAreas && (
          <section className="mx-auto mt-14 w-full max-w-4xl scroll-mt-6 lg:mt-24" id="delivery" aria-labelledby="delivery-h">
            <h2 id="delivery-h" className={h2}>{title("delivery")}</h2>
            <div className={card} style={cardStyle}>
              {site.deliveryAreas.map((a) => (
                <div key={a.id} className="flex justify-between gap-4 border-b py-2.5 text-[15px] first:pt-0 last:border-0 last:pb-0" style={{ borderColor: p.line }}>
                  <span>{a.name}</span>
                  <span className="text-right" style={{ color: p.muted }}>
                    <b style={{ color: p.ink }}>{a.fee === 0 ? "Free" : m(a.fee)}</b>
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
        <Highlights accent={accent} c={c} p={p} display={display.className} kicker="Why us" heading={title("why")} wide />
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
        <Centered max="max-w-5xl">
        <VideoSection accent={accent} c={c} p={p} display={display.className} heading={title("video")} wide />
        </Centered>
      </>
    ),
    rate: (
      <>
        <Centered max="max-w-4xl">
        <GoogleReviews c={c} p={p} accent={accent} display={display.className} heading={title("rate")} wide />
        </Centered>
      </>
    ),
    perk: (
      <>
        <Centered max="max-w-4xl">
        <PerkCard c={c} p={p} accent={accent} display={display.className} timezone={site.timezone} preview={preview} wide />
        </Centered>
      </>
    ),
    download: (
      <>
        <Centered max="max-w-4xl">
        <DownloadCard c={c} p={p} accent={accent} />
        </Centered>
      </>
    ),
    again: (
      <>
        <Centered max="max-w-5xl">
        <AgainSection pal={p} site={site} accent={accent} on={on} display={display.className} heading={title("again")} label={label.reorder} />
        </Centered>
      </>
    ),
    deals: (
      <>
        {deals.length > 0 && (
          <section className="mt-14 scroll-mt-20" id="deals" aria-labelledby="deals-h">
            <h2 id="deals-h" className={h2}>{title("deals")}</h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {deals.map((r) => (
                <li key={r.deal.slot} className="flex flex-col items-start gap-2 border p-6" style={cardStyle}>
                  <h3 className={`${display.className} text-2xl font-bold`}>{r.deal.name}</h3>
                  {r.deal.description && <p className="text-[15px]" style={{ color: p.muted }}>{r.deal.description}</p>}
                  <ul className="grid gap-1 text-[15px]">
                    {r.lines.map((l) => <li key={l.id}>{l.qty} × {l.name}</li>)}
                  </ul>
                  <p className="mt-2 text-lg font-bold">{m(r.total)}</p>
                  <AddManyToCart lines={r.lines} label={label.mealOrder} name={r.deal.name} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    ),
    fees: (
      <>
        <Centered max="max-w-5xl">
        <FeeCheckerSection pal={p} dark={look.dark} site={site} accent={accent} on={on} display={display.className} heading={title("fees")} />
        </Centered>
      </>
    ),
    later: (
      <>
        <Centered max="max-w-5xl">
        <PreorderSection pal={p} dark={look.dark} site={site} accent={accent} on={on} display={display.className} heading={title("later")} submitLabel={label.laterSend} />
        </Centered>
      </>
    ),
    signup: (
      <>
        <Centered max="max-w-5xl">
        <SignupSection site={site} p={p} accent={accent} display={display.className} dark={look.dark} preview={preview} heading={title("signup")} />
        </Centered>
      </>
    ),
    visit: (
      <>
        {showFind && (
          <section className="mt-14 lg:mt-24 grid scroll-mt-6 gap-4 sm:grid-cols-2 lg:grid-cols-3" id="find" aria-labelledby="find-h">
            <h2 id="find-h" className={`${h2} mb-1 col-span-full`}>{title("visit")}</h2>
            {showHours && (
              <div className={card} style={cardStyle}>
                <p className={kicker} style={{ color: p.muted }}>Opening hours</p>
                {site.businessHours.map((h, i) => (
                  <div key={i} className="flex justify-between gap-4 py-1.5 text-[15px]" style={{ color: p.muted }}>
                    <span>{h.label}</span>
                    <b style={{ color: p.ink }}>{h.value}</b>
                  </div>
                ))}
              </div>
            )}
            {(showContact || info?.collectionInstructions) && (
              <div className={card} style={cardStyle}>
                {showContact && (
                  <>
                    <p className={kicker} style={{ color: p.muted }}>Address</p>
                    <p className="text-[15px] leading-relaxed">{c.address}</p>
                    <a className="mt-2 inline-block text-sm underline underline-offset-4" href={mapsHref(site.name, c.address)}>Open in Maps</a>
                  </>
                )}
                {info?.collectionInstructions && <p className="mt-3 text-sm">{info.collectionInstructions}</p>}
              </div>
            )}
            <MapEmbed c={c} name={site.name} p={p} />
          </section>
        )}
      </>
    ),
  }

  const vars = {
    "--sh-bg": p.bg, "--sh-ink": p.ink, "--sh-muted": p.muted, "--sh-line": p.line, "--sh-card": p.card,
    "--sh-header": look.header, "--sh-on-header": look.onHeader, "--sh-accent": look.accent, "--sh-on-accent": look.onAccent,
    "--sh-button": look.button, "--sh-on-button": look.onButton, "--sh-radius": `${look.radius}px`, "--sh-pill": `${look.pill}px`,
    background: p.bg, color: p.ink,
  } as CSSProperties
  const pill: CSSProperties = { borderRadius: look.pill }
  const headerPal = { ...p, bg: look.header, ink: look.onHeader, muted: look.headerMuted, card: look.header, soft: look.header, line: look.headerMuted }
  const steps = ["Add what you want to your cart", c.whatsappNumber ? "Send the order on WhatsApp" : "Send us your order", info?.payMethods?.includes("card") ? "Tap the link and pay" : "We confirm your order"]
  const timing = [
    info?.collection && info.prepMinutes > 0 ? `Ready in about ${info.prepMinutes} min` : "",
    canDeliver && info && info.deliveryMinutes > 0 ? `Delivery about ${info.deliveryMinutes} min` : "",
  ].filter(Boolean).join(" · ")

  return (
    <div id="top" className={`${FONTS[c.ordersLook].body} relative min-h-screen overflow-x-clip scroll-smooth`} style={vars} data-orders-look={c.ordersLook}>
    <ShopProvider options={shop}>
      <SiteAnnouncement site={site} preview={preview} />
      <OfferBar c={c} accent={look.accent} timezone={site.timezone} preview={preview} />

      <header className="relative overflow-hidden" style={{ background: look.header, color: look.onHeader, borderBottom: look.header === p.bg ? `1px solid ${p.line}` : undefined }}>
        <HeroPhoto url={c.heroImageUrl} alt={site.name} />
        {c.heroImageUrl && <div className="absolute inset-0" style={{ background: look.header, opacity: 0.82 }} aria-hidden />}
        <div className={`relative ${COLUMN} px-5 sm:px-8 lg:px-12`}>
          <nav className="flex flex-wrap items-center justify-between gap-3 py-4">
            <span className={`${display.className} flex items-center gap-3 text-2xl font-bold`}>
              <SiteLogo site={site} />
              {site.name}
            </span>
            <span className="flex items-center gap-5 text-sm">
              <span className="hidden items-center gap-5 sm:flex">
                {navOrder.map((id) => <Fragment key={id}>{navLinks[id]}</Fragment>)}
              </span>
              {showMenu && <CartButton />}
            </span>
          </nav>
          <div className="flex flex-wrap items-center gap-8 pb-14 pt-8">
            <div className="flex min-w-0 flex-[1_1_20rem] flex-col items-start gap-5">
              <LiveStatus slug={site.slug} p={headerPal} showOpen={c.show.openNow && !preview} showQueue={false} />
              <h1 className={`${display.className} max-w-full text-4xl font-extrabold leading-[1.05] [overflow-wrap:anywhere] sm:text-6xl`}>{c.headline}</h1>
              {c.subheadline && <p className="max-w-md text-lg leading-relaxed" style={{ color: look.headerMuted }}>{c.subheadline}</p>}
              <div className="flex flex-wrap gap-3">
                {showMenu && <a href="#menu" className="inline-flex min-h-12 items-center px-7 font-bold" style={{ ...pill, background: look.accent, color: look.onAccent }}>Start shopping</a>}
                {general && <a href={general} className="inline-flex min-h-12 items-center border-2 px-6 font-bold" style={{ ...pill, borderColor: look.headerMuted }}>{label.main}</a>}
              </div>
              {ways.length > 0 && (
                <ul className="flex flex-wrap gap-2 text-sm">
                  {ways.map((w) => <li key={w} className="border px-3 py-1" style={{ ...pill, borderColor: look.headerMuted }}>{w}</li>)}
                </ul>
              )}
            </div>
            {showMenu && (
              <div className="flex flex-[1_1_17rem] flex-col gap-3.5 p-7" style={{ background: look.accent, color: look.onAccent, borderRadius: look.radius * 1.5 }}>
                <p className={`${display.className} text-2xl font-bold`}>How it works</p>
                <ol className="grid gap-3 text-[17px]">
                  {steps.map((t, i) => <li key={t}><b>{i + 1}.</b> {t}</li>)}
                </ol>
                {timing && <p className="border-t-2 pt-3.5 font-bold" style={{ borderColor: look.onAccent }}>{timing}</p>}
              </div>
            )}
          </div>
        </div>
      </header>

      {showMenu && site.catalogue.length > 1 && (
        <nav aria-label="Categories" className="sticky top-0 z-30 border-b" style={{ background: p.bg, borderColor: p.line }}>
          <div className={`flex justify-center-safe ${COLUMN} gap-2 overflow-x-auto px-5 py-2.5 sm:px-8 lg:px-12`}>
            {site.catalogue.map((g) => (
              <a key={g.key} href={`#cat-${g.key}`} className="inline-flex min-h-11 flex-none items-center border px-4 font-bold" style={{ ...pill, background: p.card, borderColor: p.line }}>
                {g.label}
              </a>
            ))}
          </div>
        </nav>
      )}

      <div className={`${COLUMN} px-5 pb-16 sm:px-8 lg:px-12`}>
        {c.about && <p className="mx-auto mt-8 max-w-3xl text-center text-lg leading-relaxed" style={{ color: p.muted }}>{c.about}</p>}

        {blockOrder.map((id) => (
          <Fragment key={id}>{blocks[id]}</Fragment>
        ))}

        <SocialLinks c={c} p={p} />
        <WhatsAppBubble c={c} />
        <SiteOfferPopup site={site} p={p} accent={accent} preview={preview} />
      </div>

      <BookingFooter
        site={site} p={footerPal} accent={look.accent} on={look.onAccent} display={display.className}
        heading={showMenu || general ? "Ready to order?" : site.name}
        sub={showMenu ? "Fill your cart here and send it to us." : general ? "Send us a message to order." : ""}
        bookLabel="" queueLabel="" contactLabel={label.main}
        links={footerLinks} email={site.email?.trim() || ""} phone={site.phone?.trim() || ""} wa={general}
        actions={
          <>
            {showMenu && <a href="#menu" className="inline-flex items-center justify-center rounded-xl px-7 py-4 text-base font-bold" style={{ ...pill, background: look.accent, color: look.onAccent }}>Start shopping</a>}
            {general && <a href={general} className="inline-flex items-center justify-center rounded-xl px-7 py-4 text-base font-bold border-2" style={{ ...pill, borderColor: "currentColor" }}>{label.main}</a>}
          </>
        }
      />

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
    </ShopProvider>
    </div>
  )
}
