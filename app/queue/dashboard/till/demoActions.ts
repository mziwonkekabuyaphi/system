// Stand-ins for app/admin/pos actions and printing: everything stays in this browser tab.
import { getDemoProducts, setDemoProducts } from "../products/demoActions"
import type { SaleReceipt } from "../../../admin/pos/print"
import type { ActionResult, PaymentPart, RecentSale, SaleLineInput, TillData, TillItem } from "../../../admin/pos/types"

export type { SaleReceipt }
// No printer in the demo, so printing always "works".
export const printSaleReceipt = async (_receipt: SaleReceipt, _shopName: string): Promise<string | null> => null

const item = (kind: TillItem["kind"], id: string, name: string, price: number, stock: number | null = null): TillItem => ({ kind, id, name, price, stock })
const seedItems = () => [
  item("service", "cut", "Haircut", 120),
  item("service", "beard", "Beard trim", 70),
  item("service", "combo", "Haircut + beard", 180),
  item("service", "braids", "Braids", 350),
  item("service", "kids", "Kids cut", 90),
  item("service", "gel", "Gel set", 220),
]

type Line = SaleLineInput & { name: string }
const services = seedItems()
const allItems = () => [
  ...services,
  ...getDemoProducts()
    .filter((p) => p.status === "active" && p.isAvailable)
    .map((p) => item("product", p.id, p.name, p.price, p.trackInventory ? (p.stockQuantity ?? 0) : null)),
]
let sales: (RecentSale & { lines: Line[]; clientRef: string })[] = []
export const resetDemoTill = () => {
  sales = []
}

const moveStock = (lines: Line[], by: 1 | -1) =>
  setDemoProducts((prev) =>
    prev.map((p) => {
      const line = lines.find((l) => l.kind === "product" && l.id === p.id)
      return line && p.trackInventory ? { ...p, stockQuantity: (p.stockQuantity ?? 0) + by * line.quantity } : p
    }),
  )

export async function getTillData(): Promise<ActionResult<TillData>> {
  return { ok: true, data: { items: allItems(), recent: sales.slice(0, 10) } }
}

export async function createSale(input: {
  clientRef: string
  lines: SaleLineInput[]
  payments: PaymentPart[]
  expectedTotal: number
}): Promise<ActionResult<{ saleNumber: number; repeat: boolean }>> {
  const before = sales.find((s) => s.clientRef === input.clientRef)
  if (before) return { ok: true, data: { saleNumber: before.number, repeat: true } }
  const lines = input.lines.map((l) => ({ ...l, name: allItems().find((i) => i.kind === l.kind && i.id === l.id)?.name ?? "Item" }))
  const number = sales.length + 1
  sales = [
    {
      id: `sale-${number}`,
      number,
      clientRef: input.clientRef,
      lines,
      total: input.expectedTotal,
      createdAt: new Date().toISOString(),
      voidReason: null,
      hasProducts: lines.some((l) => l.kind === "product"),
      summary: lines.map((l) => `${l.quantity} x ${l.name}`).join(", "),
      payments: input.payments,
    },
    ...sales,
  ]
  moveStock(lines, -1)
  return { ok: true, data: { saleNumber: number, repeat: false } }
}

export async function voidSale(input: { saleId: string; reason: string; restock: boolean }): Promise<ActionResult<{ saleNumber: number }>> {
  const sale = sales.find((s) => s.id === input.saleId)
  if (!sale) return { ok: false, error: "That sale wasn't found." }
  if (sale.voidReason == null) {
    sales = sales.map((s) => (s.id === sale.id ? { ...s, voidReason: input.reason.trim() } : s))
    if (input.restock) moveStock(sale.lines.filter((l) => l.kind === "product"), 1)
  }
  return { ok: true, data: { saleNumber: sale.number } }
}
