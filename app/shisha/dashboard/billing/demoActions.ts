// Stand-in for app/admin/billing-actions.ts for a shisha-only lounge on pay as you go. Nothing is charged.
import type { BillingSummary } from "../../../admin/billing-actions"
import { addDaysKey, dateKeyInTz } from "../../../admin/tz"
import { shishaStats } from "../analytics/demoActions"

const TZ = "Africa/Johannesburg"
const FEE = 1000 // R10 a session and a refill: the app's fallback rate (lib/services/shisha-pricing.ts)

const monthStart = (back: number) => {
  const d = new Date(`${dateKeyInTz(new Date(), TZ).slice(0, 7)}-01T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - back)
  return d.toISOString().slice(0, 10)
}
function month(back: number) {
  const start = monthStart(back)
  const end = back ? monthStart(back - 1) : addDaysKey(dateKeyInTz(new Date(), TZ), 1)
  const s = shishaStats({ start, end })
  return { start, end: addDaysKey(end, -1), sessions: s.sessions_started, refills: s.refills, amountCents: (s.sessions_started + s.refills) * FEE }
}

export async function requestPlanUpgrade(_planKey: string, _note?: string) {
  return { ok: true as const, error: "" }
}

export async function getBillingSummary(): Promise<{ ok: true; data: BillingSummary } | { ok: false; error: string }> {
  const invoices = [1, 2, 3].map((back) => {
    const m = month(back)
    return {
      id: `sh-${m.start}`, product: "shisha", periodStart: m.start, periodEnd: m.end, visitCount: m.sessions, rateCents: FEE,
      amountCents: m.amountCents, currency: "ZAR", status: "paid", baseFeeCents: 0, includedVisits: null, overageVisits: 0,
      staffCount: 0, includedStaff: 0, extraStaff: 0, extraStaffFeeCents: 0,
      detail: { plan_key: "payg", sessions: m.sessions, refills: m.refills, session_fee_cents: m.sessions * FEE, refill_fee_cents: m.refills * FEE },
    }
  })
  return {
    ok: true,
    data: {
      products: { booking: false, queue: false, shisha: true, lounge: false, orders: false, events: false, staff: false },
      shisha: {
        sessionFeeCents: FEE, refillFeeCents: FEE, currency: "ZAR", estimate: null, thisMonth: month(0), lastMonth: month(1),
        plan: { key: "payg", name: "Pay as you go", description: "A fee per session and per refill.", isPayAsYouGo: true, baseFeeCents: 0, includedStaff: 1, extraStaffPriceCents: 3000, includedUses: 0, sessionOverageCents: FEE, refillOverageCents: FEE },
      },
      staff: null, lounge: null, orders: null, events: null,
      currentPlan: null, usage: null, visitBreakdown: null, allPlans: [], planModules: {}, pendingRequest: null,
      invoices, billingStatus: "active", outstandingCents: 0,
    } as unknown as BillingSummary,
  }
}
