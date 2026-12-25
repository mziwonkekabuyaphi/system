// app/admin/shisha/shisha-history-types.ts
//
// Types shared by the History / End-of-day server actions (./history-actions.ts) and the screen
// (./ShishaHistory.tsx). No "use server" and no server-only imports, so the client can import it.

export const HISTORY_PAGE_SIZE = 50
/** Most rows one export or one totals calculation will read. Past this the screen asks for a shorter range. */
export const HISTORY_MAX_ROWS = 10_000
/** Longest date range History accepts, in days. */
export const HISTORY_MAX_DAYS = 92

export type HistoryStatusFilter = "all" | "completed" | "live"

export interface HistoryFilters {
  /** First business day, "YYYY-MM-DD" (shop timezone, see the "business day starts at" setting). */
  fromDay: string
  /** Last business day, inclusive. */
  toDay: string
  /** "" = every flavour */
  productId: string
  /** "" = every payment method; "none" = payment not recorded */
  paymentMethod: string
  /** "" = every station */
  stationId: string
  status: HistoryStatusFilter
  /** Phone number or customer name (part of it). */
  search: string
}

export interface HistoryRow {
  id: string
  /** ISO timestamps */
  startedAt: string
  endedAt: string | null
  status: string
  customerName: string | null
  customerPhone: string | null
  flavourName: string
  deviceCode: string
  stationName: string | null
  refillCount: number
  refillTotal: number
  /** Session price + refills (what the customer owes, tip not included). */
  total: number
  tip: number
  tipMethod: string | null
  /** Name of the staff member the tip is credited to. */
  tipStaffName: string | null
  paymentMethod: string | null
}

export interface HistoryTotals {
  sessions: number
  completed: number
  refills: number
  /** Completed sessions only (a running session hasn't been paid yet). */
  revenue: number
  tips: number
}

export interface HistoryPage {
  rows: HistoryRow[]
  page: number
  pageSize: number
  /** Rows matching the filters, all pages. */
  matching: number
  totals: HistoryTotals
  /** true = more than HISTORY_MAX_ROWS match, so totals cover only the first HISTORY_MAX_ROWS. */
  totalsTruncated: boolean
  timezone: string
  currency: string
}

// ---------------------------------------------------------------------------
// End-of-day report
// ---------------------------------------------------------------------------

export interface DayPaymentLine {
  /** Stored payment method ("card", "cash", "eft", "tab") or "none" for not recorded. */
  method: string
  sessions: number
  revenue: number
  tips: number
}

export interface DayTipStaffLine {
  staffId: string | null
  /** "Unassigned" when the tip has no staff member or the person can't be found. */
  name: string
  tips: number
  sessions: number
}

export interface DayFlavourLine {
  name: string
  sessions: number
  revenue: number
}

export interface DayClose {
  countedCash: number
  expectedCash: number
  note: string | null
  /** Name of the person who saved the count. */
  closedByName: string | null
  /** ISO timestamp */
  closedAt: string
}

export interface DayReport {
  /** Business day, "YYYY-MM-DD" */
  day: string
  /** ISO timestamps: the exact window the report covers. */
  windowStart: string
  windowEnd: string
  timezone: string
  currency: string
  startHour: number
  sessionsStarted: number
  sessionsCompleted: number
  /** Started in this day and still running: NOT in the money figures below. */
  sessionsOpen: number
  refills: number
  revenue: number
  refillRevenue: number
  avgSessionValue: number | null
  tips: number
  byPayment: DayPaymentLine[]
  tipsByStaff: DayTipStaffLine[]
  topFlavours: DayFlavourLine[]
  /** Sessions started per hour of the business day, in order (index 0 = the start hour). */
  byHour: Array<{ hour: number; sessions: number }>
  /** Coals used this day, from the coal ledger. null = coal tracking has no data for the day. */
  coalsUsed: number | null
  /** Cash the till should hold from Shisha: cash sessions + cash tips. */
  expectedCash: number
  /** Sessions (and tips) whose payment method was never recorded: they can't be counted in any till. */
  unrecordedRevenue: number
  close: DayClose | null
}

/** One flavour's money for a date range (Flavour profit view). Tobacco cost only: coal is tracked separately. */
export interface FlavourProfitLine {
  productId: string
  name: string
  sessions: number
  revenue: number
  /** Happy hour discounts given on these sessions (revenue is already after them). */
  discounts: number
  /** Grams used, from the stock ledger. null = this flavour isn't tracked. */
  gramsUsed: number | null
  /** null = not tracked, or no tin cost set. */
  tobaccoCost: number | null
  profit: number | null
  /** Percent of revenue, null when profit is unknown or revenue is 0. */
  marginPercent: number | null
}

export interface FlavourProfitReport {
  fromDay: string
  toDay: string
  lines: FlavourProfitLine[]
  totalRevenue: number
  totalDiscounts: number
  /** Profit across the flavours whose cost is known, and the revenue those flavours earned. */
  knownProfit: number
  knownRevenue: number
}
