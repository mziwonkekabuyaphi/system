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
  /** Part of the total that was paid online before the visit. */
  paidOnline: number
  createdAt: string
  /** null = not voided. */
  voidReason: string | null
  hasProducts: boolean
  summary: string
  payments: PaymentPart[]
}

export interface TillData { items: TillItem[]; recent: RecentSale[] }

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }

export interface VisitRef { kind: "booking" | "queue"; id: string }
export interface Visit {
  ref: VisitRef
  customer: string
  serviceIds: string[]
  /** Booked services that are no longer active, so they can't be rung up. */
  unavailable: string[]
  paidOnline: number
  paidSaleNumber: number | null
}
