// Stand-ins for the product and stock take actions: everything stays in this browser tab.
import { useSyncExternalStore } from "react"
import type { ActionResult, AdminProduct, AdminProductCategory, ProductInput, StockTakeDetail, StockTakeResult, StockTakeSummary } from "../../../admin/orders/types"

export const DEMO_CATEGORIES: AdminProductCategory[] = ["Hair care", "Beard care"].map((label, i) => ({
  id: `cat-${i}`, key: label.toLowerCase().replace(" ", "_"), label, groupKey: null, groupLabel: null,
  emoji: null, aliases: [], ageRestricted: false, sortOrder: i, isActive: true,
}))

function product(n: number, name: string, cat: number, price: number, stockQuantity: number): AdminProduct {
  return {
    id: `p-${n}`, categoryId: `cat-${cat}`, vendorId: null, name, brand: null, description: null, shortDescription: null,
    price, status: "active", isAvailable: true, trackInventory: true, stockQuantity, imageUrl: null,
  }
}
const seed = () => [product(1, "Beard oil", 1, 120, 8), product(2, "Shampoo", 0, 85, 0), product(3, "Styling wax", 0, 95, 5)]

let products = seed()
let takes: StockTakeDetail[] = []
let nextId = 4
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const getDemoProducts = () => products
export function setDemoProducts(next: AdminProduct[] | ((prev: AdminProduct[]) => AdminProduct[])) {
  products = typeof next === "function" ? next(products) : next
  listeners.forEach((l) => l())
}
export const useDemoProducts = () => useSyncExternalStore(subscribe, getDemoProducts, getDemoProducts)
export function resetDemoProducts() {
  takes = []
  nextId = 4
  setDemoProducts(seed())
}

const good = <T,>(data: T): ActionResult<T> => ({ ok: true, data })
const bad = (error: string) => ({ ok: false as const, error })

// The screen updates the list itself from what these return, as it does with the real server.
export async function createProduct(input: ProductInput) {
  return good<AdminProduct>({ ...input, id: `p-${nextId++}` })
}
export async function updateProduct(id: string, patch: Partial<ProductInput>): Promise<ActionResult<AdminProduct>> {
  const p = products.find((x) => x.id === id)
  return p ? good({ ...p, ...patch }) : bad("That product wasn't found.")
}
export async function duplicateProduct(id: string): Promise<ActionResult<AdminProduct>> {
  const p = products.find((x) => x.id === id)
  return p ? good({ ...p, id: `p-${nextId++}`, name: `${p.name} (copy)`, status: "draft" }) : bad("That product wasn't found.")
}
export const deleteProduct = async (_id: string) => good<void>(undefined)
export async function uploadProductImage(formData: FormData): Promise<ActionResult<string>> {
  const file = formData.get("file")
  if (!(file instanceof File) || file.size > 2 * 1024 * 1024) return bad("Choose an image up to 2 MB.")
  // Shown from the visitor's own computer; nothing is uploaded.
  return good(URL.createObjectURL(file))
}

function recount(t: StockTakeDetail): StockTakeDetail {
  const changed = t.lines.filter((l) => l.appliedDelta)
  const sum = (sign: 1 | -1) => changed.reduce((n, l) => n + Math.max(0, sign * l.appliedDelta!), 0)
  return {
    ...t,
    summary: {
      ...t.summary,
      lineCount: t.lines.length,
      countedCount: t.lines.filter((l) => l.counted !== null).length,
      adjustedCount: changed.length,
      unitsAdded: sum(1),
      unitsRemoved: sum(-1),
    },
  }
}
const find = (id: string) => takes.find((t) => t.summary.id === id)
const put = (take: StockTakeDetail) => (takes = takes.map((t) => (t.summary.id === take.summary.id ? recount(take) : t)))

export const listStockTakes = async () => good<StockTakeSummary[]>(takes.map((t) => t.summary))
export async function getStockTake(id: string): Promise<ActionResult<StockTakeDetail>> {
  const t = find(id)
  return t ? good(t) : bad("That stock take wasn't found.")
}
export async function startStockTake(name: string, notes?: string): Promise<ActionResult<{ id: string }>> {
  if (!name.trim()) return bad("Give the stock take a name (up to 80 characters).")
  if (takes.some((t) => t.summary.status === "in_progress")) return bad("Finish or cancel the open stock take first.")
  const id = `take-${takes.length + 1}`
  const lines = products
    .filter((p) => p.trackInventory && p.status !== "archived")
    .map((p) => ({
      productId: p.id,
      name: p.name,
      categoryLabel: DEMO_CATEGORIES.find((c) => c.id === p.categoryId)?.label ?? null,
      expected: p.stockQuantity ?? 0,
      counted: null,
      appliedDelta: null,
      stockAfter: null,
    }))
  const summary: StockTakeSummary = {
    id, name: name.trim(), notes: notes?.trim() || null, status: "in_progress", createdAt: new Date().toISOString(),
    completedAt: null, lineCount: 0, countedCount: 0, adjustedCount: 0, unitsAdded: 0, unitsRemoved: 0,
  }
  takes = [recount({ summary, lines }), ...takes]
  return good({ id })
}
export async function saveStockTakeCounts(id: string, counts: Array<{ productId: string; counted: number | null }>): Promise<ActionResult<{ saved: number }>> {
  const t = find(id)
  if (!t) return bad("That stock take wasn't found.")
  put({
    ...t,
    lines: t.lines.map((l) => {
      const c = counts.find((x) => x.productId === l.productId)
      return c ? { ...l, counted: c.counted } : l
    }),
  })
  return good({ saved: counts.length })
}
export async function completeStockTake(id: string): Promise<ActionResult<StockTakeResult>> {
  const t = find(id)
  if (!t) return bad("That stock take wasn't found.")
  const stock: Record<string, number> = {}
  const lines = t.lines.map((l) => {
    const p = products.find((x) => x.id === l.productId)
    if (l.counted === null || !p) return l
    // The difference is applied to today's stock, so sales made while counting are kept.
    const appliedDelta = l.counted - l.expected
    stock[p.id] = Math.max(0, (p.stockQuantity ?? 0) + appliedDelta)
    return { ...l, appliedDelta, stockAfter: stock[p.id] }
  })
  const done = recount({ summary: { ...t.summary, status: "completed", completedAt: new Date().toISOString() }, lines })
  put(done)
  const s = done.summary
  return good({ counted: s.countedCount, adjusted: s.adjustedCount, unitsAdded: s.unitsAdded, unitsRemoved: s.unitsRemoved, stock })
}
export async function cancelStockTake(id: string): Promise<ActionResult> {
  const t = find(id)
  if (!t) return bad("That stock take wasn't found.")
  put({ ...t, summary: { ...t.summary, status: "cancelled" } })
  return good<void>(undefined)
}
