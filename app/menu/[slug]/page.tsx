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

const BG = "#161412", CARD = "#24201d", INK = "#f6f1ea", MUTED = "#b9b0a4", LINE = "#4a433c", ACCENT = "#ffb347", ON = "#1b1205"

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ table?: string | string[]; view?: string | string[] }> }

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
    items: site.catalogue.flatMap((g) => g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, max: i.max ?? 50, restricted: g.ageRestricted }))),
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
    "--sh-bg": BG, "--sh-card": CARD, "--sh-ink": INK, "--sh-muted": MUTED, "--sh-line": LINE,
    "--sh-header": BG, "--sh-on-header": INK, "--sh-accent": ACCENT, "--sh-on-accent": ON,
    "--sh-button": ACCENT, "--sh-on-button": ON, "--sh-radius": "16px", "--sh-pill": "999px",
    background: BG, color: INK,
  } as CSSProperties

  return (
    <div className={`${inter.className} min-h-screen scroll-smooth`} style={vars}>
      <ShopProvider options={shop} initialTable={table}>
        <header className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 pb-3 pt-6">
          <h1 className={`${grotesk.className} text-3xl font-bold [overflow-wrap:anywhere]`}>{site.name}</h1>
          <div className="flex flex-none items-center gap-2">
            {table && <span className="rounded-2xl border px-3 py-2 text-sm font-bold" style={{ borderColor: ACCENT, color: ACCENT }}>Table {table}</span>}
            {!viewOnly && <CartButton />}
          </div>
        </header>

        <nav aria-label="Categories" className="sticky top-0 z-30" style={{ background: BG }}>
          <div className="mx-auto flex max-w-2xl gap-2 overflow-x-auto px-5 py-3">
            {site.catalogue.map((g) => (
              <a key={g.key} href={`#cat-${g.key}`} className="inline-flex min-h-11 flex-none items-center rounded-full border px-4 font-bold" style={{ borderColor: LINE }}>{g.label}</a>
            ))}
          </div>
        </nav>

        <main className="mx-auto max-w-2xl px-5 pb-28">
          <section>
            {showFilter && <MenuFilterBar p={pal} accent={ACCENT} on={ON} />}
            {site.catalogue.length === 0 && <p style={{ color: MUTED }}>The menu is being updated. Please ask our team.</p>}
            {site.catalogue.map((g) => {
              const hero = g.items.find((i) => i.imageUrl)?.id
              return (
                <div key={g.key} id={`cat-${g.key}`} data-cat={showFilter ? "" : undefined} className="mb-8 scroll-mt-20">
                  <h2 className={`${grotesk.className} mb-3 text-2xl font-bold`}>{g.label}{g.ageRestricted ? ` (${minAge}+)` : ""}</h2>
                  <ul className="grid gap-3">
                    {g.items.map((it) => {
                      const tag = tagFor.get(it.id)
                      const facts = showFilter ? encodeFacts({ diet: tag?.diet ?? [], allergens: tag ? tag.allergens : null }) : null
                      const big = it.id === hero
                      return (
                        <li key={it.id} data-diet={facts?.diet} data-allergens={facts?.allergens} className="overflow-hidden rounded-2xl" style={{ background: CARD }}>
                          <div className={big ? "" : "flex gap-3 p-2.5"}>
                            {it.imageUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={it.imageUrl} alt="" loading="lazy" className={big ? "h-52 w-full object-cover" : "h-24 w-24 flex-none rounded-xl object-cover"} />
                            )}
                            <div className={`flex min-w-0 flex-1 flex-col gap-1 ${big ? "p-4" : ""}`}>
                              <h3 className={`${grotesk.className} text-lg font-bold leading-snug`}>{it.name}{c.show.menuBadges && tag?.badge ? <ItemBadge id={tag.badge} accent={ACCENT} on={ON} /> : null}</h3>
                              {it.description && <p className="text-sm" style={{ color: MUTED }}>{it.description}</p>}
                              {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                              <div className="mt-auto flex items-center justify-between gap-2">
                                <b className="text-base">{money(it.price, site.currency)}</b>
                                {!viewOnly && <AddToCart id={it.id} name={it.name} max={it.max ?? 50} label={c.buttons.item || "Add"} />}
                              </div>
                            </div>
                          </div>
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
