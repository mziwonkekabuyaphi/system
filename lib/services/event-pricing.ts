// lib/services/event-pricing.ts
/**
 * Public Events pricing for the marketing pages (/events and /events/pricing).
 *
 * Every number comes from the same tables the invoice job and the shop's Billing panel use, so the website can never
 * disagree with a real bill:
 *   - Standard  = event_billing_rates (platform default row): a fee per ticket, no monthly fee
 *   - Plus, Pro = product_plans (module_key 'events'): monthly fee, tickets included, price per extra ticket,
 *                 staff included, and which add-ons the plan gives away
 *   - Add-ons   = addon_billing_rates (platform default rows): Box office (per box-office ticket, on top of the
 *                 ticket fee) and Tables and Tabs (per table booked). The column is called monthly_fee but holds
 *                 the per-unit amount.
 * Server-only. Never throws: if the database can't be read, the pages show the fallback below, which matches the
 * rates in place when this was written.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"

export interface EventPublicPlan {
  key: "standard" | string
  name: string
  /** Flat monthly fee in cents. 0 on Standard. */
  monthlyFeeCents: number
  /** Tickets covered by the monthly fee. 0 on Standard. */
  includedTickets: number
  /** Price of each ticket beyond the included ones, in cents. */
  perTicketCents: number
  includedStaff: number
  /** Add-on keys this plan gives away (box_office, vvip). */
  includedAddons: string[]
}

export interface EventPublicPricing {
  plans: EventPublicPlan[]
  /** Box office fee per box-office ticket, in cents, on top of the ticket fee. */
  boxOfficeCents: number
  /** Fee per table booked, in cents. */
  tableCents: number
  currency: string
}

export const EVENT_PRICING_FALLBACK: EventPublicPricing = {
  plans: [
    { key: "standard", name: "Standard", monthlyFeeCents: 0, includedTickets: 0, perTicketCents: 250, includedStaff: 0, includedAddons: [] },
    { key: "plus", name: "Plus", monthlyFeeCents: 49900, includedTickets: 300, perTicketCents: 175, includedStaff: 5, includedAddons: [] },
    { key: "pro", name: "Pro", monthlyFeeCents: 99900, includedTickets: 800, perTicketCents: 125, includedStaff: 10, includedAddons: ["box_office", "vvip"] },
  ],
  boxOfficeCents: 700,
  tableCents: 2500,
  currency: "ZAR",
}

const cents = (rands: unknown): number => Math.round(Number(rands) * 100) || 0

export async function getEventPublicPricing(): Promise<EventPublicPricing> {
  try {
    const db = getSupabaseServerClient()
    if (!db) return EVENT_PRICING_FALLBACK
    const [rateRes, plansRes, addonRes] = await Promise.all([
      db.from("event_billing_rates").select("ticket_fee, currency").is("tenant_id", null).eq("is_active", true).limit(1).maybeSingle(),
      db.from("product_plans").select("key, name, monthly_fee, included_units, per_unit_fee, included_staff, included_addons, sort_order").eq("module_key", "events").eq("is_active", true).order("sort_order", { ascending: true }),
      db.from("addon_billing_rates").select("module_key, monthly_fee").is("tenant_id", null).eq("is_active", true).in("module_key", ["box_office", "vvip"]),
    ])
    if (rateRes.error || !rateRes.data || plansRes.error || addonRes.error) return EVENT_PRICING_FALLBACK

    const addon = (key: string, fallback: number) => {
      const row = (addonRes.data ?? []).find((r: any) => r.module_key === key) as { monthly_fee: number | string } | undefined
      return row ? cents(row.monthly_fee) : fallback
    }
    const standard: EventPublicPlan = {
      key: "standard", name: "Standard", monthlyFeeCents: 0, includedTickets: 0, perTicketCents: cents((rateRes.data as any).ticket_fee), includedStaff: 0, includedAddons: [],
    }
    const paid: EventPublicPlan[] = (plansRes.data ?? []).map((p: any) => ({
      key: p.key as string,
      name: p.name as string,
      monthlyFeeCents: cents(p.monthly_fee),
      includedTickets: Number(p.included_units) || 0,
      perTicketCents: cents(p.per_unit_fee),
      includedStaff: Number(p.included_staff) || 0,
      includedAddons: (p.included_addons ?? []) as string[],
    }))
    return {
      plans: [standard, ...paid],
      boxOfficeCents: addon("box_office", EVENT_PRICING_FALLBACK.boxOfficeCents),
      tableCents: addon("vvip", EVENT_PRICING_FALLBACK.tableCents),
      currency: (rateRes.data as any).currency ?? "ZAR",
    }
  } catch {
    return EVENT_PRICING_FALLBACK
  }
}

export interface EventMonthEstimate {
  baseFeeCents: number
  ticketCents: number
  overageTickets: number
  boxOfficeCents: number
  tableCents: number
  totalCents: number
}

/** The same arithmetic as the Events invoice (generateEventInvoices): the monthly fee, plus extra tickets at the plan's
 *  rate, plus box-office tickets and tables at the add-on rates unless the plan gives that add-on away. Staff are billed
 *  separately and aren't included here. `boxOfficeTickets` is the part of `tickets` sold at the counter. */
export function estimateEventMonth(
  plan: EventPublicPlan,
  pricing: Pick<EventPublicPricing, "boxOfficeCents" | "tableCents">,
  tickets: number,
  boxOfficeTickets: number,
  tables: number,
): EventMonthEstimate {
  const overageTickets = Math.max(tickets - plan.includedTickets, 0)
  const ticketCents = overageTickets * plan.perTicketCents
  const boxOffice = plan.includedAddons.includes("box_office") ? 0 : Math.min(boxOfficeTickets, tickets) * pricing.boxOfficeCents
  const tableFee = plan.includedAddons.includes("vvip") ? 0 : tables * pricing.tableCents
  return { baseFeeCents: plan.monthlyFeeCents, ticketCents, overageTickets, boxOfficeCents: boxOffice, tableCents: tableFee, totalCents: plan.monthlyFeeCents + ticketCents + boxOffice + tableFee }
}

/** "R599", "R2.50": cents to a rand amount, whole rands without ".00". */
export function randsFromCents(c: number, currency = "ZAR"): string {
  const amount = c / 100
  const symbol = currency === "ZAR" ? "R" : `${currency} `
  return Number.isInteger(amount) ? `${symbol}${amount.toLocaleString("en-ZA")}`.replace(/\u00a0/g, " ") : `${symbol}${amount.toFixed(2)}`
}
