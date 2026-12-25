import type { Verdict } from "@/lib/booking-checkin/rules"
import type { CheckInSettings } from "@/lib/booking-checkin/settings"

export type Shop = { slug: string; name: string; logoUrl: string | null; brandVars: Record<string, string>; settings: CheckInSettings }

export type Outcome = {
  verdict: Verdict | "checked_in" | "unknown"
  heading: string
  name: string
  lines: string[]
  reference: string
  override: boolean
}
export type Choice = { reference: string; label: string }
export type Arrival = { reference: string; time: string; name: string; detail: string; state: "in" | "due" | "unpaid" | "other" }
export type Day = { checkedIn: number; expected: number; refused: number; arrivals: Arrival[]; staff: { id: string; name: string }[] }
export type Reply = { ok: true; outcome: Outcome } | { ok: true; choices: Choice[] } | { ok: false; error: string }

export const NOT_PAIRED = "This phone isn't paired for check-in. Ask a manager for a pairing code."
