// Stand-in for app/admin/billing-actions.ts. Nothing is charged or sent.
import type { BillingSummary } from "../../../admin/billing-actions"
import { calculateBilling } from "../../../../lib/services/billing-calculator"
import type { Plan } from "../../../../lib/services/plans"
import { dateKeyInTz } from "../../../admin/tz"
import { getAnalytics } from "../analytics/demoActions"
import { TZ } from "../appointments/demoActions"
import { demoInvoices } from "./invoices"
import { getDemoStaffCounts } from "../staff/demoActions"

const plan = (key: string, name: string, priceCents: number, includedStaff: number, staffLimit: number | null, visitLimit: number | null = null): Plan => ({
  key, name, priceCents, currency: "ZAR", visitLimit, visitLimitPeriod: "monthly", staffLimit,
  pricePerVisitCents: null, includedStaff, extraStaffPriceCents: null, visitsPerStaff: null,
})
const PLANS = [
  plan("free", "Free", 0, 1, 1, 50),
  plan("solo", "Solo", 14900, 1, 1),
  plan("growth", "Growth", 34900, 5, 5),
  plan("business", "Business", 79900, 15, null),
]
const MODULES = [
  ["booking", "Booking"], ["queue", "Queue"], ["live_dashboard", "Live dashboard"], ["kiosk", "Kiosk"],
  ["staff_clock_in", "Staff clock-in"], ["business_hours", "Business hours"], ["whatsapp", "WhatsApp"],
].map(([key, name]) => ({ key, name }))
const STAFF = 3

let pending: BillingSummary["pendingRequest"] = null
export const resetDemoBilling = () => void (pending = null)

export async function requestPlanUpgrade(planKey: string, _note?: string) {
  pending = { requestedPlanKey: planKey, createdAt: new Date().toISOString() }
  return { ok: true as const, error: "" }
}

export async function getBillingSummary(): Promise<{ ok: true; data: BillingSummary } | { ok: false; error: string }> {
  const current = PLANS[2]
  const today = dateKeyInTz(new Date(), TZ)
  // This month's visits are the same figure Analytics shows for the month so far.
  const month = await getAnalytics({ preset: "custom", from: `${today.slice(0, 7)}-01`, to: today, compare: false })
  const visits = month.ok ? month.current.customers.completed_visits : 0
  const queueVisits = Math.round(visits * 0.75)
  const activeStaff = getDemoStaffCounts().active
  const invoices = demoInvoices(TZ).reverse().map((i) => ({
    id: i.id, product: "booking_queue", detail: null, periodStart: i.start, periodEnd: i.end, visitCount: i.visits,
    rateCents: 0, amountCents: current.priceCents, currency: "ZAR", status: i.status, baseFeeCents: current.priceCents,
    includedVisits: null, overageVisits: 0, staffCount: STAFF, includedStaff: 5, extraStaff: 0, extraStaffFeeCents: 0,
  })) as unknown as BillingSummary["invoices"]

  return {
    ok: true,
    data: {
      products: { booking: true, queue: true, shisha: false, lounge: false, orders: false, events: false, staff: true } as unknown as BillingSummary["products"],
      staff: null, orders: null, events: null, shisha: null, lounge: null,
      currentPlan: current,
      usage: {
        plan: current, visitsUsed: visits, visitsThisMonth: visits, visitsRemaining: null, atLimit: false,
        currentBilling: calculateBilling(current, visits, activeStaff), staffCount: activeStaff, staffLimit: 5,
      },
      visitBreakdown: { queueVisits, bookingVisits: visits - queueVisits, total: visits },
      allPlans: PLANS,
      planModules: Object.fromEntries(PLANS.map((p) => [p.key, MODULES])),
      pendingRequest: pending,
      invoices,
      billingStatus: "active",
      outstandingCents: 0,
    },
  }
}
