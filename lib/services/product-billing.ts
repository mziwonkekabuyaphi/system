// lib/services/product-billing.ts
/**
 * Billing plans for Shisha and Lounge: pure maths only, nothing here touches Supabase.
 * The monthly invoice job (plans.ts), the tenant Billing panel and the Platform pages all call these, so the
 * invoice and the "what will I pay" preview can never drift apart. Same rules as billing-calculator.ts:
 * ALL MONEY IS INTEGER CENTS.
 *
 * SHISHA PLAN (table shisha_plans, shop's choice in tenants.shisha_plan_key)
 *   'Pay as you go' (isPayAsYouGo) keeps the old rule: every session and refill is billed at the rate recorded on
 *   the event, and staff are billed per head on their own invoice. Nothing in this file applies to it.
 *   A PAID plan:  total = base fee + overage + extra staff
 *     includedUses = sessions + refills covered by the base fee each month
 *     The allowance is used up by SESSIONS first, then refills. (With one shared allowance there has to be one
 *     rule, and counts are all the Billing panel has. Today both overage rates are equal, so the order doesn't
 *     change the bill.)
 *     overage      = overage sessions x sessionOverageCents + overage refills x refillOverageCents
 *
 * LOUNGE PLAN (table lounge_billing_plans, shop's choice in tenants.lounge_plan_key)
 *   total = base fee + (active members above includedMembers) x memberOverageCents + extra staff
 *   "Active members" = the count on the last day of the month (lounge_member_snapshots).
 *
 * STAFF (both): staff are billed ONCE per shop, under the first product it runs, in this order:
 *   Booking & Queue -> Lounge -> Shisha (paid plan) -> per head (Staff / Shisha pay-as-you-go / Orders / Events).
 *   Pass staffCount = null to a calculator when staff are billed somewhere else: the staff part is then zero.
 */

// ---- plans -----------------------------------------------------------------------------------------

export interface ShishaPlan {
  key: string
  name: string
  description: string
  isPayAsYouGo: boolean
  /** "year": priceCents is charged once a year, with unlimited sessions and refills. */
  billingPeriod: "month" | "year"
  /** null = no cap. */
  hookahLimit: number | null
  unlimitedStaff: boolean
  priceCents: number
  includedStaff: number
  extraStaffPriceCents: number
  /** Sessions + refills included in the base fee each month. */
  includedUses: number
  sessionOverageCents: number
  refillOverageCents: number
  currency: string
  sortOrder: number
  isActive: boolean
}

export interface LoungePlan {
  key: string
  name: string
  description: string
  priceCents: number
  includedStaff: number
  extraStaffPriceCents: number
  includedMembers: number
  memberOverageCents: number
  /** Add-ons this plan includes at no extra charge, e.g. "lounge_tv_floor" (see lib/services/lounge-tv.ts). */
  includedAddons: string[]
  currency: string
  sortOrder: number
  isActive: boolean
}

export const SHISHA_PLAN_COLUMNS =
  "key, name, description, is_pay_as_you_go, billing_period, hookah_limit, unlimited_staff, price_cents, included_staff, extra_staff_price_cents, included_uses, session_overage_cents, refill_overage_cents, currency, sort_order, is_active"

export const LOUNGE_PLAN_COLUMNS =
  "key, name, description, price_cents, included_staff, extra_staff_price_cents, included_members, member_overage_cents, included_addons, currency, sort_order, is_active"

const int = (v: unknown): number => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? n : 0
}

export function rowToShishaPlan(row: any): ShishaPlan {
  return {
    key: String(row.key),
    name: String(row.name ?? row.key),
    description: String(row.description ?? ""),
    isPayAsYouGo: row.is_pay_as_you_go === true,
    billingPeriod: row.billing_period === "year" ? "year" : "month",
    hookahLimit: row.hookah_limit ? int(row.hookah_limit) : null,
    unlimitedStaff: row.unlimited_staff === true,
    priceCents: int(row.price_cents),
    includedStaff: int(row.included_staff),
    extraStaffPriceCents: int(row.extra_staff_price_cents),
    includedUses: int(row.included_uses),
    sessionOverageCents: int(row.session_overage_cents),
    refillOverageCents: int(row.refill_overage_cents),
    currency: String(row.currency ?? "ZAR"),
    sortOrder: int(row.sort_order),
    isActive: row.is_active !== false,
  }
}

export function rowToLoungePlan(row: any): LoungePlan {
  return {
    key: String(row.key),
    name: String(row.name ?? row.key),
    description: String(row.description ?? ""),
    priceCents: int(row.price_cents),
    includedStaff: int(row.included_staff),
    extraStaffPriceCents: int(row.extra_staff_price_cents),
    includedMembers: int(row.included_members),
    memberOverageCents: int(row.member_overage_cents),
    includedAddons: Array.isArray(row.included_addons) ? row.included_addons.map(String) : [],
    currency: String(row.currency ?? "ZAR"),
    sortOrder: int(row.sort_order),
    isActive: row.is_active !== false,
  }
}

// ---- who bills the staff ----------------------------------------------------------------------------

export type StaffOwner = "booking_queue" | "lounge" | "shisha" | "per_head" | "none"

export interface StaffOwnerInput {
  booking: boolean
  queue: boolean
  lounge: boolean
  shisha: boolean
  staff: boolean
  orders: boolean
  events: boolean
}

/** Which product's invoice carries a shop's staff. One answer per shop, so staff are never billed twice. */
export function staffOwner(m: StaffOwnerInput, shishaOnPaidPlan: boolean): StaffOwner {
  if (m.booking || m.queue) return "booking_queue"
  if (m.lounge) return "lounge"
  if (m.shisha && shishaOnPaidPlan) return "shisha"
  if (m.staff || m.shisha || m.orders || m.events) return "per_head"
  return "none"
}

// ---- shared staff maths -----------------------------------------------------------------------------

function staffPart(includedStaff: number, extraStaffPriceCents: number, staffCount: number | null) {
  if (staffCount === null) return { staffCount: 0, includedStaff: 0, extraStaff: 0, extraStaffFeeCents: 0 }
  const extraStaff = Math.max(staffCount - includedStaff, 0)
  return { staffCount, includedStaff, extraStaff, extraStaffFeeCents: extraStaff * extraStaffPriceCents }
}

// ---- Shisha (paid plans) ----------------------------------------------------------------------------

export interface ShishaPlanBilling {
  planKey: string
  currency: string
  baseFeeCents: number
  sessions: number
  refills: number
  includedUses: number
  /** sessions + refills that fell inside the allowance. */
  includedUsesUsed: number
  overageSessions: number
  overageRefills: number
  sessionOverageCents: number
  refillOverageCents: number
  /** The two overage rates, for display. */
  sessionRateCents: number
  refillRateCents: number
  usageChargeCents: number
  staffCount: number
  includedStaff: number
  extraStaff: number
  extraStaffFeeCents: number
  totalCents: number
}

export function calculateShishaPlanBilling(
  plan: ShishaPlan,
  usage: { sessions: number; refills: number },
  staffCount: number | null,
  /** Yearly plans only: false in the months where the yearly fee was already charged. */
  chargeBase = true,
): ShishaPlanBilling {
  const yearly = plan.billingPeriod === "year"
  const baseFeeCents = yearly && !chargeBase ? 0 : plan.priceCents
  const sessions = Math.max(int(usage.sessions), 0)
  const refills = Math.max(int(usage.refills), 0)
  const overageSessions = yearly ? 0 : Math.max(sessions - plan.includedUses, 0)
  const allowanceLeft = Math.max(plan.includedUses - sessions, 0)
  const overageRefills = yearly ? 0 : Math.max(refills - allowanceLeft, 0)
  const sessionOverageCents = overageSessions * plan.sessionOverageCents
  const refillOverageCents = overageRefills * plan.refillOverageCents
  const usageChargeCents = sessionOverageCents + refillOverageCents
  const staff = staffPart(plan.includedStaff, plan.extraStaffPriceCents, plan.unlimitedStaff ? null : staffCount)
  return {
    planKey: plan.key,
    currency: plan.currency,
    baseFeeCents,
    sessions,
    refills,
    includedUses: plan.includedUses,
    includedUsesUsed: sessions + refills - overageSessions - overageRefills,
    overageSessions,
    overageRefills,
    sessionOverageCents,
    refillOverageCents,
    sessionRateCents: plan.sessionOverageCents,
    refillRateCents: plan.refillOverageCents,
    usageChargeCents,
    ...staff,
    totalCents: baseFeeCents + usageChargeCents + staff.extraStaffFeeCents,
  }
}

// ---- Lounge ------------------------------------------------------------------------------------------

export interface LoungeBilling {
  planKey: string
  currency: string
  baseFeeCents: number
  activeMembers: number
  includedMembers: number
  overageMembers: number
  memberRateCents: number
  memberChargeCents: number
  staffCount: number
  includedStaff: number
  extraStaff: number
  extraStaffFeeCents: number
  totalCents: number
}

export function calculateLoungeBilling(plan: LoungePlan, activeMembers: number, staffCount: number | null): LoungeBilling {
  const members = Math.max(int(activeMembers), 0)
  const overageMembers = Math.max(members - plan.includedMembers, 0)
  const memberChargeCents = overageMembers * plan.memberOverageCents
  const staff = staffPart(plan.includedStaff, plan.extraStaffPriceCents, staffCount)
  return {
    planKey: plan.key,
    currency: plan.currency,
    baseFeeCents: plan.priceCents,
    activeMembers: members,
    includedMembers: plan.includedMembers,
    overageMembers,
    memberRateCents: plan.memberOverageCents,
    memberChargeCents,
    ...staff,
    totalCents: plan.priceCents + memberChargeCents + staff.extraStaffFeeCents,
  }
}
