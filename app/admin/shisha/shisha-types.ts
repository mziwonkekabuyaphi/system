// app/admin/shisha/shisha-types.ts
//
import type { HappyHourBanner } from "@/lib/services/shisha-happy-hour"
//
// Types + pure helpers shared by the server loader/actions and ShishaManager.
// No "use server" and no server-only imports, so the client can import it.

export type ShishaLiveStatus = "active" | "refill" | "paused"
export type ShishaDeviceStatus = "available" | "in_use" | "maintenance"

/** What the UI shows. Only "paused" is stored as such; "refill" and "expired"
 *  are derived from the clock, so the stored status can lag behind them. */
export type ShishaDisplayStatus = "active" | "refill" | "paused" | "expired"

/** Stored statuses that count as "live" (matches the partial unique index on
 *  shisha_sessions that allows one live session per device). */
export const SHISHA_LIVE_STATUSES: ShishaLiveStatus[] = ["active", "refill", "paused"]

/** Shisha is billed by the platform on a fixed calendar, independent of the
 *  shop's own timezone, so "this month" always matches what is invoiced
 *  (the shisha_usage_monthly view uses the same zone). */
export const SHISHA_BILLING_TIMEZONE = "Africa/Johannesburg"

export const DEFAULT_COAL_DURATION_MINUTES = 60
export const DEFAULT_REFILL_THRESHOLD_MINUTES = 15
/** Tips are offered at close unless the shop switches them off. */
export const DEFAULT_TIPS_ENABLED = true
/** The coal-refill WhatsApp reminder is opt-in: nothing is sent until a manager switches it on. */
export const DEFAULT_REFILL_REMINDER_ENABLED = false
/** Hour (shop time) at which the lounge "day" starts for Today and the close-out report. 6 = a session
 *  at 1am still belongs to the night before. */
export const DEFAULT_BUSINESS_DAY_START_HOUR = 6
/** Quick-pick tip percentages on the End session screens. */
export const TIP_PERCENT_PRESETS = [10, 15, 20] as const
/** Upper limit for one tip (same ceiling as prices). */
export const TIP_MAX = 100_000

/** A tip taken when a session is closed. `method` = how the tip was paid; when omitted it follows the
 *  session's own payment method. */
export interface ShishaTipInput {
  amount: number
  method?: string | null
}
/** Shops that never saved settings behave as if "Require a station" is on. */
export const DEFAULT_REQUIRE_STATION = true

/** Payment methods staff can pick, in the order shown. The FIRST one is the default
 *  everywhere a payment is chosen, and there is no "Not recorded" option. */
export const PAYMENT_METHODS = [
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT" },
] as const
export type ShishaPaymentMethod = (typeof PAYMENT_METHODS)[number]["value"]
export const DEFAULT_PAYMENT_METHOD: ShishaPaymentMethod = PAYMENT_METHODS[0].value

/** Display name for a stored payment_method. Also knows "tab" (On account), which is
 *  no longer offered but still exists on older sessions, so they keep reading correctly. */
export function paymentMethodLabel(value: string | null): string | null {
  if (!value) return null
  if (value === "tab") return "On account"
  return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value
}

/** `warning` = the action succeeded but something around it didn't (e.g. the WhatsApp
 *  message to the customer couldn't be sent). `charged` = refill amount just added to a
 *  session. `message` = a ready-made success text from the server (accepted requests). */
export type ShishaActionResult =
  | { ok: true; warning?: string; charged?: number; message?: string }
  | { ok: false; error: string }
export type ShishaActionOk = Extract<ShishaActionResult, { ok: true }>

export interface ShishaSettings {
  coalDurationMinutes: number
  refillThresholdMinutes: number
  /** Every session must have a station (explicit pick, else the device's usual
   *  one). Only enforced while the shop has at least one active station. */
  requireStation: boolean
  /** Offer a tip when a session is closed. */
  tipsEnabled: boolean
  /** Message customers on WhatsApp when their coal is about to run out (needs the refill warning time above). */
  refillReminderEnabled: boolean
  /** Hour of the day (0-23, shop time) the lounge "day" starts. Used by Today and the close-out report. */
  businessDayStartHour: number
}

export interface ShishaStation {
  id: string
  name: string
  isActive: boolean
}

export interface ShishaFlavour {
  id: string
  name: string
  /** The normal price of a new session (what the flavour form edits). */
  price: number
  /** What a new session costs RIGHT NOW: `price` less any happy hour discount. Screens that sell show this. */
  currentPrice: number
  /** Happy hour discount on this flavour right now, in percent (0 = none). */
  discountPercent: number
  /** Stock tracking (grams). When off, the flavour is just in / out of stock by hand. */
  trackStock: boolean
  stockGrams: number
  /** Tobacco used by one session. */
  gramsPerSession: number
  /** Size of one tin in grams, and what a tin costs (both needed for profit figures). */
  tinGrams: number | null
  costPerTin: number | null
  /** Stock at or below this shows "running low". */
  lowStockGrams: number
  /** What each refill costs (0 = refills are free). */
  refillPrice: number
  isAvailable: boolean
}

export type FlavourStockState = "untracked" | "ok" | "low" | "out"

/** Where a flavour's tobacco stands. Untracked flavours have no stock figure. */
export function flavourStockState(f: Pick<ShishaFlavour, "trackStock" | "stockGrams" | "lowStockGrams">): FlavourStockState {
  if (!f.trackStock) return "untracked"
  if (f.stockGrams <= 0) return "out"
  return f.stockGrams <= f.lowStockGrams ? "low" : "ok"
}

/** Grams as the screens show them: "1.2 kg" from 1000 g, else "350 g". */
export function formatGrams(grams: number): string {
  const g = Math.round(grams * 10) / 10
  return Math.abs(g) >= 1000 ? `${(g / 1000).toFixed(2).replace(/\.?0+$/, "")} kg` : `${g} g`
}

export const STOCK_GRAMS_MAX = 1_000_000

export interface ShishaDevice {
  id: string
  deviceCode: string
  deviceName: string | null
  locationId: string | null
  /** Stored status. A device with a live session is occupied regardless of this. */
  status: ShishaDeviceStatus
}

export interface ShishaSession {
  id: string
  customerId: string | null
  customerName: string | null
  customerPhone: string | null
  deviceId: string | null
  deviceCode: string
  productId: string | null
  flavourName: string
  locationId: string | null
  stationName: string | null
  /** Started from a lounge pod: payment can be left for the pod bill. */
  onPodBill: boolean
  /** ISO timestamp */
  startTime: string
  /** ISO timestamp. Timer anchor: set on start, refill and resume. */
  lastRefillTime: string
  /** Seconds left AT the anchor above (frozen value while paused). */
  remainingSeconds: number
  /** Grand total: session price + refillTotal. */
  totalAmount: number
  /** Part of totalAmount that came from refills. */
  refillTotal: number
  /** What ONE more refill costs right now (the flavour's current refill price; 0 if free
   *  or the flavour was archived). Shown on the Refill button. */
  refillPrice: number
  refillCount: number
  paused: boolean
  /** Stored payment method value (see PAYMENT_METHODS), if already taken at the counter. */
  paymentMethod: string | null
}

export type ShishaRequestType = "order_session" | "maintenance" | "end_session" | "issue_report"

/** Open request states shown to staff:
 *  pending = waiting for staff; awaiting_payment = approved, customer has the Yoco link and hasn't paid;
 *  paid = paid online, waiting for staff to pick a hookah and start the session. */
export type ShishaRequestStatus = "pending" | "awaiting_payment" | "paid"

/** An open WhatsApp request (waiting for staff, for the customer's payment, or paid and ready to start). */
export interface ShishaRequest {
  id: string
  status: ShishaRequestStatus
  requestType: ShishaRequestType
  customerId: string | null
  customerName: string | null
  customerPhone: string | null
  stationName: string | null
  flavourName: string | null
  deviceCode: string | null
  /** The amount stored when the customer asked (what they were quoted, if anything). */
  quotedAmount: number | null
  /** What accepting would charge RIGHT NOW: the flavour's current price (order_session),
   *  the current refill price (maintenance), the session total (end_session). null = n/a
   *  or the flavour/session is gone. */
  currentAmount: number | null
  sessionId: string | null
  /** maintenance / end_session: is the target session still live, and is it paused? */
  sessionLive: boolean
  sessionPaused: boolean
  /** Payment already recorded on the target session (so End doesn't ask again). */
  sessionPaymentMethod: string | null
  sessionOnPodBill?: boolean
  /** order_session only: the flavour can't be served as requested. */
  flavourIssue: "out_of_stock" | "missing" | null
  /** issue_report: the label the customer picked / typed. */
  issueLabel: string | null
  /** Who filed it: a WhatsApp customer, or floor staff on the mobile POS (then the fields below are set). */
  source: "whatsapp" | "floor" | "qr"
  /** floor: the staff member's first name. */
  floorStaff: string | null
  /** floor: the payment method staff already took at the table, if any (pre-fills the counter's Accept). */
  floorPayment: string | null
  /** ISO timestamp */
  createdAt: string
}

/** A request floor staff filed in the last half hour, whatever happened to it since. Lets the mobile POS
 *  show "waiting at the counter" and tell staff when an order was rejected. Only loaded while the
 *  Shisha mobile POS add-on is on. */
export interface ShishaFloorRecent {
  id: string
  /** refill / close requests: the session they are about. */
  sessionId: string | null
  requestType: "order_session" | "maintenance" | "end_session"
  status: "pending" | "awaiting_payment" | "paid" | "approved" | "rejected" | "completed"
  stationName: string | null
  flavourName: string | null
  deviceCode: string | null
  staffName: string | null
  rejectionReason: string | null
  /** ISO timestamps */
  createdAt: string
  respondedAt: string | null
}

export interface ShishaTodaySummary {
  sessions: number
  revenue: number
}

/** This month's platform service fees (per session + per refill). This is what
 *  the business OWES for using the module, not its session revenue. */
export interface ShishaUsageSummary {
  /** "YYYY-MM" in SHISHA_BILLING_TIMEZONE */
  month: string
  sessions: number
  refills: number
  amount: number
  /** Currency of the fee ledger (not necessarily tenant_settings.currency) */
  currency: string
}

export interface ShishaSnapshot {
  /** Shop name, used on printed receipts. May be empty if it couldn't be read. */
  shopName: string
  settings: ShishaSettings
  /** ISO 4217 code from tenant_settings.currency */
  currency: string
  stations: ShishaStation[]
  flavours: ShishaFlavour[]
  devices: ShishaDevice[]
  /** Live sessions only (active / refill / paused). */
  sessions: ShishaSession[]
  /** Open requests, oldest first (see ShishaRequestStatus). */
  requests: ShishaRequest[]
  /** Mobile POS only: what happened to the requests floor staff filed lately (newest first). */
  floorRecent?: ShishaFloorRecent[]
  /** Approving a session request sends the customer a payment link (the shop turned online payment on
   *  AND has an active Yoco connection). Undefined/false = approving works at the counter as before. */
  onlinePayment?: boolean
  /** A happy hour is on right now (the biggest running discount). null = normal prices. Counts down to endsAt. */
  happyHour: HappyHourBanner | null
  today: ShishaTodaySummary
  /** Only loaded for callers with shisha.manage; null for everyone else, and
   *  null if the ledger couldn't be read (the tab still works without it). */
  usage: ShishaUsageSummary | null
}

/** Seconds left on a session right now. */
export function liveRemainingSeconds(
  s: { paused: boolean; remainingSeconds: number; lastRefillTime: string },
  nowMs: number,
): number {
  if (s.paused) return Math.max(s.remainingSeconds, 0)
  const elapsed = Math.max(Math.floor((nowMs - new Date(s.lastRefillTime).getTime()) / 1000), 0)
  return Math.max(s.remainingSeconds - elapsed, 0)
}

/** Like liveRemainingSeconds but NOT clamped at zero: negative = seconds the
 *  session is overdue. Used to rank "needs attention" most overdue first.
 *  Paused sessions report their frozen (non-negative) value. */
export function signedRemainingSeconds(
  s: { paused: boolean; remainingSeconds: number; lastRefillTime: string },
  nowMs: number,
): number {
  if (s.paused) return Math.max(s.remainingSeconds, 0)
  const elapsed = Math.max(Math.floor((nowMs - new Date(s.lastRefillTime).getTime()) / 1000), 0)
  return s.remainingSeconds - elapsed
}

export function deriveDisplayStatus(
  remainingSeconds: number,
  paused: boolean,
  refillThresholdMinutes: number,
): ShishaDisplayStatus {
  if (paused) return "paused"
  if (remainingSeconds <= 0) return "expired"
  if (remainingSeconds <= refillThresholdMinutes * 60) return "refill"
  return "active"
}
