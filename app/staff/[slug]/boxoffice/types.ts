export type Fail = { ok: false; error: string; signedOut?: boolean; locked?: boolean }

export type PayMethod = "cash" | "card" | "eft"

export type Tier = { id: string; name: string; price: number; entries: number; left: number }
export type TillEvent = { id: string; name: string; when: string; tiers: Tier[] }
export type MySale = { orderId: string; label: string; total: number; refunded: number; method: string; at: string }

export type Till = {
  events: TillEvent[]
  currency: string
  /** Tickets sold here are marked as already inside (Settings > Event settings > Box Office). */
  admit: boolean
  mine: MySale[]
  totals: { cash: number; card: number; eft: number; refunded: number }
}

export type TillReply = { ok: true; till: Till } | Fail

export type Slip = { number: string; seat: string | null; admitted: boolean; qr: string | null }
export type Sold = { ok: true; orderId: string; total: number; method: string; slips: Slip[] } | Fail
export type Plain = { ok: true } | Fail
