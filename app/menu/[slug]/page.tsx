// The digital menu at /menu/[slug] (and /menu on a shop's own domain): opens straight on the food.
//   ?table=7  a table QR code: the cart starts on dine-in at table 7
//   ?view=1   view only: no Add buttons and no cart
// Same published catalogue, cart and WhatsApp message as the shop website (components/site/OrdersTemplate.tsx).
import type { Metadata } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"

import { MenuFilterBar } from "@/components/site/MenuFilterBar"
import { ItemBadge, ItemMeta } from "@/components/site/orders-extras"
import { ordersLookFor } from "@/components/site/orders-looks"
import { money } from "@/components/site/parts"
import { AddToCart, CartButton, ShopProvider, type ShopOptions } from "@/components/site/ShopCart"
import { loadPublishedSite } from "@/lib/site/load-site"
import { encodeFacts } from "@/lib/site/menu-tags"
import type { WebOrderMethod } from "@/lib/site/web-order"

const grotesk = Space_Grotesk({ subsets: ["latin"], display: "swap" })
const inter = Inter({ subsets: ["latin"], display: "swap" })

// Warm light palette — cream, soft paper, charcoal text, amber accent
const BG = "#f7f3ec"
const CARD = "#ffffff"
const INK = "#1c1917"
const MUTED = "#78716c"
const LINE = "#e7e0d6"
const ACCENT = "#e07a2f"
const ON = "#ffffff"

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ table?: string | string[]; view?: string | string[] }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await loadPublishedSite((await params).slug)
  return { title: site ? `${site.name} menu` : "Menu", robots: { index: false } }
}

export default async function MenuPage({ params, searchParams }: Props) {
  const { slug } = await params
  const query = await searchParams
  const site = await loadPublishedSite(slug)
  if (!site || site.template !== "orders") notFound()

  const { content: c, orderInfo: info } = site
  const viewOnly = query.view === "1"
  const table = !viewOnly && info?.dineIn && typeof query.table === "string" ? query.table.trim().slice(0, 20) : ""

  const methods: WebOrderMethod[] = []
  if (info?.collection) methods.push("collection")
  if (info?.delivery && site.deliveryAreas.length > 0) methods.push("delivery")
  if (info?.dineIn) methods.push("dine_in")
  const minAge = info?.minAge ?? 18
  const shop: ShopOptions = {
    slug: site.slug,
    waNumber: c.whatsappNumber,
    currency: site.currency,
    items: site.catalogue.flatMap((g) =>
      g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, max: i.max ?? 50, restricted: g.ageRestricted })),
    ),
    areas: methods.includes("delivery") ? site.deliveryAreas : [],
    methods,
    payMethods: info?.payMethods ?? [],
    walletLabel: info?.walletLabel ?? "Wallet",
    minOrder: info?.minOrder ?? null,
    maxOrder: info?.maxOrder ?? null,
    minAge,
    displayClass: grotesk.className,
  }

  const tagFor = new Map(c.menuTags.map((t) => [t.productId, t]))
  const showFilter = c.show.dietFilter && site.catalogue.some((g) => g.items.some((i) => tagFor.has(i.id)))
  const pal = { ...ordersLookFor("midnight", site.accent).pal, bg: BG, card: CARD, ink: INK, muted: MUTED, line: LINE }
  const vars = {
    "--sh-bg": BG,
    "--sh-card": CARD,
    "--sh-ink": INK,
    "--sh-muted": MUTED,
    "--sh-line": LINE,
    "--sh-header": CARD,
    "--sh-on-header": INK,
    "--sh-accent": ACCENT,
    "--sh-on-accent": ON,
    "--sh-button": ACCENT,
    "--sh-on-button": ON,
    "--sh-radius": "16px",
    "--sh-pill": "999px",
    background: BG,
    color: INK,
  } as CSSProperties

  return (
    <div className={`${inter.className} min-h-screen scroll-smooth antialiased`} style={vars}>
      <ShopProvider options={shop} initialTable={table}>
        {/* Header */}
        <header className="mx-auto max-w-2xl px-5 pb-2 pt-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: MUTED }}>
                Menu
              </p>
              <h1 className={`${grotesk.className} text-[1.85rem] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]`}>
                {site.name}
              </h1>
            </div>
            <div className="flex flex-none items-center gap-2 pt-1">
              {table && (
                <span
                  className="rounded-full border px-3.5 py-1.5 text-sm font-semibold"
                  style={{ borderColor: `${ACCENT}44`, color: ACCENT, background: `${ACCENT}12` }}
                >
                  Table {table}
                </span>
              )}
              {!viewOnly && <CartButton />}
            </div>
          </div>
        </header>

        {/* Category nav */}
        <nav aria-label="Categories" className="sticky top-0 z-30 backdrop-blur-md" style={{ background: `${BG}f2` }}>
          <div className="mx-auto flex max-w-2xl gap-2 overflow-x-auto px-5 py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {site.catalogue.map((g) => (
              <a
                key={g.key}
                href={`#cat-${g.key}`}
                className="inline-flex min-h-10 flex-none items-center rounded-full border px-4 text-sm font-semibold shadow-sm transition active:scale-[0.98]"
                style={{ borderColor: LINE, color: INK, background: CARD }}
              >
                {g.label}
              </a>
            ))}
          </div>
        </nav>

        <main className="mx-auto max-w-2xl px-5 pb-32 pt-2">
          <section>
            {showFilter && <MenuFilterBar p={pal} accent={ACCENT} on={ON} />}
            {site.catalogue.length === 0 && (
              <p className="py-16 text-center text-sm" style={{ color: MUTED }}>
                The menu is being updated. Please ask our team.
              </p>
            )}

            {site.catalogue.map((g) => {
              const hero = g.items.find((i) => i.imageUrl)?.id
              return (
                <div key={g.key} id={`cat-${g.key}`} data-cat={showFilter ? "" : undefined} className="mb-10 scroll-mt-24">
                  <div className="mb-4 flex items-baseline gap-2">
                    <h2 className={`${grotesk.className} text-xl font-bold tracking-tight`}>{g.label}</h2>
                    {g.ageRestricted && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
                        style={{ background: `${ACCENT}18`, color: ACCENT }}
                      >
                        {minAge}+
                      </span>
                    )}
                  </div>

                  <ul className="grid gap-3.5">
                    {g.items.map((it) => {
                      const tag = tagFor.get(it.id)
                      const facts = showFilter
                        ? encodeFacts({ diet: tag?.diet ?? [], allergens: tag ? tag.allergens : null })
                        : null
                      const big = it.id === hero
                      return (
                        <li
                          key={it.id}
                          data-diet={facts?.diet}
                          data-allergens={facts?.allergens}
                          className="overflow-hidden rounded-2xl border shadow-sm"
                          style={{ background: CARD, borderColor: LINE }}
                        >
                          {big && it.imageUrl ? (
                            <div>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={it.imageUrl} alt="" loading="lazy" className="h-48 w-full object-cover sm:h-56" />
                              <div className="flex flex-col gap-2 p-4">
                                <h3 className={`${grotesk.className} text-lg font-bold leading-snug`}>
                                  {it.name}
                                  {c.show.menuBadges && tag?.badge ? (
                                    <ItemBadge id={tag.badge} accent={ACCENT} on={ON} />
                                  ) : null}
                                </h3>
                                {it.description && (
                                  <p className="text-sm leading-relaxed" style={{ color: MUTED }}>
                                    {it.description}
                                  </p>
                                )}
                                {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                                <div className="mt-1 flex items-center justify-between gap-3">
                                  <b className="text-[1.05rem] tabular-nums">{money(it.price, site.currency)}</b>
                                  {!viewOnly && (
                                    <AddToCart id={it.id} name={it.name} max={it.max ?? 50} label={c.buttons.item || "Add"} />
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex gap-3.5 p-3">
                              {it.imageUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={it.imageUrl}
                                  alt=""
                                  loading="lazy"
                                  className="h-[5.5rem] w-[5.5rem] flex-none rounded-xl object-cover"
                                />
                              )}
                              <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <h3 className={`${grotesk.className} text-[0.95rem] font-bold leading-snug`}>
                                  {it.name}
                                  {c.show.menuBadges && tag?.badge ? (
                                    <ItemBadge id={tag.badge} accent={ACCENT} on={ON} />
                                  ) : null}
                                </h3>
                                {it.description && (
                                  <p className="line-clamp-2 text-sm leading-relaxed" style={{ color: MUTED }}>
                                    {it.description}
                                  </p>
                                )}
                                {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                                  <b className="text-sm tabular-nums">{money(it.price, site.currency)}</b>
                                  {!viewOnly && (
                                    <AddToCart id={it.id} name={it.name} max={it.max ?? 50} label={c.buttons.item || "Add"} />
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </section>
        </main>
      </ShopProvider>
    </div>
  )
}
