// components/site/ShopCart.tsx
"use client"

// The cart of the WhatsApp Orders shop: add buttons, the cart drawer and "Send order on WhatsApp".
// Nothing is ordered or paid on this page. The cart becomes a WhatsApp message (lib/site/web-order.ts); the ordering
// assistant re-checks every item, price, fee and stock level, then sends the payment link or asks what's missing.
// The cart is remembered in the visitor's browser only. Colours come from the look's CSS variables (--sh-*).

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

import { deliveryQuote } from "@/lib/site/delivery"
import { WEB_ORDER_MAX_LINES, webOrderLink, type WebOrderMethod, type WebOrderPay } from "@/lib/site/web-order"

export interface ShopItem { id: string; name: string; price: number; max: number; restricted: boolean }
export interface ShopArea { id: string; name: string; fee: number; freeOver: number | null }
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
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount)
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
}
const ShopContext = createContext<Shop | null>(null)
const useShop = () => {
  const s = useContext(ShopContext)
  if (!s) throw new Error("ShopProvider is missing")
  return s
}

const btn = "inline-flex min-h-11 items-center justify-center font-bold"
const solid = { background: "var(--sh-button)", color: "var(--sh-on-button)", borderRadius: "var(--sh-pill)" } as const
const outline = { border: "2px solid var(--sh-button)", color: "var(--sh-ink)", borderRadius: "var(--sh-pill)" } as const
const field = "min-h-11 w-full border px-3 text-base"
const fieldStyle = { borderColor: "var(--sh-line)", background: "var(--sh-bg)", color: "var(--sh-ink)", borderRadius: "calc(var(--sh-radius) / 2)" } as const

const METHOD_LABEL: Record<WebOrderMethod, string> = { collection: "Collect", delivery: "Delivery", dine_in: "Eat in" }

export function ShopProvider({ options, children, initialTable = "" }: { options: ShopOptions; children: ReactNode; /** From a table QR code: starts the cart on dine-in at this table. */ initialTable?: string }) {
  const { items, areas, methods, payMethods, currency } = options
  const [cart, setCart] = useState<Record<string, number>>({})
  const [isOpen, setOpen] = useState(false)
  const [method, setMethod] = useState<WebOrderMethod | null>(initialTable && methods.includes("dine_in") ? "dine_in" : (methods[0] ?? null))
  const [areaId, setAreaId] = useState(areas[0]?.id ?? "")
  const [address, setAddress] = useState("")
  const [table, setTable] = useState(initialTable)
  const [pay, setPay] = useState<WebOrderPay | null>(payMethods.includes("card") ? "card" : (payMethods[0] ?? null))
  const [adult, setAdult] = useState(false)
  const [pending, setPending] = useState<{ id: string; by: number }[] | null>(null)
  const [loaded, setLoaded] = useState(false)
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
      if (sessionStorage.getItem(`${key}:adult`) === "1") setAdult(true)
    } catch {}
    setLoaded(true)
  }, [key, items])
  useEffect(() => {
    if (!loaded) return
    try { localStorage.setItem(key, JSON.stringify(cart)) } catch {}
  }, [cart, key, loaded])

  useEffect(() => {
    if (!isOpen && !pending) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setPending(null) } }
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
    const needsAge = !adult && changes.some((c) => c.by > 0 && items.find((i) => i.id === c.id)?.restricted)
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
    lines.length === 0 ? "Add at least one item."
    : options.minOrder && subtotal < options.minOrder ? `The minimum order is ${fmt(options.minOrder)}.`
    : options.maxOrder && subtotal > options.maxOrder ? `The most you can order at once is ${fmt(options.maxOrder)}.`
    : method === "delivery" && address.trim().length < 5 ? "Type your street address."
    : method === "dine_in" && !table.trim() ? "Type your table number."
    : !options.waNumber ? "This shop hasn’t added its WhatsApp number yet."
    : ""
  const href = problem ? null : webOrderLink(options.waNumber, {
    lines: lines.map((l) => ({ name: l.name, qty: l.qty })), method, area: area?.name ?? "", address, table, pay,
  })

  const choice = <T extends string>(value: T, current: T | null, set: (v: T) => void, label: string) => (
    <button key={value} type="button" aria-pressed={current === value} onClick={() => set(value)} className={`${btn} flex-1 px-3 text-sm`} style={current === value ? solid : outline}>
      {label}
    </button>
  )

  return (
    <ShopContext.Provider value={{ qty: (id) => cart[id] ?? 0, change, count, total: subtotal, open: () => setOpen(true), fmt }}>
      {children}

      {count > 0 && !isOpen && (
        <div className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-center">
          <button type="button" onClick={() => setOpen(true)} className={`${btn} pointer-events-auto min-h-14 w-full max-w-md px-6 text-base shadow-xl`} style={{ background: "var(--sh-accent)", color: "var(--sh-on-accent)", borderRadius: "var(--sh-pill)", border: "2px solid var(--sh-button)" }}>
            View cart · {count} · {fmt(subtotal)}
          </button>
        </div>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/55" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-label="Your order" className="flex h-full w-full max-w-md flex-col" style={{ background: "var(--sh-card)", color: "var(--sh-ink)" }}>
            <div className="flex items-center justify-between px-5 py-4" style={{ background: "var(--sh-header)", color: "var(--sh-on-header)" }}>
              <p className={`${options.displayClass} text-xl font-bold`}>Your order</p>
              <button type="button" onClick={() => setOpen(false)} className={`${btn} border px-4 text-sm`} style={{ borderColor: "var(--sh-on-header)", borderRadius: "var(--sh-pill)" }}>Close</button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {lines.length === 0 && <p style={{ color: "var(--sh-muted)" }}>Your cart is empty. Add something tasty.</p>}
              {lines.map((l) => (
                <div key={l.id} className="flex items-center gap-3 border-b pb-3" style={{ borderColor: "var(--sh-line)" }}>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{l.name}</p>
                    <p className="text-sm" style={{ color: "var(--sh-muted)" }}>{fmt(l.qty * l.price)}</p>
                  </div>
                  <Stepper name={l.name} qty={l.qty} max={l.max} onChange={(by) => change([{ id: l.id, by }])} />
                </div>
              ))}

              {methods.length > 0 && (
                <fieldset>
                  <legend className="mb-2 font-bold">How do you want it?</legend>
                  <div className="flex gap-2">{methods.map((m) => choice(m, method, setMethod, METHOD_LABEL[m]))}</div>
                </fieldset>
              )}
              {method === "delivery" && (
                <>
                  <label className="block text-sm font-bold">
                    Delivery area
                    <select value={areaId} onChange={(e) => setAreaId(e.target.value)} className={`${field} mt-1 font-normal`} style={fieldStyle}>
                      {areas.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.fee ? fmt(a.fee) : "Free"}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-bold">
                    Street address
                    <input value={address} maxLength={200} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} placeholder="House number and street" className={`${field} mt-1 font-normal`} style={fieldStyle} />
                  </label>
                </>
              )}
              {method === "dine_in" && (
                <label className="block text-sm font-bold">
                  Table number
                  <input value={table} maxLength={20} onChange={(e) => setTable(e.target.value)} placeholder="e.g. 7" className={`${field} mt-1 font-normal`} style={fieldStyle} />
                </label>
              )}
              {payMethods.length > 1 && (
                <fieldset>
                  <legend className="mb-2 font-bold">Pay with</legend>
                  <div className="flex gap-2">{payMethods.map((m) => choice(m, pay, setPay, m === "card" ? "Card link" : m === "cash" ? "Cash" : options.walletLabel))}</div>
                </fieldset>
              )}
            </div>

            <div className="space-y-1 border-t p-5" style={{ borderColor: "var(--sh-line)" }}>
              <p className="flex justify-between text-sm"><span>Items</span><span>{fmt(subtotal)}</span></p>
              {method === "delivery" && <p className="flex justify-between text-sm"><span>Delivery</span><span>{fee ? fmt(fee) : "Free"}</span></p>}
              <p className={`${options.displayClass} flex justify-between text-2xl font-bold`}><span>Total</span><span>{fmt(total)}</span></p>
              <p role="status" className="min-h-5 text-sm" style={{ color: "var(--sh-muted)" }}>
                {problem || (pay === "card" ? "We’ll reply on WhatsApp with your secure payment link." : "We’ll reply on WhatsApp to confirm your order.")}
              </p>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className={`${btn} min-h-14 w-full text-base`} style={solid}>Send order on WhatsApp</a>
              ) : (
                <button type="button" disabled className={`${btn} min-h-14 w-full text-base opacity-50`} style={solid}>Send order on WhatsApp</button>
              )}
              {lines.length > 0 && <button type="button" onClick={() => setCart({})} className="min-h-11 w-full text-sm underline underline-offset-4">Empty cart</button>}
            </div>
          </div>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Age check" className="w-full max-w-sm space-y-3 p-6" style={{ background: "var(--sh-card)", color: "var(--sh-ink)", borderRadius: "var(--sh-radius)" }}>
            <p className={`${options.displayClass} text-2xl font-bold`}>Are you {options.minAge} or older?</p>
            <p style={{ color: "var(--sh-muted)" }}>We need to check before adding age-restricted items.</p>
            <button type="button" autoFocus className={`${btn} w-full`} style={solid} onClick={() => { setAdult(true); try { sessionStorage.setItem(`${key}:adult`, "1") } catch {} apply(pending); setPending(null) }}>Yes, I am</button>
            <button type="button" className={`${btn} w-full`} style={outline} onClick={() => setPending(null)}>No</button>
          </div>
        </div>
      )}
    </ShopContext.Provider>
  )
}

function Stepper({ name, qty, max, onChange }: { name: string; qty: number; max: number; onChange: (by: number) => void }) {
  return (
    <div className="flex items-center" style={solid}>
      <button type="button" aria-label={`Remove one ${name}`} onClick={() => onChange(-1)} className="h-11 w-9 text-xl">−</button>
      <span className="min-w-5 text-center font-bold">{qty}</span>
      <button type="button" aria-label={`Add one ${name}`} disabled={qty >= max} onClick={() => onChange(1)} className="h-11 w-9 text-xl disabled:opacity-40">+</button>
    </div>
  )
}

/** "Add" until the item is in the cart, then − qty +. */
export function AddToCart({ id, name, max, label }: { id: string; name: string; max: number; label: string }) {
  const shop = useShop()
  const qty = shop.qty(id)
  if (qty > 0) return <Stepper name={name} qty={qty} max={max} onChange={(by) => shop.change([{ id, by }])} />
  return (
    <button type="button" aria-label={`${label} ${name}`} onClick={() => shop.change([{ id, by: 1 }])} className={`${btn} min-w-16 px-4 text-sm`} style={solid}>
      {label}
    </button>
  )
}

/** A meal deal: puts all its items in the cart at once. */
export function AddManyToCart({ lines, label, name }: { lines: { id: string; qty: number }[]; label: string; name: string }) {
  const shop = useShop()
  return (
    <button type="button" onClick={() => { shop.change(lines.map((l) => ({ id: l.id, by: l.qty }))) }} className={`${btn} px-5 text-[15px]`} style={solid}>
      {label}<span className="sr-only"> {name}</span>
    </button>
  )
}

export function CartButton() {
  const shop = useShop()
  return (
    <button type="button" onClick={shop.open} className={`${btn} px-5 text-sm`} style={{ background: "var(--sh-on-header)", color: "var(--sh-header)", borderRadius: "var(--sh-pill)" }}>
      Cart · {shop.count} · {shop.fmt(shop.total)}
    </button>
  )
}
