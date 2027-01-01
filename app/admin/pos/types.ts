export type ItemKind = "service" | "product"
export type PayMethod = "cash" | "card" | "eft"

export interface TillItem {
  kind: ItemKind
  id: string
  name: string
  price: number
  /** null = not counted (services, and products without stock tracking). */
  stock: number | null
}

export interface SaleLineInput { kind: ItemKind; id: string; quantity: number }
export interface PaymentPart { method: PayMethod; amount: number }

export interface RecentSale {
  id: string
  number: number
  total: number
  createdAt: string
  /** null = not voided. */
  voidReason: string | null
  hasProducts: boolean
  summary: string
  payments: PaymentPart[]
}

export interface TillData { items: TillItem[]; recent: RecentSale[] }

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }
