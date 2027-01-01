// Split-payment arithmetic, in cents so 0.1 + 0.2 never happens.
// Card and EFT are exact amounts. Cash is what the customer hands over: anything above what is still owed is change.

import type { PaymentPart } from "./types"

export const toCents = (v: string | number) => {
  const n = typeof v === "number" ? v : Number(v.trim().replace(",", "."))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0
}

export function splitPayment(totalCents: number, entered: { cash: string; card: string; eft: string }) {
  const card = toCents(entered.card)
  const eft = toCents(entered.eft)
  const tendered = toCents(entered.cash)
  const owedAfterElectronic = totalCents - card - eft
  const cash = Math.max(0, Math.min(tendered, owedAfterElectronic))
  const remaining = owedAfterElectronic - cash
  const overCharged = owedAfterElectronic < 0
  const change = overCharged ? 0 : tendered - cash
  const payments: PaymentPart[] = (
    [["cash", cash], ["card", card], ["eft", eft]] as const
  ).filter(([, c]) => c > 0).map(([method, c]) => ({ method, amount: c / 100 }))
  return { payments, remaining: Math.max(0, remaining), change, overCharged, ready: !overCharged && remaining === 0 }
}
