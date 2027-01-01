"use server"

// app/admin/billing-actions.ts
/**
 * Server Actions backing the admin's Plans & Billing panel.
 *
 * Same access pattern as the rest of app/admin/actions.ts:
 * requireTenantMember() gates every call, tenantId is re-resolved from
 * the session rather than trusted from the client. Billing has no
 * dedicated permission key in `permissions` (unlike the bookings.view /
 * queue.view style permission checks elsewhere) --
 * membership alone is enough, matching tenant_invoices' own RLS policy
 * (is_platform_admin() OR is_tenant_member(tenant_id), no permission
 * check). If that ever needs to change (e.g. a bookkeeper role that
 * shouldn't see billing), add a `billing.view` permission row and swap
 * requireTenantMember() for requireTenantPermission("billing.view") here
 * -- don't invent the check without the matching DB row and RLS update.
 *
 * NO PAYMENT PROCESSING HAPPENS HERE. There's no Yoco integration yet.
 * requestPlanUpgrade() just drops a row in plan_upgrade_requests for the
 * platform admin to action by hand (flip tenants.plan directly in
 * Supabase, or via a future platform-admin panel). When Yoco is wired
 * in, the natural next step is: this same request flow kicks off a
 * checkout session, and a webhook on success does what the manual
 * approval does today — update tenants.plan and mark the request
 * resolved. Nothing here needs to be thrown away for that to happen.
 *
 * BILLING STATUS is derived, not stored -- there's no tenants.billing_
 * status column, so deriveBillingStatus() below reads the same three
 * facts a human would (is the tenant active, are they on Free, what did
 * their last invoice do) rather than inventing a new source of truth
 * that could drift out of sync with the data it's summarizing.
 */

import { countGateDevices, getCurrentLicence } from "@/lib/services/event-licence"
import { revalidatePath } from "next/cache"
import { EVENT_ADDONS, ORDER_ADDONS, type AddonCharge } from "@/lib/services/addons"
import { resolveOrderPlans, thisMonthRangeSast } from "@/lib/services/order-plans"
import { resolveEventPlans } from "@/lib/services/event-plans"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"
import {
  listPlans,
  getTenantPlan,
  getTenantPlanUsage,
  getTenantVisitBreakdown,
  getBillableModules,
  addonChargesFor,
  staffBilledPerHead,
  getTenantShishaPlan,
  getTenantLoungePlan,
  getLoungeActiveMembers,
  applyIncludedAddons,
  countOrdersInRange,
  countTicketsInRange,
  type BillableModules,
  isBookingQueuePlanKey,
  type Plan,
  type PlanUsage,
  type VisitBreakdown,
} from "@/lib/services/plans"
import { calculateLoungeBilling, calculateShishaPlanBilling, staffOwner, type ShishaPlanBilling } from "@/lib/services/product-billing"

type ActionResult = { ok: true } | { ok: false; error: string }

async function getTenantScopedClient() {
  const { tenantId } = await requireTenantMember()
  const supabase = getSupabaseServerClient()
  if (!supabase) return { supabase: null, tenantId: null, error: "Supabase isn't configured." }
  return { supabase, tenantId, error: undefined as string | undefined }
}

export type InvoiceProduct = "booking_queue" | "shisha" | "staff" | "orders" | "events" | "ai" | "lounge"

export interface TenantInvoice {
  id: string
  /** Which module this invoice bills. Older rows are all Booking & Queue. */
  product: InvoiceProduct
  /** Shisha invoices: { sessions, session_fee_cents, refills, refill_fee_cents } (plus the plan fields on a paid plan). Lounge invoices: the active_members fields. Orders and Events invoices: `plan` and the included / overage counts. null otherwise. */
  detail: { licence?: { number: string; edition: string }; plan?: { key: string; name: string }; included_tickets?: number; overage_tickets?: number; included_staff?: number; billed_staff?: number; addons?: AddonCharge[]; addons_cents?: number; orders?: number; included_orders?: number; overage_orders?: number; usage_fee_cents?: number; tickets?: number; fee_per_ticket_cents?: number; staff?: number; fee_per_staff_cents?: number; sessions?: number; session_fee_cents?: number; refills?: number; refill_fee_cents?: number; requests?: number; cost_zar?: number; markup_percent?: number; input_tokens?: number; output_tokens?: number; plan_key?: string; plan_name?: string; included_uses?: number; overage_sessions?: number; overage_refills?: number; session_rate_cents?: number; refill_rate_cents?: number; active_members?: number; included_members?: number; overage_members?: number; member_rate_cents?: number; member_fee_cents?: number; staff_billed_here?: boolean } | null
  periodStart: string
  periodEnd: string
  visitCount: number
  rateCents: number
  amountCents: number
  currency: string
  status: string
  /** Flat monthly platform fee on this invoice. 0 for anything issued before this column existed. */
  baseFeeCents: number
  /** Visits included in the base fee at the time this was issued. null = no included allotment. */
  includedVisits: number | null
  /** visitCount beyond includedVisits -- what rateCents actually got multiplied by. */
  overageVisits: number
  /** Active staff counted when this was issued. 0 for anything issued before per-staff pricing. */
  staffCount: number
  /** Staff covered by the base fee at the time. */
  includedStaff: number
  /** staffCount beyond includedStaff. */
  extraStaff: number
  /** extraStaff x the plan's per-extra-staff price at the time, in cents. */
  extraStaffFeeCents: number
}

/** Derived, not stored -- see the file header for why. Ordered roughly by
 *  how alarming it is, for a UI that wants to sort or prioritize by it. */
export type BillingStatus = "active" | "trial_free" | "payment_due" | "overdue" | "cancelled"

function deriveBillingStatus(
  tenantStatus: string,
  planKey: string,
  invoices: TenantInvoice[],
  runsBookingQueue: boolean,
): BillingStatus {
  if (tenantStatus !== "active") return "cancelled"
  // "Free plan" only describes a shop that actually runs Booking or Queue; a shisha-only shop
  // sits on the free plan row but is billed through its Shisha invoices.
  if (planKey === "free" && runsBookingQueue) return "trial_free"
  // Latest month across ALL products decides: any overdue wins, then any issued.
  const latestStart = invoices[0]?.periodStart
  const latest = invoices.filter((inv) => inv.periodStart === latestStart)
  if (latest.some((inv) => inv.status === "overdue")) return "overdue"
  if (latest.some((inv) => inv.status === "issued")) return "payment_due"
  return "active"
}

export interface PlanModuleInfo {
  key: string
  name: string
}

export interface ShishaMonth {
  sessions: number
  refills: number
  amountCents: number
}

export interface ShishaPlanInfo {
  key: string
  name: string
  description: string
  /** true = no monthly fee: every session and refill is billed at the rates below (sessionFeeCents / refillFeeCents). */
  isPayAsYouGo: boolean
  baseFeeCents: number
  includedStaff: number
  extraStaffPriceCents: number
  /** Sessions + refills covered by the base fee each month. */
  includedUses: number
  sessionOverageCents: number
  refillOverageCents: number
}

export interface ShishaBillingInfo {
  /** What one session / one refill costs this shop, in cents (shop-specific rate, else the platform default). Pay as you go only. */
  sessionFeeCents: number
  refillFeeCents: number
  currency: string
  /** The shop's Shisha plan (pay as you go is a plan too). */
  plan: ShishaPlanInfo
  /** This month's bill on a PAID plan, if the month ended now (base + overage + staff when Shisha carries them). null on pay as you go. */
  estimate: ShishaPlanBilling | null
  /** On a paid plan thisMonth.amountCents / lastMonth.amountCents are the plan bill (base fee included), not the per-event fees. */
  thisMonth: ShishaMonth
  lastMonth: ShishaMonth
}

export interface LoungePlanInfo {
  key: string
  name: string
  description: string
  baseFeeCents: number
  includedStaff: number
  extraStaffPriceCents: number
  includedMembers: number
  memberOverageCents: number
}

export interface LoungeBillingInfo {
  plan: LoungePlanInfo
  currency: string
  /** Active members right now; the month-end count is what gets invoiced. */
  activeMembers: number
  overageMembers: number
  memberChargeCents: number
  /** false when the shop also runs Booking or Queue: their plan carries the staff. */
  staffBilledHere: boolean
  staffCount: number
  extraStaff: number
  extraStaffFeeCents: number
  /** base fee + member overage + extra staff, if the month ended now. */
  estimatedCents: number
}

export interface StaffBillingInfo {
  perStaffCents: number
  currency: string
  /** Active staff right now; the month-end count is what gets invoiced. */
  activeStaff: number
  /** Staff covered by the shop's Orders or Events plan, billed at R0. 0 when none. */
  includedStaff: number
  /** (activeStaff - includedStaff) x perStaffCents: this month's bill if the month ended now. */
  estimatedCents: number
}

export interface OrderBillingInfo {
  /** The shop's Order plan: Standard, Plus or Pro. */
  planName: string
  /** Staff the plan covers, so they are not billed per head. 0 on Standard. */
  includedStaff: number
  monthlyFeeCents: number
  includedOrders: number
  perOrderCents: number
  currency: string
  /** Billable orders so far this month (paid, collected or completed; South African time). */
  ordersThisMonth: number
  overageOrders: number
  /** Stock take and barcode / label printing, each a flat monthly fee. */
  addons: AddonCharge[]
  /** monthly fee + overage + add-ons, if the month ended now (staff are billed separately). */
  estimatedCents: number
}

export interface EventLicenceInfo {
  number: string
  edition: string
  startsOn: string
  endsOn: string
  state: "upcoming" | "active" | "expiring" | "grace" | "lapsed"
  daysLeft: number
  priceCents: number
  gateDevices: number
  maxGateDevices: number
  maxStaff: number
}

export interface EventBillingInfo {
  /** Set when the shop holds a yearly licence. Then nothing is billed per month or per ticket and estimatedCents is 0. */
  licence: EventLicenceInfo | null
  /** The shop's Event plan: Standard, Plus or Pro. */
  planName: string
  /** False when Events is switched off but the shop still has charges this month (tickets or tables sold). */
  switchedOn: boolean
  /** Staff the plan covers, so they are not billed per head. 0 on Standard. */
  includedStaff: number
  /** Flat monthly fee. 0 on Standard. */
  monthlyFeeCents: number
  /** Tickets covered by the monthly fee. 0 on Standard. */
  includedTickets: number
  /** Tickets beyond the included ones. */
  overageTickets: number
  perTicketCents: number
  currency: string
  ticketsThisMonth: number
  /** Box office (per ticket) and Tables and Tabs (per table), with this month's usage and what it adds. */
  addons: AddonCharge[]
  /** monthly fee + extra tickets x fee + add-ons, if the month ended now (staff are billed separately). */
  estimatedCents: number
}

export interface BillingSummary {
  /** Which modules are switched on for this shop (tenant_modules). Drives what the panel shows. */
  products: BillableModules
  /** Per-head staff bill. null when the shop runs Booking, Queue or Lounge, or a paid Shisha plan (staff are inside their plan), or runs no staff-bearing module. */
  staff: StaffBillingInfo | null
  /** Order Management: monthly fee + included orders + per-order overage. null when Orders is off. */
  orders: OrderBillingInfo | null
  /** Event Management: a fee per ticket sold. null when Events is off. */
  events: EventBillingInfo | null
  /** Shisha usage and rates. null whenever Shisha is switched off for the shop. */
  shisha: ShishaBillingInfo | null
  /** Lounge plan, active members and this month's estimate. null whenever Lounge is switched off for the shop. */
  lounge: LoungeBillingInfo | null
  currentPlan: Plan
  usage: PlanUsage
  visitBreakdown: VisitBreakdown
  allPlans: Plan[]
  /** Real capabilities per plan, straight from plan_modules/modules -- never hand-authored copy. */
  planModules: Record<string, PlanModuleInfo[]>
  pendingRequest: { requestedPlanKey: string; createdAt: string } | null
  invoices: TenantInvoice[]
  billingStatus: BillingStatus
  /** Sum of amount_cents across invoices still 'issued' or 'overdue'. 0 if fully settled. */
  outstandingCents: number
}

const SHISHA_BILLING_TZ = "Africa/Johannesburg" // same month boundaries as shisha_usage_monthly and invoicing

function shishaMonthKeys(): { thisMonth: string; lastMonth: string } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SHISHA_BILLING_TZ }).format(new Date()) // YYYY-MM-DD
  const [y, m] = today.split("-").map(Number)
  const key = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`
  return { thisMonth: key(y, m), lastMonth: m === 1 ? key(y - 1, 12) : key(y, m - 1) }
}

const toCents = (rands: unknown): number => Math.round(Number(rands) * 100) || 0

async function loadStaffBilling(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  products: BillableModules,
  shishaOnPaidPlan: boolean,
): Promise<StaffBillingInfo | null> {
  // Booking, Queue, Lounge and a paid Shisha plan include staff. Shisha pay-as-you-go, Orders, Events and standalone Staff pay per head.
  if (!staffBilledPerHead(products, shishaOnPaidPlan)) return null
  // A licence covers its staff. With nothing but Events there is no per-head bill at all.
  const licensed = products.events ? (await getCurrentLicence(supabase, tenantId))?.licence : undefined
  if (licensed && !products.staff && !products.shisha && !products.orders) return null

  const [ratesRes, countRes] = await Promise.all([
    supabase
      .from("staff_billing_rates")
      .select("tenant_id, fee_per_staff, currency")
      .eq("module_key", "staff")
      .eq("is_active", true)
      .or(`tenant_id.eq.${tenantId},tenant_id.is.null`),
    supabase.from("staff").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("active", true),
  ])
  const rates = (ratesRes.data ?? []) as Array<{ tenant_id: string | null; fee_per_staff: number | string; currency: string }>
  const rate = rates.find((r) => r.tenant_id === tenantId) ?? rates.find((r) => r.tenant_id === null)
  const perStaffCents = rate ? toCents(rate.fee_per_staff) : 0
  const activeStaff = countRes.count ?? 0
  // Plans never stack: shops on Booking & Queue, Lounge or a paid Shisha plan never get here (their plan carries the staff); here the Orders plan's included staff win, then Events.
  const orderPlan = products.orders ? (await resolveOrderPlans(supabase, [tenantId])).get(tenantId) : undefined
  const eventPlan = products.events ? (await resolveEventPlans(supabase, [tenantId])).get(tenantId) : undefined
  const paygStaff = products.shisha ? ((await supabase.from("shisha_plans").select("included_staff").eq("is_pay_as_you_go", true).maybeSingle()).data?.included_staff ?? 0) : 0
  const planStaff = licensed
    ? Math.max(licensed.maxStaff, orderPlan?.includedStaff ?? 0, paygStaff)
    : orderPlan?.includedStaff || eventPlan?.includedStaff || paygStaff
  const includedStaff = Math.min(planStaff, activeStaff)
  return { perStaffCents, currency: rate?.currency ?? "ZAR", activeStaff, includedStaff, estimatedCents: perStaffCents * (activeStaff - includedStaff) }
}

/** First instant of the current UTC month, matching how Booking & Queue months work. */
function thisMonthRangeUtc(): { from: string; to: string } {
  const now = new Date()
  return {
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString(),
    to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
  }
}

async function loadOrderBilling(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  switchedOn: boolean,
): Promise<OrderBillingInfo | null> {
  if (!switchedOn) return null
  const { from, to } = thisMonthRangeSast() // same month and same terms as the invoice job
  const [plans, ordersThisMonth] = await Promise.all([resolveOrderPlans(supabase, [tenantId]), countOrdersInRange(supabase, tenantId, from, to)])
  const plan = plans.get(tenantId)
  const overageOrders = Math.max(ordersThisMonth - (plan?.includedOrders ?? 0), 0)
  const addons = applyIncludedAddons((await addonChargesFor(supabase, [tenantId], "orders", ORDER_ADDONS, { fromIso: from, toIso: to })).get(tenantId) ?? [], plan?.includedAddons ?? [])
  const addonsCents = addons.reduce((sum, a) => sum + a.feeCents, 0)
  const monthlyFeeCents = plan?.monthlyFeeCents ?? 0
  const perOrderCents = plan?.perOrderCents ?? 0
  return {
    planName: plan?.planName ?? "Standard",
    includedStaff: plan?.includedStaff ?? 0,
    monthlyFeeCents,
    includedOrders: plan?.includedOrders ?? 0,
    perOrderCents,
    currency: plan?.currency ?? "ZAR",
    ordersThisMonth,
    overageOrders,
    addons,
    estimatedCents: monthlyFeeCents + overageOrders * perOrderCents + addonsCents,
  }
}

async function loadEventBilling(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  switchedOn: boolean,
): Promise<EventBillingInfo | null> {
  const current = await getCurrentLicence(supabase, tenantId)
  if (current) {
    const { licence, state, daysLeft } = current
    if (!switchedOn && state === "lapsed") return null
    return {
      licence: {
        number: licence.licenceNo,
        edition: licence.editionName,
        startsOn: licence.startsOn,
        endsOn: licence.endsOn,
        state,
        daysLeft,
        priceCents: licence.priceCents,
        gateDevices: await countGateDevices(supabase, tenantId),
        maxGateDevices: licence.maxGateDevices,
        maxStaff: licence.maxStaff,
      },
      planName: licence.editionName,
      switchedOn,
      includedStaff: licence.maxStaff,
      monthlyFeeCents: 0,
      includedTickets: 0,
      overageTickets: 0,
      perTicketCents: 0,
      currency: licence.currency,
      ticketsThisMonth: 0,
      addons: [],
      estimatedCents: 0,
    }
  }

  const { from, to } = thisMonthRangeSast() // same month and same terms as the invoice job
  const [plans, ticketsThisMonth, usageAddons] = await Promise.all([
    resolveEventPlans(supabase, [tenantId]),
    countTicketsInRange(supabase, tenantId, from, to),
    addonChargesFor(supabase, [tenantId], "events", EVENT_ADDONS, { fromIso: from, toIso: to }),
  ])
  const plan = plans.get(tenantId)
  const addons = applyIncludedAddons(usageAddons.get(tenantId) ?? [], plan?.includedAddons ?? [])
  // Events switched off: only show it while there is something to pay (tickets or tables sold this month). The invoice
  // bills sales even after the switch is turned off, so the panel must not hide them.
  const hasUsage = ticketsThisMonth > 0 || addons.some((a) => a.unit !== "month" && a.quantity > 0)
  if (!switchedOn && !hasUsage) return null

  const overageTickets = Math.max(ticketsThisMonth - (plan?.includedTickets ?? 0), 0)
  const perTicketCents = plan?.perTicketCents ?? 0
  const monthlyFeeCents = plan?.monthlyFeeCents ?? 0
  const addonsCents = addons.reduce((sum, a) => sum + a.feeCents, 0)
  return {
    licence: null,
    planName: plan?.planName ?? "Standard",
    switchedOn,
    includedStaff: plan?.includedStaff ?? 0,
    monthlyFeeCents,
    includedTickets: plan?.includedTickets ?? 0,
    overageTickets,
    perTicketCents,
    currency: plan?.currency ?? "ZAR",
    ticketsThisMonth,
    addons,
    estimatedCents: monthlyFeeCents + overageTickets * perTicketCents + addonsCents,
  }
}

async function loadShishaBilling(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  switchedOn: boolean,
  products: BillableModules,
): Promise<ShishaBillingInfo | null> {
  // Shisha switched off: no Shisha usage card, even if there is old usage on record. Invoices already
  // issued still appear in the invoice history and in "Outstanding", because those are real bills.
  if (!switchedOn) return null

  const { thisMonth, lastMonth } = shishaMonthKeys()

  const [usageRes, ratesRes] = await Promise.all([
    supabase
      .from("shisha_usage_monthly")
      .select("month, sessions, refills, amount, currency")
      .eq("tenant_id", tenantId)
      .in("month", [thisMonth, lastMonth]),
    supabase
      .from("shisha_billing_rates")
      .select("tenant_id, session_fee, refill_fee, currency")
      .eq("is_active", true)
      .or(`tenant_id.eq.${tenantId},tenant_id.is.null`),
  ])
  if (usageRes.error) throw new Error(`Failed to load shisha usage: ${usageRes.error.message}`)

  const usage = (usageRes.data ?? []) as Array<{ month: string; sessions: number; refills: number; amount: number | string; currency: string }>
  const monthOf = (month: string): ShishaMonth => {
    const rows = usage.filter((u) => u.month === month)
    return {
      sessions: rows.reduce((n, r) => n + Number(r.sessions), 0),
      refills: rows.reduce((n, r) => n + Number(r.refills), 0),
      amountCents: rows.reduce((n, r) => n + toCents(r.amount), 0),
    }
  }

  // The shop's own active rate wins over the platform default (tenant_id null).
  const rates = (ratesRes.data ?? []) as Array<{ tenant_id: string | null; session_fee: number | string; refill_fee: number | string; currency: string }>
  const rate = rates.find((r) => r.tenant_id === tenantId) ?? rates.find((r) => r.tenant_id === null)

  const plan = await getTenantShishaPlan(supabase, tenantId)
  const planInfo: ShishaPlanInfo = {
    key: plan.key,
    name: plan.name,
    description: plan.description,
    isPayAsYouGo: plan.isPayAsYouGo,
    baseFeeCents: plan.priceCents,
    includedStaff: plan.includedStaff,
    extraStaffPriceCents: plan.extraStaffPriceCents,
    includedUses: plan.includedUses,
    sessionOverageCents: plan.sessionOverageCents,
    refillOverageCents: plan.refillOverageCents,
  }

  const thisMonthUsage = monthOf(thisMonth)
  const lastMonthUsage = monthOf(lastMonth)
  let estimate: ShishaPlanBilling | null = null

  if (!plan.isPayAsYouGo) {
    // Paid plan: the per-event fees in shisha_usage_monthly don't apply. The bill is base + overage (+ staff when Shisha carries them),
    // worked out by the same calculator the invoice job uses.
    const carriesStaff = staffOwner(products, true) === "shisha"
    let staffNow: number | null = null
    if (carriesStaff) {
      const { count } = await supabase.from("staff").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("active", true)
      staffNow = count ?? 0
    }
    // A yearly fee isn't part of a normal month's bill.
    estimate = calculateShishaPlanBilling(plan, { sessions: thisMonthUsage.sessions, refills: thisMonthUsage.refills }, staffNow, false)
    thisMonthUsage.amountCents = estimate.totalCents

    // Last month: the real invoice if there is one, otherwise what it would have been (without staff).
    const { data: lastInvoice } = await supabase
      .from("tenant_invoices")
      .select("amount_cents")
      .eq("tenant_id", tenantId)
      .eq("product", "shisha")
      .eq("period_start", lastMonth)
      .maybeSingle()
    lastMonthUsage.amountCents = lastInvoice
      ? Number((lastInvoice as { amount_cents: number }).amount_cents)
      : calculateShishaPlanBilling(plan, { sessions: lastMonthUsage.sessions, refills: lastMonthUsage.refills }, null, false).totalCents
  }

  return {
    sessionFeeCents: rate ? toCents(rate.session_fee) : 0,
    refillFeeCents: rate ? toCents(rate.refill_fee) : 0,
    currency: plan.isPayAsYouGo ? (rate?.currency ?? usage[0]?.currency ?? "ZAR") : plan.currency,
    plan: planInfo,
    estimate,
    thisMonth: thisMonthUsage,
    lastMonth: lastMonthUsage,
  }
}

async function loadLoungeBilling(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  tenantId: string,
  switchedOn: boolean,
  products: BillableModules,
): Promise<LoungeBillingInfo | null> {
  if (!switchedOn) return null
  const plan = await getTenantLoungePlan(supabase, tenantId)
  const activeMembers = await getLoungeActiveMembers(supabase, tenantId)

  // Staff are billed here unless the shop also runs Booking or Queue (their plan carries the staff).
  const staffBilledHere = staffOwner(products, false) === "lounge"
  let staffNow: number | null = null
  if (staffBilledHere) {
    const { count } = await supabase.from("staff").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("active", true)
    staffNow = count ?? 0
  }
  const calc = calculateLoungeBilling(plan, activeMembers, staffNow)
  return {
    plan: {
      key: plan.key,
      name: plan.name,
      description: plan.description,
      baseFeeCents: plan.priceCents,
      includedStaff: plan.includedStaff,
      extraStaffPriceCents: plan.extraStaffPriceCents,
      includedMembers: plan.includedMembers,
      memberOverageCents: plan.memberOverageCents,
    },
    currency: plan.currency,
    activeMembers,
    overageMembers: calc.overageMembers,
    memberChargeCents: calc.memberChargeCents,
    staffBilledHere,
    staffCount: calc.staffCount,
    extraStaff: calc.extraStaff,
    extraStaffFeeCents: calc.extraStaffFeeCents,
    estimatedCents: calc.totalCents,
  }
}

export async function getBillingSummary(): Promise<{ ok: true; data: BillingSummary } | { ok: false; error: string }> {
  const { supabase, tenantId, error } = await getTenantScopedClient()
  if (!supabase) return { ok: false, error: error! }

  try {
    const [currentPlan, usage, visitBreakdown, allPlans, tenantRow, products] = await Promise.all([
      getTenantPlan(supabase, tenantId!),
      getTenantPlanUsage(supabase, tenantId!),
      getTenantVisitBreakdown(supabase, tenantId!),
      listPlans(supabase),
      supabase.from("tenants").select("status").eq("id", tenantId!).single(),
      getBillableModules(supabase, tenantId!),
    ])

    // Real capabilities per plan for the comparison section -- straight
    // from plan_modules/modules, never hand-authored feature copy.
    const { data: planModuleRows } = await supabase
      .from("plan_modules")
      .select("plan_key, modules(key, name)")
      .in(
        "plan_key",
        allPlans.map((p) => p.key),
      )

    const planModules: Record<string, PlanModuleInfo[]> = {}
    for (const row of planModuleRows ?? []) {
      const mod = (row as any).modules as { key: string; name: string } | null
      if (!mod) continue
      const planKey = (row as any).plan_key as string
      if (!planModules[planKey]) planModules[planKey] = []
      planModules[planKey].push({ key: mod.key, name: mod.name })
    }

    const { data: pending } = await supabase
      .from("plan_upgrade_requests")
      .select("requested_plan_key, created_at")
      .eq("tenant_id", tenantId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    const { data: invoiceRows } = await supabase
      .from("tenant_invoices")
      .select(
        "id, product, detail, period_start, period_end, visit_count, rate_cents, amount_cents, currency, status, base_fee_cents, included_visits, overage_visits, staff_count, included_staff, extra_staff, extra_staff_fee_cents",
      )
      .eq("tenant_id", tenantId)
      .order("period_start", { ascending: false })
      .limit(48) // up to five products per month now

    const invoices: TenantInvoice[] = (invoiceRows ?? []).map((row: any) => ({
      id: row.id,
      product: (["shisha", "staff", "orders", "events", "ai", "lounge"].includes(row.product) ? row.product : "booking_queue") as InvoiceProduct,
      detail: row.detail ?? null,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      visitCount: row.visit_count,
      rateCents: row.rate_cents,
      amountCents: row.amount_cents,
      currency: row.currency,
      status: row.status,
      baseFeeCents: row.base_fee_cents,
      includedVisits: row.included_visits,
      overageVisits: row.overage_visits,
      staffCount: row.staff_count,
      includedStaff: row.included_staff,
      extraStaff: row.extra_staff,
      extraStaffFeeCents: row.extra_staff_fee_cents,
    }))

    const outstandingCents = invoices
      .filter((inv) => inv.status === "issued" || inv.status === "overdue")
      .reduce((sum, inv) => sum + inv.amountCents, 0)

    const runsBookingQueue = products.booking || products.queue
    const billingStatus = deriveBillingStatus(tenantRow.data?.status ?? "active", currentPlan.key, invoices, runsBookingQueue)
    const shisha = await loadShishaBilling(supabase, tenantId!, products.shisha, products)
    const lounge = await loadLoungeBilling(supabase, tenantId!, products.lounge, products)
    const staff = await loadStaffBilling(supabase, tenantId!, products, shisha ? !shisha.plan.isPayAsYouGo : false)
    const [orders, events] = await Promise.all([
      loadOrderBilling(supabase, tenantId!, products.orders),
      loadEventBilling(supabase, tenantId!, products.events),
    ])

    return {
      ok: true,
      data: {
        products,
        shisha,
        lounge,
        staff,
        orders,
        events,
        currentPlan,
        usage,
        visitBreakdown,
        allPlans,
        planModules,
        pendingRequest: pending ? { requestedPlanKey: pending.requested_plan_key, createdAt: pending.created_at } : null,
        invoices,
        billingStatus,
        outstandingCents,
      },
    }
  } catch (err) {
    console.error("[billing] getBillingSummary failed", { tenantId, error: err })
    return { ok: false, error: "Couldn't load billing information." }
  }
}

export async function requestPlanUpgrade(planKey: string, note?: string): Promise<ActionResult> {
  // Server Actions are public endpoints: refuse anything that is not a real
  // Booking & Queue plan (this rejects "shisha" and unknown keys) BEFORE any
  // database work, so a bypassed UI can never file such a request.
  if (!isBookingQueuePlanKey(planKey)) {
    return { ok: false, error: "That plan isn't available for upgrade requests. Please choose one of the plans shown in Billing." }
  }

  const { supabase, tenantId, error } = await getTenantScopedClient()
  if (!supabase) return { ok: false, error: error! }

  // Don't stack duplicate pending requests for the same tenant.
  const { data: existing } = await supabase
    .from("plan_upgrade_requests")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("status", "pending")
    .maybeSingle()

  if (existing) {
    return { ok: false, error: "You already have an upgrade request pending review." }
  }

  const { error: insertError } = await supabase.from("plan_upgrade_requests").insert([
    {
      tenant_id: tenantId,
      requested_plan_key: planKey,
      note: note?.trim() || null,
    },
  ])

  if (insertError) return { ok: false, error: insertError.message }

  revalidatePath("/admin")
  return { ok: true }
}
