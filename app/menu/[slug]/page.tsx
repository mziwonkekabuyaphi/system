// The digital menu at /menu/[slug] (and /menu on a shop's own domain): opens straight on the food.
//   ?table=7  a table QR code: the cart starts on dine-in at table 7
//   ?view=1   view only: no Add buttons and no cart
// Same published catalogue, cart and WhatsApp message as the shop website (components/site/OrdersTemplate.tsx).
import type { Metadata } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"

import { ItemPhoto, MenuSearch } from "@/components/site/MenuExtras"
import { MenuFilterBar } from "@/components/site/MenuFilterBar"
import { ItemBadge, ItemMeta } from "@/components/site/orders-extras"
import { ordersLookFor } from "@/components/site/orders-looks"
import { money, onColor, SiteLogo } from "@/components/site/parts"
import { AddToCart, CartButton, OrderAgain, ShopProvider, type ShopOptions } from "@/components/site/ShopCart"
import { loadPublishedSite } from "@/lib/site/load-site"
import { encodeFacts } from "@/lib/site/menu-tags"
import type { WebOrderMethod } from "@/lib/site/web-order"

const grotesk = Space_Grotesk({ subsets: ["latin"], display: "swap" })
const inter = Inter({ subsets: ["latin"], display: "swap" })

// Neutral ground and text. The header and buttons take each shop's own brand colours.
const BG = "#F5F6F8"
const CARD = "#ffffff"
const INK = "#111827"
const MUTED = "#55627A"
const LINE = "#E1E5EC"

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
      g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, max: i.max ?? 50, restricted: g.ageRestricted, image: i.imageUrl })),
    ),
    areas: methods.includes("delivery") ? site.deliveryAreas : [],
    methods,
    payMethods: info?.payMethods ?? [],
    walletLabel: info?.walletLabel ?? "Wallet",
    minOrder: info?.minOrder ?? null,
    maxOrder: info?.maxOrder ?? null,
    minAge,
    displayClass: grotesk.className,
    variant: "page",
  }

  // Primary colour for the header, secondary for buttons (primary again when the shop set no secondary).
  const HEADER = site.accent
  const ON_HEADER = onColor(HEADER)
  const ACCENT = site.secondary ?? site.accent
  const ON = onColor(ACCENT)

  const tagFor = new Map(c.menuTags.map((t) => [t.productId, t]))
  const showFilter = c.show.dietFilter && site.catalogue.some((g) => g.items.some((i) => tagFor.has(i.id)))
  const pal = { ...ordersLookFor("midnight", site.accent).pal, bg: BG, card: CARD, ink: INK, muted: MUTED, line: LINE }
  const vars = {
    "--sh-bg": BG,
    "--sh-card": CARD,
    "--sh-ink": INK,
    "--sh-muted": MUTED,
    "--sh-line": LINE,
    "--sh-header": HEADER,
    "--sh-on-header": ON_HEADER,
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
        <header className="px-5 pb-5 pt-7" style={{ background: HEADER, color: ON_HEADER }}>
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <SiteLogo site={site} />
              <div className="min-w-0 flex-1">
                <h1 className={`${grotesk.className} text-3xl font-bold leading-tight [overflow-wrap:anywhere]`}>{site.name}</h1>
                <p className="mt-1 text-sm opacity-80">{table ? `Dine in, table ${table}` : "Tap a photo for a closer look"}</p>
              </div>
              {!viewOnly && <CartButton />}
            </div>
            <MenuSearch />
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
            {!viewOnly && <div className="mb-4 empty:hidden"><OrderAgain /></div>}
            {showFilter && <MenuFilterBar p={pal} accent={ACCENT} on={ON} />}
            {site.catalogue.length === 0 && (
              <p className="py-16 text-center text-sm" style={{ color: MUTED }}>
                The menu is being updated. Please ask our team.
              </p>
            )}

            {site.catalogue.map((g) => (
              <div key={g.key} id={`cat-${g.key}`} data-group="" data-cat={showFilter ? "" : undefined} className="mb-9 scroll-mt-24">
                <h2 className={`${grotesk.className} mb-3 text-xl font-bold`}>
                  {g.label}
                  {g.ageRestricted && <span className="ml-2 text-sm">{minAge}+</span>}
                </h2>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {g.items.map((it) => {
                    const tag = tagFor.get(it.id)
                    const facts = showFilter ? encodeFacts({ diet: tag?.diet ?? [], allergens: tag ? tag.allergens : null }) : null
                    const price = money(it.price, site.currency)
                    const add = !viewOnly && <AddToCart id={it.id} name={it.name} max={it.max ?? 50} label={c.buttons.item || "Add"} />
                    return (
                      <li key={it.id} data-name={it.name.toLowerCase()} data-diet={facts?.diet} data-allergens={facts?.allergens}
                        className="overflow-hidden rounded-2xl" style={{ background: CARD }}>
                        <div className="flex h-full flex-col">
                          <ItemPhoto name={it.name} src={it.imageUrl} description={it.description} price={price}>{add}</ItemPhoto>
                          <div className="flex flex-1 flex-col gap-1 p-3">
                            <h3 className={`${grotesk.className} text-[0.95rem] font-bold leading-snug`}>
                              {it.name}
                              {c.show.menuBadges && tag?.badge ? <ItemBadge id={tag.badge} accent={ACCENT} on={ON} /> : null}
                            </h3>
                            {it.description && <p className="line-clamp-2 text-xs" style={{ color: MUTED }}>{it.description}</p>}
                            {showFilter && tag ? <ItemMeta tag={tag} /> : null}
                            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                              <b className="tabular-nums">{price}</b>
                              {add}
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </section>
        </main>
      </ShopProvider>
    </div>
  )
}
