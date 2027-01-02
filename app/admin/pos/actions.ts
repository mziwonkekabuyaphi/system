"use server"

// app/admin/pos/actions.ts
//
// The till. Same order of checks as the Orders actions: tenant from the session, POS module on,
// caller's permission, then the database. The browser sends ids, quantities and payment amounts only;
// create_pos_sale() reads the prices, checks the payments add up and takes the stock in one step.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"
import { getTenantPermissions, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { getEffectiveModules } from "@/lib/tenant/effective-modules"

import { completeBooking, markQueueEntryDone } from "../actions"
import { loadDisplayContext } from "../admin-data"
import { addDaysKey, dateKeyInTz, startOfDayUtc } from "../tz"
import type { ActionResult, CashUp, PaymentPart, SaleLineInput, TillData, TillReport, Visit, VisitRef } from "./types"

const OPERATE = ["orders.operate", "orders.manage"] as PermissionKey[]
// Voiding hands money back, so it is not for everyone who can sell.
const VOID = ["orders.manage"] as PermissionKey[]

const SALE_COLUMNS = "id, sale_number, total, paid_online, created_at, voided_at, void_reason, pos_sale_lines(kind, name, quantity), pos_sale_payments(method, amount)"

function toSale(s: any) {
  return {
    id: s.id,
    number: s.sale_number,
    total: Number(s.total),
    paidOnline: Number(s.paid_online ?? 0),
    createdAt: s.created_at,
    voidReason: s.voided_at ? (s.void_reason ?? "") : null,
    hasProducts: (s.pos_sale_lines ?? []).some((l: any) => l.kind === "product"),
    summary: (s.pos_sale_lines ?? []).map((l: any) => `${l.quantity} x ${l.name}`).join(", "),
    payments: (s.pos_sale_payments ?? []).map((p: any) => ({ method: p.method, amount: Number(p.amount) })),
  }
}

async function guard(anyOf = OPERATE) {
  const { tenantId, userId } = await requireTenantMember()
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "The server isn't configured." } as const
  if (!(await getEffectiveModules(tenantId)).on("pos")) return { error: "Point of sale isn't switched on for this shop." } as const
  const { granted } = await getTenantPermissions(anyOf)
  if (!anyOf.some((k) => granted.has(k))) return { error: "You don't have permission to do that." } as const
  return { supabase, tenantId, userId } as const
}

export async function getTillData(): Promise<ActionResult<TillData>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }
  const { supabase, tenantId } = c

  const [services, products, sales] = await Promise.all([
    supabase.from("services").select("id, name, price").eq("tenant_id", tenantId).eq("active", true).order("name"),
    supabase
      .from("products")
      .select("id, name, price, track_inventory, stock_quantity")
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .eq("is_available", true)
      .order("name"),
    supabase
      .from("pos_sales")
      .select(SALE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
  ])
  const failed = services.error ?? products.error ?? sales.error
  if (failed) {
    console.error("[pos] load failed", failed)
    return { ok: false, error: "Couldn't load the till. Try again." }
  }

  return {
    ok: true,
    data: {
      items: [
        ...(services.data ?? []).map((s: any) => ({ kind: "service" as const, id: s.id, name: s.name, price: Number(s.price), stock: null })),
        ...(products.data ?? []).map((p: any) => ({
          kind: "product" as const,
          id: p.id,
          name: p.name,
          price: Number(p.price),
          stock: p.track_inventory && p.stock_quantity != null ? Number(p.stock_quantity) : null,
        })),
      ],
      recent: (sales.data ?? []).map(toSale),
    },
  }
}

export async function createSale(input: {
  clientRef: string
  lines: SaleLineInput[]
  payments: PaymentPart[]
  expectedTotal: number
  visit?: VisitRef | null
  /** Also mark the booking / queue ticket as done. */
  finishVisit?: boolean
}): Promise<ActionResult<{ saleNumber: number; repeat: boolean; visitLeftOpen: boolean }>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }

  const { data, error } = await c.supabase.rpc("create_pos_sale", {
    p_tenant: c.tenantId,
    p_user: c.userId,
    p_client_ref: input.clientRef,
    p_lines: input.lines.map(({ kind, id, quantity }) => ({ kind, id, quantity })),
    p_payments: input.payments.map(({ method, amount }) => ({ method, amount })),
    p_expected_total: input.expectedTotal,
    p_booking: input.visit?.kind === "booking" ? input.visit.id : null,
    p_queue_entry: input.visit?.kind === "queue" ? input.visit.id : null,
  })
  if (error || !data) {
    console.error("[pos] create_pos_sale failed", error)
    return { ok: false, error: "The sale wasn't confirmed. Press Complete sale again: it won't be recorded twice." }
  }

  const r = data as {
    outcome: string; sale_number?: number; repeat?: boolean; name?: string; stock?: number
    booking_id?: string | null; queue_entry_id?: string | null
  }
  switch (r.outcome) {
    case "ok": {
      // The money is recorded. Finishing the visit goes through the same actions as the Done and
      // Complete buttons (activity log, auto call next); if one fails, the sale still stands.
      let visitLeftOpen = false
      if (input.visit && input.finishVisit) {
        const { supabase, tenantId } = c
        if (r.queue_entry_id) {
          const { data: e } = await supabase.from("queue_entries").select("status").eq("tenant_id", tenantId).eq("id", r.queue_entry_id).maybeSingle()
          if (e?.status === "called" && !(await markQueueEntryDone(r.queue_entry_id)).ok) visitLeftOpen = true
        }
        if (r.booking_id) {
          const { data: b } = await supabase.from("bookings").select("status").eq("tenant_id", tenantId).eq("id", r.booking_id).maybeSingle()
          if (b?.status === "confirmed" && !(await completeBooking(r.booking_id)).ok) visitLeftOpen = true
        }
      }
      return { ok: true, data: { saleNumber: Number(r.sale_number), repeat: !!r.repeat, visitLeftOpen } }
    }
    case "already_paid":
      return { ok: false, error: `This visit is already paid (sale #${r.sale_number}).` }
    case "visit_not_payable":
      return { ok: false, error: "This visit can't be paid any more. It may have been cancelled or removed." }
    case "low_stock":
      return { ok: false, error: `Only ${r.stock} of ${r.name} left. Lower the quantity, or count it under Stock take.` }
    case "item_unavailable":
      return { ok: false, error: `${r.name ?? "An item"} is no longer for sale. Remove it and try again.` }
    case "price_changed":
      return { ok: false, error: "A price has changed. Check the new total and take payment again." }
    case "payment_mismatch":
      return { ok: false, error: "The payments don't add up to the total." }
    case "not_enabled":
      return { ok: false, error: "Point of sale isn't switched on for this shop." }
    default:
      return { ok: false, error: "That sale couldn't be saved. Check the quantities and amounts." }
  }
}

export async function voidSale(input: { saleId: string; reason: string; restock: boolean }): Promise<ActionResult<{ saleNumber: number }>> {
  const c = await guard(VOID)
  if ("error" in c) return { ok: false, error: c.error! }

  const { data, error } = await c.supabase.rpc("void_pos_sale", {
    p_tenant: c.tenantId,
    p_user: c.userId,
    p_sale: input.saleId,
    p_reason: input.reason,
    p_restock: input.restock,
  })
  if (error || !data) {
    console.error("[pos] void_pos_sale failed", error)
    return { ok: false, error: "Couldn't void that sale. Try again." }
  }

  const r = data as { outcome: string; sale_number?: number }
  switch (r.outcome) {
    case "ok":
    case "already_voided":
      return { ok: true, data: { saleNumber: Number(r.sale_number) } }
    case "reason_required":
      return { ok: false, error: "Give a reason of 3 to 200 characters." }
    case "not_found":
      return { ok: false, error: "That sale wasn't found." }
    default:
      return { ok: false, error: "Point of sale isn't switched on for this shop." }
  }
}

/** What the till needs to take payment for one booking or queue ticket. */
export async function getVisit(ref: VisitRef): Promise<ActionResult<Visit>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }
  const { supabase, tenantId } = c
  const fail = { ok: false as const, error: "Couldn't load that visit. Try again." }

  let bookingId: string | null = ref.kind === "booking" ? ref.id : null
  let entry: any = null
  if (ref.kind === "queue") {
    const res = await supabase
      .from("queue_entries")
      .select("booking_id, service_id, tenant_customers(full_name, phone), queue_entry_services(service_id, position)")
      .eq("tenant_id", tenantId).eq("id", ref.id).maybeSingle()
    if (res.error || !res.data) return fail
    entry = res.data
    bookingId = entry.booking_id
  }

  let booking: any = null
  if (bookingId) {
    const res = await supabase
      .from("bookings")
      .select("service_id, tenant_customers(full_name, phone), booking_services(service_id, position)")
      .eq("tenant_id", tenantId).eq("id", bookingId).maybeSingle()
    if (res.error || !res.data) return fail
    booking = res.data
  }

  const source = booking ?? entry
  const linked: { service_id: string; position: number }[] = source.booking_services ?? source.queue_entry_services ?? []
  const serviceIds = linked.length
    ? [...linked].sort((a, b) => a.position - b.position).map((l) => l.service_id)
    : source.service_id ? [source.service_id] : []

  const [names, online, sales] = await Promise.all([
    supabase.from("services").select("id, name, active").eq("tenant_id", tenantId).in("id", serviceIds),
    bookingId
      ? supabase.from("tenant_payments").select("amount").eq("tenant_id", tenantId)
          .eq("purpose", "booking_payment").eq("purpose_id", bookingId).eq("status", "succeeded")
      : Promise.resolve({ data: [] as { amount: number }[], error: null }),
    supabase.from("pos_sales").select("sale_number").eq("tenant_id", tenantId).is("voided_at", null)
      .eq(bookingId ? "booking_id" : "queue_entry_id", bookingId ?? ref.id).limit(1),
  ])
  if (names.error || online.error || sales.error) return fail

  const customer = source.tenant_customers
  return {
    ok: true,
    data: {
      ref,
      customer: customer?.full_name || customer?.phone || "Walk-in",
      serviceIds,
      unavailable: (names.data ?? []).filter((s: any) => !s.active).map((s: any) => s.name as string),
      paidOnline: (online.data ?? []).reduce((sum, p: any) => sum + Number(p.amount), 0),
      paidSaleNumber: sales.data?.[0]?.sale_number ?? null,
    },
  }
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** One day's till: figures, the saved count (if any) and every sale, so older ones can be voided. */
export async function getCashUp(day: string | null): Promise<ActionResult<CashUp>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }
  const { supabase, tenantId } = c
  const { timezone } = await loadDisplayContext(supabase, tenantId)
  const today = dateKeyInTz(new Date(), timezone)
  const date = day && DAY_RE.test(day) && day <= today ? day : today

  const [report, saved, sales] = await Promise.all([
    supabase.rpc("pos_report", { p_tenant: tenantId, p_start: date, p_end: addDaysKey(date, 1), p_tz: timezone }),
    supabase.from("pos_cash_ups").select("opening_float, counted_cash, expected_cash, note, closed_at")
      .eq("tenant_id", tenantId).eq("day", date).maybeSingle(),
    supabase.from("pos_sales").select(SALE_COLUMNS).eq("tenant_id", tenantId)
      .gte("created_at", startOfDayUtc(date, timezone).toISOString())
      .lt("created_at", startOfDayUtc(addDaysKey(date, 1), timezone).toISOString())
      .order("created_at", { ascending: false })
      .limit(500),
  ])
  if (report.error || saved.error || sales.error) {
    console.error("[pos] cash-up load failed", report.error ?? saved.error ?? sales.error)
    return { ok: false, error: "Couldn't load the cash-up. Try again." }
  }

  const s = saved.data
  return {
    ok: true,
    data: {
      day: date,
      today,
      report: report.data as TillReport,
      saved: s
        ? { openingFloat: Number(s.opening_float), countedCash: Number(s.counted_cash), expectedCash: Number(s.expected_cash), note: s.note, closedAt: s.closed_at }
        : null,
      sales: (sales.data ?? []).map(toSale),
    },
  }
}

export async function closeDay(input: {
  day: string
  openingFloat: number
  countedCash: number
  note: string
  redo: boolean
}): Promise<ActionResult<null>> {
  // Counting again over a saved count is for the owner only, like voiding.
  const c = await guard(input.redo ? VOID : OPERATE)
  if ("error" in c) return { ok: false, error: c.error! }
  if (!DAY_RE.test(input.day)) return { ok: false, error: "Choose a day." }
  const { timezone } = await loadDisplayContext(c.supabase, c.tenantId)

  const { data, error } = await c.supabase.rpc("pos_close_day", {
    p_tenant: c.tenantId,
    p_user: c.userId,
    p_day: input.day,
    p_tz: timezone,
    p_float: input.openingFloat,
    p_counted: input.countedCash,
    p_note: input.note,
    p_redo: input.redo,
  })
  const outcome = (data as { outcome?: string } | null)?.outcome
  if (error || !outcome) {
    console.error("[pos] pos_close_day failed", error)
    return { ok: false, error: "Couldn't save the cash-up. Try again." }
  }
  if (outcome === "ok") return { ok: true, data: null }
  if (outcome === "already_closed") return { ok: false, error: "This day has already been closed." }
  return { ok: false, error: "Check the day and the amounts." }
}
