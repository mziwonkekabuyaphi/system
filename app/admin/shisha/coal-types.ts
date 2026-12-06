// app/admin/shisha/coal-types.ts
//
// Types and pure helpers for coal tracking (physical charcoal pieces, not the
// session timer). Every session start and every refill uses a set number of
// coals (default 3 each); stock is the sum of shisha_coal_ledger. No "use
// server", so client components can import it.

export interface CoalSettings {
  trackingEnabled: boolean
  coalsPerSession: number
  coalsPerRefill: number
  /** Cost of one coal. null = not set, so no cost is shown. */
  unitCost: number | null
  /** Stock at or below this shows a "running low" warning. */
  lowStockThreshold: number
}

export const DEFAULT_COAL_SETTINGS: CoalSettings = {
  trackingEnabled: true,
  coalsPerSession: 3,
  coalsPerRefill: 3,
  unitCost: null,
  lowStockThreshold: 30,
}

export interface CoalSummary {
  stock: number
  usedToday: number
  used7d: number
  used30d: number
  costToday: number
  cost7d: number
  cost30d: number
  sessions30d: number
  refills30d: number
}

export const EMPTY_COAL_SUMMARY: CoalSummary = {
  stock: 0,
  usedToday: 0,
  used7d: 0,
  used30d: 0,
  costToday: 0,
  cost7d: 0,
  cost30d: 0,
  sessions30d: 0,
  refills30d: 0,
}

export type CoalEntryKind = "session" | "refill" | "restock" | "adjustment"

export interface CoalEntry {
  id: string
  kind: CoalEntryKind
  /** Signed: negative = used, positive = added. */
  quantity: number
  unitCost: number | null
  note: string | null
  occurredAt: string
}

export type CoalStockState = "ok" | "low" | "out"

export function coalStockState(stock: number, lowStockThreshold: number): CoalStockState {
  if (stock <= 0) return "out"
  return stock <= lowStockThreshold ? "low" : "ok"
}

export const COAL_RESTOCK_MAX = 100_000
export const COAL_NOTE_MAX = 200

export const COAL_KIND_LABEL: Record<CoalEntryKind, string> = {
  session: "Session started",
  refill: "Refill",
  restock: "Stock added",
  adjustment: "Stock count corrected",
}

/** DB row (shisha_settings) -> CoalSettings. A missing row or bad value falls back to the default. */
export function rowToCoalSettings(row: Record<string, unknown> | null | undefined): CoalSettings {
  const d = DEFAULT_COAL_SETTINGS
  if (!row) return { ...d }
  const int = (v: unknown, fallback: number, max: number) => {
    const n = Number(v)
    return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback
  }
  const cost = row.coal_unit_cost === null || row.coal_unit_cost === undefined ? null : Number(row.coal_unit_cost)
  return {
    trackingEnabled: typeof row.coal_tracking_enabled === "boolean" ? row.coal_tracking_enabled : d.trackingEnabled,
    coalsPerSession: int(row.coals_per_session, d.coalsPerSession, 50),
    coalsPerRefill: int(row.coals_per_refill, d.coalsPerRefill, 50),
    unitCost: cost !== null && Number.isFinite(cost) && cost >= 0 ? cost : null,
    lowStockThreshold: int(row.coal_low_stock_threshold, d.lowStockThreshold, 100_000),
  }
}

export const COAL_SETTINGS_SELECT =
  "coal_tracking_enabled, coals_per_session, coals_per_refill, coal_unit_cost, coal_low_stock_threshold"
