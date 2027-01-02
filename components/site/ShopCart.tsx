// components/site/ShopCart.tsx
"use client"

// The cart of the WhatsApp Orders shop: add buttons, the cart drawer and "Send order on WhatsApp".
// Nothing is ordered or paid on this page. The cart becomes a WhatsApp message (lib/site/web-order.ts); the ordering
// assistant re-checks every item, price, fee and stock level, then sends the payment link or asks what's missing.
// The cart is remembered in the visitor's browser only. Colours come from the look's CSS variables (--sh-*).

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

import { deliveryQuote } from "@/lib/site/delivery"
import { WEB_ORDER_MAX_LINES, webOrderLink, type WebOrderMethod, type WebOrderPay } from "@/lib/site/web-order"

export interface ShopItem {
  id: string
  name: string
  price: number
  max: number
  restricted: boolean
  image?: string | null
}
export interface ShopArea {
  id: string
  name: string
  fee: number
  freeOver: number | null
}
export interface ShopOptions {
  slug: string
  waNumber: string
  currency: string
  items: ShopItem[]
  areas: ShopArea[]
  methods: WebOrderMethod[]
  payMethods: WebOrderPay[]
  walletLabel: string
  minOrder: number | null
  maxOrder: number | null
  minAge: number
  /** The look's heading font, for the cart's own headings. */
  displayClass: string
  /** "page": the digital menu's full-screen checkout. Default: the side drawer. */
  variant?: "page"
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", {
      style: "currency",
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount)
  } catch {
    return `${amount}`
  }
}

interface Shop {
  qty: (id: string) => number
  change: (ids: { id: string; by: number }[]) => void
  count: number
  total: number
  open: () => void
  fmt: (n: number) => string
  last: Record<string, number> | null
  reorder: () => void
}
const ShopContext = createContext<Shop | null>(null)
const useShop = () => {
  const s = useContext(ShopContext)
  if (!s) throw new Error("ShopProvider is missing")
  return s
}

const btn = "inline-flex min-h-11 items-center justify-center font-semibold transition active:scale-[0.98]"
const solid = {
  background: "var(--sh-button)",
  color: "var(--sh-on-button)",
  borderRadius: "var(--sh-pill)",
} as const
const outline = {
  border: "1.5px solid var(--sh-line)",
  color: "var(--sh-ink)",
  borderRadius: "var(--sh-pill)",
  background: "transparent",
} as const
const field = "min-h-11 w-full border px-3.5 text-base"
const fieldStyle = {
  borderColor: "var(--sh-line)",
  background: "var(--sh-bg)",
  color: "var(--sh-ink)",
  borderRadius: "12px",
} as const

const METHOD_LABEL: Record<WebOrderMethod, string> = {
  collection: "Collect",
  delivery: "Delivery",
  dine_in: "Eat in",
}

export function ShopProvider({
  options,
  children,
  initialTable = "",
}: {
  options: ShopOptions
  children: ReactNode
  /** From a table QR code: starts the cart on dine-in at this table. */
  initialTable?: string
}) {
  const { items, areas, methods, payMethods, currency } = options
  const [cart, setCart] = useState<Record<string, number>>({})
  const [isOpen, setOpen] = useState(false)
  const [method, setMethod] = useState<WebOrderMethod | null>(
    initialTable && methods.includes("dine_in") ? "dine_in" : (methods[0] ?? null),
  )
  const [areaId, setAreaId] = useState(areas[0]?.id ?? "")
  const [address, setAddress] = useState("")
  const [table, setTable] = useState(initialTable)
  const [pay, setPay] = useState<WebOrderPay | null>(payMethods.includes("card") ? "card" : (payMethods[0] ?? null))
  const [adult, setAdult] = useState(false)
  const [pending, setPending] = useState<{ id: string; by: number }[] | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [last, setLast] = useState<Record<string, number> | null>(null)
  const page = options.variant === "page"
  const key = `shop-cart:${options.slug}`

  // Storage can be blocked (private windows): the cart then just lasts while the page is open.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>
      const clean: Record<string, number> = {}
      for (const it of items) {
        const n = Math.floor(Number(saved[it.id]))
        if (n > 0) clean[it.id] = Math.min(n, it.max)
      }
      setCart(clean)
      setLast(JSON.parse(localStorage.getItem(`${key}:last`) ?? "null"))
      if (sessionStorage.getItem(`${key}:adult`) === "1") setAdult(true)
    } catch {}
    setLoaded(true)
  }, [key, items])
  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(key, JSON.stringify(cart))
    } catch {}
  }, [cart, key, loaded])

  useEffect(() => {
    if (!isOpen && !pending) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false)
        setPending(null)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [isOpen, pending])

  const apply = (changes: { id: string; by: number }[]) =>
    setCart((old) => {
      const next = { ...old }
      for (const { id, by } of changes) {
        const item = items.find((i) => i.id === id)
        if (!item) continue
        if (!next[id] && Object.keys(next).length >= WEB_ORDER_MAX_LINES) continue
        const n = Math.max(0, Math.min(item.max, (next[id] ?? 0) + by))
        if (n) next[id] = n
        else delete next[id]
      }
      return next
    })

  const change = (changes: { id: string; by: number }[]) => {
    const needsAge = !page && !adult && changes.some((c) => c.by > 0 && items.find((i) => i.id === c.id)?.restricted)
    if (needsAge) setPending(changes)
    else apply(changes)
  }

  const lines = useMemo(() => items.filter((i) => cart[i.id]).map((i) => ({ ...i, qty: cart[i.id] })), [items, cart])
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const subtotal = Math.round(lines.reduce((n, l) => n + l.qty * l.price, 0) * 100) / 100
  const area = areas.find((a) => a.id === areaId) ?? null
  const fee = method === "delivery" && area ? deliveryQuote(area, subtotal, null).fee : 0
  const total = subtotal + fee
  const fmt = (n: number) => money(n, currency)

  const problem =
    lines.length === 0
      ? "Add at least one item."
      : page && !adult && lines.some((l) => l.restricted)
        ? `Tick the box to confirm you are ${options.minAge} or older.`
        : options.minOrder && subtotal < options.minOrder
        ? `The minimum order is ${fmt(options.minOrder)}.`
        : options.maxOrder && subtotal > options.maxOrder
          ? `The most you can order at once is ${fmt(options.maxOrder)}.`
          : method === "delivery" && address.trim().length < 5
            ? "Type your street address."
            : method === "dine_in" && !table.trim()
              ? "Type your table number."
              : !options.waNumber
                ? "This shop hasn’t added its WhatsApp number yet."
                : ""
  const href = problem
    ? null
    : webOrderLink(options.waNumber, {
        lines: lines.map((l) => ({ name: l.name, qty: l.qty })),
        method,
        area: area?.name ?? "",
        address,
        table,
        pay,
      })

  const reorder = () => {
    if (!last) return
    change(Object.entries(last).map(([id, n]) => ({ id, by: n - (cart[id] ?? 0) })).filter((c) => c.by > 0))
    setOpen(true)
  }
  const remember = () => {
    setLast(cart)
    try {
      localStorage.setItem(`${key}:last`, JSON.stringify(cart))
    } catch {}
  }
  const extras = items.filter((i) => !cart[i.id] && i.image).slice(0, 4)
  const freeLeft = method === "delivery" && area?.freeOver ? area.freeOver - subtotal : 0

  const choice = <T extends string>(value: T, current: T | null, set: (v: T) => void, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={current === value}
      onClick={() => set(value)}
      className={`${btn} flex-1 px-3 text-sm`}
      style={current === value ? solid : { ...outline, background: "var(--sh-bg)" }}
    >
      {label}
    </button>
  )

  return (
    <ShopContext.Provider value={{ qty: (id) => cart[id] ?? 0, change, count, total: subtotal, open: () => setOpen(true), fmt, last, reorder }}>
      {children}

      {/* Floating cart bar */}
      {count > 0 && !isOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-5 pt-8">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={`${btn} pointer-events-auto min-h-[3.4rem] w-full max-w-md gap-3 px-6 text-base shadow-2xl`}
            style={{
              background: "var(--sh-accent)",
              color: "var(--sh-on-accent)",
              borderRadius: "var(--sh-pill)",
              boxShadow: "0 12px 40px -8px color-mix(in srgb, var(--sh-accent) 55%, transparent)",
            }}
          >
            <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-black/15 px-2 text-sm font-bold">
              {count}
            </span>
            <span className="flex-1 text-left font-semibold">View cart</span>
            <span className="font-bold tabular-nums">{fmt(subtotal)}</span>
          </button>
        </div>
      )}

      {/* Cart drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Your order"
            className={`flex h-full w-full flex-col shadow-2xl ${page ? "mx-auto max-w-2xl" : "max-w-md"}`}
            style={{ background: "var(--sh-card)", color: "var(--sh-ink)" }}
          >
            <div
              className="flex items-center justify-between gap-3 px-5 py-4"
              style={page ? { background: "var(--sh-header)", color: "var(--sh-on-header)" } : { borderBottom: "1px solid var(--sh-line)" }}
            >
              <div>
                <p className={`${options.displayClass} text-xl font-bold tracking-tight`}>Your order</p>
                {count > 0 && (
                  <p className="text-xs" style={{ color: page ? "inherit" : "var(--sh-muted)" }}>
                    {count} item{count === 1 ? "" : "s"}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`${btn} h-10 w-10 rounded-full border text-lg`}
                style={{ borderColor: "var(--sh-line)", color: page ? "inherit" : "var(--sh-ink)" }}
                aria-label="Back to menu"
              >
                ×
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {lines.length === 0 && (
                <p className="py-10 text-center text-sm" style={{ color: "var(--sh-muted)" }}>
                  Your cart is empty. Add something tasty.
                </p>
              )}

              {lines.map((l) => (
                <div key={l.id} className="flex items-center gap-3">
                  {page && l.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.image} alt="" className="h-16 w-16 flex-none rounded-xl object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{l.name}</p>
                    <p className="mt-0.5 text-sm tabular-nums" style={{ color: "var(--sh-muted)" }}>
                      {fmt(l.qty * l.price)}
                    </p>
                  </div>
                  <Stepper name={l.name} qty={l.qty} max={l.max} onChange={(by) => change([{ id: l.id, by }])} />
                </div>
              ))}

              {page && lines.length > 0 && extras.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold">Add something extra</p>
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {extras.map((x) => (
                      <button key={x.id} type="button" onClick={() => change([{ id: x.id, by: 1 }])} className="w-28 flex-none text-left text-xs font-semibold">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={x.image!} alt="" className="mb-1 aspect-square w-full rounded-xl object-cover" />
                        <span className="line-clamp-2">{x.name}</span>
                        <span>+ {fmt(x.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {methods.length > 0 && (
                <fieldset>
                  <legend className="mb-2.5 text-sm font-semibold" style={{ color: "var(--sh-muted)" }}>
                    How do you want it?
                  </legend>
                  <div className="flex gap-2">{methods.map((m) => choice(m, method, setMethod, page && m === "dine_in" ? "Dine in" : METHOD_LABEL[m]))}</div>
                </fieldset>
              )}

              {method === "delivery" && (
                <div className="space-y-3">
                  <label className="block text-sm font-semibold">
                    Delivery area
                    <select
                      value={areaId}
                      onChange={(e) => setAreaId(e.target.value)}
                      className={`${field} mt-1.5 font-normal`}
                      style={fieldStyle}
                    >
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · {a.fee ? fmt(a.fee) : "Free"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-semibold">
                    Street address
                    <input
                      value={address}
                      maxLength={200}
                      autoComplete="street-address"
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House number and street"
                      className={`${field} mt-1.5 font-normal`}
                      style={fieldStyle}
                    />
                  </label>
                </div>
              )}

              {method === "dine_in" && (
                <label className="block text-sm font-semibold">
                  Table number
                  <input
                    value={table}
                    maxLength={20}
                    onChange={(e) => setTable(e.target.value)}
                    placeholder="e.g. 7"
                    className={`${field} mt-1.5 font-normal`}
                    style={fieldStyle}
                  />
                </label>
              )}

              {page && freeLeft > 0 && area?.freeOver && (
                <label className="block text-sm font-semibold">
                  Add {fmt(freeLeft)} more for free delivery
                  <progress value={subtotal} max={area.freeOver} className="mt-1.5 h-2 w-full" style={{ accentColor: "var(--sh-accent)" }} />
                </label>
              )}

              {payMethods.length > 1 && (
                <fieldset>
                  <legend className="mb-2.5 text-sm font-semibold" style={{ color: "var(--sh-muted)" }}>
                    Pay with
                  </legend>
                  <div className="flex gap-2">
                    {payMethods.map((m) =>
                      choice(m, pay, setPay, m === "card" ? "Card link" : m === "cash" ? "Cash" : options.walletLabel),
                    )}
                  </div>
                </fieldset>
              )}

              {page && lines.some((l) => l.restricted) && (
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={adult}
                    className="h-6 w-6 flex-none"
                    style={{ accentColor: "var(--sh-accent)" }}
                    onChange={(e) => {
                      setAdult(e.target.checked)
                      try {
                        sessionStorage.setItem(`${key}:adult`, e.target.checked ? "1" : "0")
                      } catch {}
                    }}
                  />
                  I am {options.minAge} or older
                </label>
              )}

              {page && lines.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold">What happens next</p>
                  <ol className="space-y-2">
                    {["Send your order on WhatsApp", "We check it and reply", method === "delivery" ? "We deliver to you" : method === "dine_in" ? "We bring it to your table" : "You collect it"].map((t, n) => (
                      <li key={t} className="flex items-center gap-3 text-sm">
                        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full font-bold" style={solid}>{n + 1}</span>
                        {t}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t p-5" style={{ borderColor: "var(--sh-line)" }}>
              <div className="space-y-1 text-sm">
                <p className="flex justify-between" style={{ color: "var(--sh-muted)" }}>
                  <span>Items</span>
                  <span className="tabular-nums">{fmt(subtotal)}</span>
                </p>
                {method === "delivery" && (
                  <p className="flex justify-between" style={{ color: "var(--sh-muted)" }}>
                    <span>Delivery</span>
                    <span className="tabular-nums">{fee ? fmt(fee) : "Free"}</span>
                  </p>
                )}
              </div>
              <p className={`${options.displayClass} flex justify-between text-2xl font-bold tracking-tight`}>
                <span>Total</span>
                <span className="tabular-nums">{fmt(total)}</span>
              </p>
              <p role="status" className="min-h-5 text-sm" style={{ color: "var(--sh-muted)" }}>
                {problem ||
                  (pay === "card"
                    ? "We’ll reply on WhatsApp with your secure payment link."
                    : "We’ll reply on WhatsApp to confirm your order.")}
              </p>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  onClick={remember}
                  rel="noopener noreferrer"
                  className={`${btn} min-h-14 w-full text-base`}
                  style={solid}
                >
                  Send order on WhatsApp
                </a>
              ) : (
                <button type="button" disabled className={`${btn} min-h-14 w-full text-base opacity-45`} style={solid}>
                  Send order on WhatsApp
                </button>
              )}
              {lines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart({})}
                  className="min-h-10 w-full text-sm underline underline-offset-4 opacity-70 transition hover:opacity-100"
                >
                  Empty cart
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-5 backdrop-blur-[2px]">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Age check"
            className="w-full max-w-sm space-y-4 p-6 shadow-2xl"
            style={{ background: "var(--sh-card)", color: "var(--sh-ink)", borderRadius: "var(--sh-radius)" }}
          >
            <p className={`${options.displayClass} text-2xl font-bold tracking-tight`}>Are you {options.minAge} or older?</p>
            <p className="text-sm leading-relaxed" style={{ color: "var(--sh-muted)" }}>
              We need to check before adding age-restricted items.
            </p>
            <button
              type="button"
              autoFocus
              className={`${btn} w-full`}
              style={solid}
              onClick={() => {
                setAdult(true)
                try {
                  sessionStorage.setItem(`${key}:adult`, "1")
                } catch {}
                apply(pending)
                setPending(null)
              }}
            >
              Yes, I am
            </button>
            <button type="button" className={`${btn} w-full`} style={outline} onClick={() => setPending(null)}>
              No
            </button>
          </div>
        </div>
      )}
    </ShopContext.Provider>
  )
}

function Stepper({ name, qty, max, onChange }: { name: string; qty: number; max: number; onChange: (by: number) => void }) {
  return (
    <div className="flex items-center overflow-hidden rounded-full" style={solid}>
      <button type="button" aria-label={`Remove one ${name}`} onClick={() => onChange(-1)} className="flex h-10 w-9 items-center justify-center text-lg">
        −
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
      <button
        type="button"
        aria-label={`Add one ${name}`}
        disabled={qty >= max}
        onClick={() => onChange(1)}
        className="flex h-10 w-9 items-center justify-center text-lg disabled:opacity-40"
      >
        +
      </button>
    </div>
  )
}

/** "Add" until the item is in the cart, then − qty +. */
export function AddToCart({ id, name, max, label }: { id: string; name: string; max: number; label: string }) {
  const shop = useShop()
  const qty = shop.qty(id)
  if (qty > 0) return <Stepper name={name} qty={qty} max={max} onChange={(by) => shop.change([{ id, by }])} />
  return (
    <button
      type="button"
      aria-label={`${label} ${name}`}
      onClick={() => shop.change([{ id, by: 1 }])}
      className={`${btn} min-w-[4.25rem] px-4 text-sm`}
      style={solid}
    >
      {label}
    </button>
  )
}

/** A meal deal: puts all its items in the cart at once. */
export function AddManyToCart({ lines, label, name }: { lines: { id: string; qty: number }[]; label: string; name: string }) {
  const shop = useShop()
  return (
    <button
      type="button"
      onClick={() => {
        shop.change(lines.map((l) => ({ id: l.id, by: l.qty })))
      }}
      className={`${btn} px-5 text-[15px]`}
      style={solid}
    >
      {label}
    </button>
  )
}

export function OrderAgain() {
  const shop = useShop()
  if (shop.count > 0 || !shop.last || Object.keys(shop.last).length === 0) return null
  return (
    <button type="button" onClick={shop.reorder} className={`${btn} w-full px-4 text-sm`} style={outline}>
      Order the same as last time
    </button>
  )
}

export function CartButton() {
  const shop = useShop()
  if (shop.count === 0) return null
  return (
    <button
      type="button"
      onClick={shop.open}
      className={`${btn} relative h-11 min-w-11 rounded-full border px-3.5 text-sm`}
      style={{ borderColor: "var(--sh-line)", color: "var(--sh-ink)", background: "var(--sh-card)" }}
      aria-label={`Open cart, ${shop.count} items`}
    >
      Cart
      <span
        className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold"
        style={{ background: "var(--sh-accent)", color: "var(--sh-on-accent)" }}
      >
        {shop.count}
      </span>
    </button>
  )
}
