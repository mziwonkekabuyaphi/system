// app/scan/[slug]/types.ts
//
import type { EventScannerSettings } from "@/lib/services/event-settings"

// Shapes shared by the scanner page, the client app and the server actions.

export type ScanResult = "valid" | "invalid" | "duplicate" | "wrong_event" | "wrong_day" | "cancelled" | "event_closed"

/** What the page needs to dress itself as the tenant. Nothing secret, nothing per-user. */
export interface ScanTenant {
  slug: string
  name: string
  logoUrl: string | null
  timezone: string
  /** false when the tenant has paid to remove the "Powered by" line. */
  showPoweredBy: boolean
  /** CSS custom properties (--brand, --accent...) built from the tenant's colours. */
  brandVars: Record<string, string>
  /** Which scanner this tenant picked (Settings > Event settings) and how it behaves. */
  scanner: EventScannerSettings
}

/** An event the gate can check people into (status = active). */
export interface ScanEvent {
  id: string
  name: string
  location: string | null
  /** ISO timestamps */
  startTime: string
  endTime: string | null
  /** Multi-day events only. */
  days?: Array<{ startsAt: string; endsAt: string }>
}

export interface ScanFeedRow {
  id: string
  ticketNumber: string | null
  result: ScanResult
  ticketType: string | null
  gate: string | null
  scannedAt: string
}

export interface ScanSnapshot {
  /** Tickets sold (issued or used). */
  sold: number
  /** Tickets that have been scanned in at least once. */
  admitted: number
  /** Scans the gate refused (invalid, duplicate, cancelled, wrong event, closed). */
  refused: number
  recent: ScanFeedRow[]
}

/** What a scan or manual check-in came back with. Refusals are results, not errors. */
export interface ScanOutcome {
  success: boolean
  result: ScanResult
  message: string
  ticketNumber?: string
  ticketType?: string | null
  holder?: string | null
  /** Reserved seat on the ticket, when it has one. */
  seat?: string | null
  entriesUsed?: number
  entriesAllowed?: number
  lastScannedAt?: string | null
  /** Set when a phone number checked in several tickets at once. */
  ticketCount?: number
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** What the server answers an unpaired phone. The scanners reload on it, which shows the pairing screen. */
export const NOT_PAIRED = "This phone isn't paired with the venue. Ask a manager for a pairing code."
