// app/admin/monitor/monitor-types.ts
//
// Shapes for the tenant Monitor. Plain data only: imported by the server action AND the
// client view, so nothing server-only may be imported here.
//
// The Monitor is assembled from whatever the shop actually runs. Every section below is
// optional on MonitorSnapshot: a section is present only when its module is effectively ON
// for the shop AND the signed-in user holds that module's view permission. A shop with no
// Shisha never receives a `shisha` key at all, so there is nothing to hide client-side.

export type MonitorSectionKey = "events" | "vvip" | "shisha" | "orders" | "booking" | "queue" | "wallet"

/** Display order on the page (event-night first, then floor, then service flow, then money). */
export const MONITOR_SECTION_ORDER: MonitorSectionKey[] = ["events", "vvip", "shisha", "orders", "queue", "booking", "wallet"]

export const MONITOR_SECTION_LABEL: Record<MonitorSectionKey, string> = {
  events: "Event",
  vvip: "VVIP tables",
  shisha: "Shisha",
  orders: "Orders",
  queue: "Live queue",
  booking: "Appointments today",
  wallet: "Passport wallet",
}

// ---------------------------------------------------------------------------
// Events + VVIP (scoped to ONE selected event)
// ---------------------------------------------------------------------------

export interface MonitorEventChoice {
  id: string
  name: string
  startTime: string
  status: string
}

export interface MonitorEventTier {
  id: string
  name: string
  price: number
  capacity: number
  sold: number
  isActive: boolean
}

export interface MonitorScan {
  id: string
  ticketNumber: string | null
  result: "valid" | "invalid" | "duplicate" | "wrong_event" | "cancelled" | "event_closed"
  gate: string | null
  scannedAt: string
}

export interface MonitorEvents {
  /** Events the picker offers (active or ended within the last 48h, plus anything upcoming). */
  choices: MonitorEventChoice[]
  /** null when the shop has no event in that window. */
  event: {
    id: string
    name: string
    location: string | null
    startTime: string
    endTime: string | null
    status: string
  } | null
  tiers: MonitorEventTier[]
  sold: number
  /** Sum of active tier capacities. */
  capacity: number
  /** Tickets scanned in at least once. */
  admitted: number
  failedScans: number
  scansLast15Min: number
  lastScanAt: string | null
  /** null when the caller lacks tickets.view (money). */
  gross: number | null
  refunded: number | null
  /** null when the caller holds neither tickets.view nor tickets.scan. */
  recentScans: MonitorScan[] | null
}

export interface MonitorVvipRow {
  id: string
  tableLabel: string | null
  packageName: string
  customerName: string | null
  status: "confirmed" | "checked_in" | "seated"
  tabBalance: number
}

export interface MonitorVvip {
  tablesTotal: number
  tablesBooked: number
  confirmed: number
  checkedIn: number
  seated: number
  /** Money still sitting on open tabs. */
  tabOutstanding: number
  rows: MonitorVvipRow[]
}

// ---------------------------------------------------------------------------
// Shisha (venue-wide)
// ---------------------------------------------------------------------------

export interface MonitorShishaSession {
  id: string
  deviceCode: string
  flavourName: string
  stationName: string | null
  customerName: string | null
  /** Timer anchor + seconds left AT that anchor (the client ticks it down). */
  lastRefillTime: string
  remainingSeconds: number
  paused: boolean
}

export interface MonitorShisha {
  devicesTotal: number
  devicesInUse: number
  devicesMaintenance: number
  /** Requests waiting for staff (pending) and for payment / start (awaiting_payment, paid). */
  requestsWaiting: number
  requestsOpen: number
  todaySessions: number
  todayRevenue: number
  refillThresholdMinutes: number
  sessions: MonitorShishaSession[]
}

// ---------------------------------------------------------------------------
// Orders (venue-wide)
// ---------------------------------------------------------------------------

export interface MonitorOrderRow {
  id: string
  orderNumber: string
  status: string
  fulfilment: string
  customerName: string | null
  tableLabel: string | null
  total: number
  createdAt: string
  scheduledFor: string | null
}

export interface MonitorOrders {
  /** Open orders by status. */
  byStatus: Record<string, number>
  open: number
  /** Minutes the longest-waiting unaccepted/unstarted order has been waiting (null = none). */
  oldestWaitingMinutes: number | null
  todayCount: number
  todayValue: number
  rows: MonitorOrderRow[]
}

// ---------------------------------------------------------------------------
// Queue + Appointments (venue-wide)
// ---------------------------------------------------------------------------

export interface MonitorQueueRow {
  id: string
  label: string
  status: "waiting" | "called"
  customerName: string | null
  serviceName: string
  joinedAt: string
}

export interface MonitorQueue {
  waiting: number
  called: number
  doneToday: number
  longestWaitMinutes: number | null
  rows: MonitorQueueRow[]
}

export interface MonitorBookingRow {
  id: string
  startTime: string
  status: string
  customerName: string | null
  serviceName: string
  staffName: string
}

export interface MonitorBooking {
  total: number
  upcoming: number
  completed: number
  needsAttention: number
  cancelled: number
  rows: MonitorBookingRow[]
}

// ---------------------------------------------------------------------------
// Passport wallet (venue-wide)
// ---------------------------------------------------------------------------

export interface MonitorWalletRow {
  id: string
  customerName: string
  direction: "credit" | "debit"
  entryType: string
  amount: number
  description: string | null
  createdAt: string
}

export interface MonitorWallet {
  loadedToday: number
  spentToday: number
  inWallets: number
  rows: MonitorWalletRow[]
}

// ---------------------------------------------------------------------------
// The whole snapshot
// ---------------------------------------------------------------------------

export interface MonitorSnapshot {
  /** ISO timestamp the server built this at. */
  generatedAt: string
  tenantName: string
  timezone: string
  currency: string
  /** Sections this shop + caller can see, in display order. */
  available: MonitorSectionKey[]
  events?: MonitorEvents
  vvip?: MonitorVvip
  shisha?: MonitorShisha
  orders?: MonitorOrders
  queue?: MonitorQueue
  booking?: MonitorBooking
  wallet?: MonitorWallet
  /** A section that failed to load. The rest of the monitor still renders. */
  errors: Partial<Record<MonitorSectionKey, string>>
}

export type MonitorResult = { ok: true; snapshot: MonitorSnapshot } | { ok: false; error: string }
