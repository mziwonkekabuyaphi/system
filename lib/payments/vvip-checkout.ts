// lib/payments/vvip-checkout.ts
/**
 * Buying a VVIP table on WhatsApp: list what is on sale, quote, pay from the Passport, or pay by card on the
 * SHOP'S OWN card provider (same shape as event-checkout.ts, which does this for tickets).
 *
 * Passport / free: one database call (vvip_purchase_table_whatsapp). The debit, the table and the opening tab
 *                  credit are one transaction there.
 * Card:            we only START a checkout here. The booking is made by the signed webhook after the payment is
 *                  verified (vvip_fulfil_card_booking_whatsapp, called from settle.ts), never from this file.
 *
 * Everything the customer is shown (price, tab credit, tables left) comes from the database's own answer.
 * The database functions are service-role only (supabase/migrations/20261126140000_vvip_whatsapp_purchase.sql).
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { loadTableNames, type TableNames } from "@/lib/services/event-settings"
import { cardFailureMessage, getCardOption, startCardPayment } from "./card"

/** Database messages that are written for customers; anything else becomes a generic apology. */
const FRIENDLY_DB_MESSAGE = /payment terms|Nothing left to pay|Booking not found|No tables left|already booked|Table not found|n't on sale|has ended|Passport|balance|Customer not found|not enabled|Package not found|Event not found/i
const GENERIC = "I couldn't complete that. Please try again in a moment."

function friendly(message: string | undefined): string {
  return message && FRIENDLY_DB_MESSAGE.test(message) ? message : GENERIC
}

// ----------------------------------------------------------------------------
// What is on sale
// ----------------------------------------------------------------------------

export interface TablePackage {
  packageId: string
  eventId: string
  eventName: string
  eventLocation: string | null
  eventStart: string
  name: string
  description: string | null
  price: number
  tabCredit: number
  seatsPerTable: number
  benefits: string[]
  tablesLeft: number
  /** The tenant's own words for a table (Event settings > Tables). */
  names: TableNames
}

/**
 * Active packages of events that are on sale, soonest event first, only those with a table left.
 * Never throws: tables are an extra on top of tickets, so a problem here must not break the events list.
 * Returns [] when the shop has VVIP (or Events) switched off, the database says so itself.
 */
export async function loadTablePackages(supabase: SupabaseClient, tenantId: string): Promise<TablePackage[]> {
  try {
    const { data, error } = await supabase.rpc("vvip_packages_whatsapp", { p_tenant_id: tenantId })
    if (error) {
      console.error("[vvip-checkout] could not read packages", { tenantId, error: error.message })
      return []
    }
    const names = await loadTableNames(supabase, tenantId)
    return ((data ?? []) as Record<string, unknown>[])
      .map((r) => ({
        names,
        packageId: r.package_id as string,
        eventId: r.event_id as string,
        eventName: r.event_name as string,
        eventLocation: (r.event_location as string | null) ?? null,
        eventStart: r.event_start as string,
        name: r.package_name as string,
        description: (r.description as string | null) ?? null,
        price: Number(r.price) || 0,
        tabCredit: Number(r.tab_credit) || 0,
        seatsPerTable: Number(r.seats_per_table) || 0,
        benefits: Array.isArray(r.benefits) ? (r.benefits as string[]) : [],
        tablesLeft: Number(r.tables_left) || 0,
      }))
      .filter((p) => p.tablesLeft > 0)
  } catch (error) {
    console.error("[vvip-checkout] packages lookup failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
    return []
  }
}

/** A table nobody holds right now, for the "pick your table" step. */
export interface FreeTable {
  tableId: string
  label: string
}

/** Free tables of one package in the order the shop set them up. [] on any problem (the caller then falls back to "next free table"). */
export async function loadFreeTables(supabase: SupabaseClient, tenantId: string, packageId: string): Promise<FreeTable[]> {
  try {
    const { data, error } = await supabase.rpc("vvip_free_tables_whatsapp", { p_tenant_id: tenantId, p_package_id: packageId })
    if (error) {
      console.error("[vvip-checkout] could not read free tables", { tenantId, error: error.message })
      return []
    }
    return ((data ?? []) as Array<{ table_id: string; label: string }>).map((r) => ({ tableId: r.table_id, label: r.label }))
  } catch (error) {
    console.error("[vvip-checkout] free tables lookup failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
    return []
  }
}

// ----------------------------------------------------------------------------
// Deposit terms (only when the shop switched deposits on and the event is far enough away)
// ----------------------------------------------------------------------------

export interface DepositPlan {
  /** Paid now. */
  deposit: number
  /** Deadline for the rest (ISO), or null = pay at the venue. */
  dueAt: string | null
}

/** null = no deposit applies: the customer pays the full price. Never throws. */
export async function loadDepositPlan(supabase: SupabaseClient, tenantId: string, packageId: string): Promise<DepositPlan | null> {
  try {
    const { data, error } = await supabase.rpc("vvip_deposit_plan_whatsapp", { p_tenant_id: tenantId, p_package_id: packageId }).maybeSingle()
    if (error || !data) return null
    const r = data as { deposit: number | string | null; due_at: string | null }
    const deposit = Number(r.deposit)
    return Number.isFinite(deposit) && deposit > 0 ? { deposit, dueAt: r.due_at ?? null } : null
  } catch {
    return null
  }
}

// ----------------------------------------------------------------------------
// Quote
// ----------------------------------------------------------------------------

export interface TableQuote {
  packageId: string
  packageName: string
  eventId: string
  eventName: string
  eventStart: string
  price: number
  tabCredit: number
  seatsPerTable: number
  tablesLeft: number
}

export type TableQuoteResult = { ok: true; quote: TableQuote } | { ok: false; message: string }

export async function quoteTablePurchase(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string,
  packageId: string,
): Promise<TableQuoteResult> {
  const { data, error } = await supabase
    .rpc("vvip_quote_whatsapp", { p_tenant_id: tenantId, p_customer_id: customerId, p_package_id: packageId })
    .maybeSingle()
  if (error || !data) return { ok: false, message: friendly(error?.message) }
  const r = data as Record<string, unknown>
  return {
    ok: true,
    quote: {
      packageId: r.package_id as string,
      packageName: r.package_name as string,
      eventId: r.event_id as string,
      eventName: r.event_name as string,
      eventStart: r.event_start as string,
      price: Number(r.price) || 0,
      tabCredit: Number(r.tab_credit) || 0,
      seatsPerTable: Number(r.seats_per_table) || 0,
      tablesLeft: Number(r.tables_left) || 0,
    },
  }
}

// ----------------------------------------------------------------------------
// Pay from the Passport (or a free package)
// ----------------------------------------------------------------------------

export type TablePurchaseResult = { ok: true; bookingId: string } | { ok: false; message: string }

export async function buyTableWithPassport(args: {
  supabase: SupabaseClient
  tenantId: string
  customerId: string
  packageId: string
  /** The table the customer picked. Omit/null = the next free table of the package. */
  tableId?: string | null
  /** Generated once per confirmation screen: a double tap returns the same booking instead of taking a second table. */
  idempotencyKey: string
  /** Pay the deposit only (the database re-checks that a deposit still applies). */
  deposit?: boolean
}): Promise<TablePurchaseResult> {
  const { data, error } = await args.supabase.rpc("vvip_purchase_table_whatsapp", {
    p_tenant_id: args.tenantId,
    p_customer_id: args.customerId,
    p_package_id: args.packageId,
    p_idempotency_key: args.idempotencyKey,
    p_table_id: args.tableId ?? null,
    p_deposit: args.deposit === true,
  })
  const row = Array.isArray(data) ? data[0] : data
  if (error || !row) {
    console.error("[vvip-checkout] passport purchase failed", { tenantId: args.tenantId, error: error?.message })
    return { ok: false, message: friendly(error?.message) }
  }
  return { ok: true, bookingId: (row as { id: string }).id }
}

// ----------------------------------------------------------------------------
// Pay by card: start a checkout on the shop's own provider (the table is booked later, by the webhook)
// ----------------------------------------------------------------------------

export type StartTableCardResult = { ok: true; url: string; mode: "test" | "live" } | { ok: false; message: string }

export async function startTableCardCheckout(args: {
  supabase: SupabaseClient
  tenantId: string
  customerId: string
  quote: TableQuote
  /** The table the customer picked, kept with the payment. If it is taken before the payment clears they get the next free one. */
  tableId?: string | null
  /** Charge only this deposit now. The webhook books the table and checks the amount against the live terms. */
  deposit?: DepositPlan | null
}): Promise<StartTableCardResult> {
  const { supabase, tenantId, customerId, quote } = args
  const charge = args.deposit ? args.deposit.deposit : quote.price

  const option = await getCardOption(supabase, tenantId)
  if (!option) return { ok: false, message: "Card payment isn't set up for this shop yet." }
  if (charge < option.minAmount) return { ok: false, message: `Card payments start at R${option.minAmount}.` }

  // The attempt is recorded BEFORE the provider is asked, with everything needed to book the table later.
  const attempt = await startCardPayment({
    supabase,
    tenantId,
    option,
    purpose: "vvip_booking",
    amount: charge,
    description: `${quote.packageName} table${args.deposit ? " deposit" : ""}, ${quote.eventName}`,
    recordMetadata: {
      customer_id: customerId,
      package_id: quote.packageId,
      event_id: quote.eventId,
      ...(args.tableId ? { table_id: args.tableId } : {}),
      ...(args.deposit ? { deposit: true } : {}),
    },
    idempotencyPrefix: "vvip",
  })
  if (!attempt.ok) {
    return { ok: false, message: attempt.stage === "record" ? GENERIC : cardFailureMessage(attempt.error, GENERIC) }
  }
  return { ok: true, url: attempt.url, mode: attempt.mode }
}

// ----------------------------------------------------------------------------
// Paying the balance of a table that was booked with a deposit
// ----------------------------------------------------------------------------

export interface OwedTable {
  bookingId: string
  reference: string
  packageName: string
  tableLabel: string | null
  eventName: string
  eventStart: string
  balanceDue: number
  dueAt: string | null
}

/** The customer's live tables that still owe a balance, soonest event first. Never throws; [] on any problem. */
export async function loadOwedTables(supabase: SupabaseClient, tenantId: string, customerId: string): Promise<OwedTable[]> {
  try {
    const { data, error } = await supabase
      .from("vvip_bookings")
      .select("id, reference, package_id, table_id, balance_due, balance_due_at")
      .eq("tenant_id", tenantId)
      .eq("customer_id", customerId)
      .in("status", ["confirmed", "checked_in"])
      .gt("balance_due", 0)
      .order("created_at", { ascending: false })
      .limit(10)
    if (error || !data || data.length === 0) return []
    const rows = data as Array<{ id: string; reference: string; package_id: string; table_id: string | null; balance_due: number | string; balance_due_at: string | null }>
    const { data: pkgs } = await supabase.from("vvip_packages").select("id, name, event_id").eq("tenant_id", tenantId).in("id", [...new Set(rows.map((r) => r.package_id))])
    const pkgById = new Map(((pkgs ?? []) as Array<{ id: string; name: string; event_id: string }>).map((p) => [p.id, p]))
    const { data: evs } = await supabase.from("events").select("id, name, start_time").eq("tenant_id", tenantId).in("id", [...new Set([...pkgById.values()].map((p) => p.event_id))])
    const evById = new Map(((evs ?? []) as Array<{ id: string; name: string; start_time: string }>).map((e) => [e.id, e]))
    const tableIds = rows.map((r) => r.table_id).filter((v): v is string => Boolean(v))
    const { data: tbls } = tableIds.length ? await supabase.from("vvip_tables").select("id, label").eq("tenant_id", tenantId).in("id", tableIds) : { data: [] }
    const labelById = new Map(((tbls ?? []) as Array<{ id: string; label: string }>).map((t) => [t.id, t.label]))
    const now = Date.now()
    return rows
      .map((r): OwedTable | null => {
        const pkg = pkgById.get(r.package_id)
        const ev = pkg ? evById.get(pkg.event_id) : undefined
        if (!pkg || !ev || Date.parse(ev.start_time) + 12 * 3_600_000 < now) return null
        return {
          bookingId: r.id,
          reference: r.reference,
          packageName: pkg.name,
          tableLabel: r.table_id ? labelById.get(r.table_id) ?? null : null,
          eventName: ev.name,
          eventStart: ev.start_time,
          balanceDue: Number(r.balance_due) || 0,
          dueAt: r.balance_due_at,
        }
      })
      .filter((v): v is OwedTable => v !== null)
      .sort((a, b) => Date.parse(a.eventStart) - Date.parse(b.eventStart))
  } catch (error) {
    console.error("[vvip-checkout] owed tables lookup failed", { tenantId, error: error instanceof Error ? error.message : String(error) })
    return []
  }
}

export async function payBalanceWithPassport(args: { supabase: SupabaseClient; tenantId: string; customerId: string; bookingId: string }): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await args.supabase.rpc("vvip_pay_balance_whatsapp", { p_tenant_id: args.tenantId, p_customer_id: args.customerId, p_booking_id: args.bookingId })
  if (error) {
    console.error("[vvip-checkout] balance passport payment failed", { tenantId: args.tenantId, error: error.message })
    return { ok: false, message: friendly(error.message) }
  }
  return { ok: true }
}

/** Starts a card checkout for the balance. The webhook applies it (vvip_fulfil_card_balance_whatsapp). */
export async function startBalanceCardCheckout(args: { supabase: SupabaseClient; tenantId: string; customerId: string; owed: OwedTable }): Promise<StartTableCardResult> {
  const { supabase, tenantId, customerId, owed } = args
  const option = await getCardOption(supabase, tenantId)
  if (!option) return { ok: false, message: "Card payment isn't set up for this shop yet." }
  if (owed.balanceDue < option.minAmount) return { ok: false, message: `Card payments start at R${option.minAmount}.` }
  const attempt = await startCardPayment({
    supabase,
    tenantId,
    option,
    purpose: "vvip_balance",
    amount: owed.balanceDue,
    description: `${owed.packageName} table balance, ${owed.eventName}`,
    recordMetadata: { customer_id: customerId, booking_id: owed.bookingId },
    idempotencyPrefix: "vvip",
  })
  if (!attempt.ok) return { ok: false, message: attempt.stage === "record" ? GENERIC : cardFailureMessage(attempt.error, GENERIC) }
  return { ok: true, url: attempt.url, mode: attempt.mode }
}
