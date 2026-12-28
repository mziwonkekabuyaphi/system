"use server"

// Staff phone box office. Every action re-checks: paired phone, active staff member, "boxoffice" ticked,
// Staff Management, Events and Box office switched on, and (except unlocking) that the holder typed their
// own PIN and hasn't been idle. Selling only: refunds, price changes, complimentary tickets and close-out
// stay in admin. Prices and capacity are decided by the database (staff_box_office_sell).
import QRCode from "qrcode"
import { formatEventDate } from "@/app/admin/events/format"
import { addDaysKey, dateKeyInTz, startOfDayUtc } from "@/app/admin/tz"
import { loadDisplayContext } from "@/app/admin/admin-data"
import { coveredDays, DAY_COLUMNS, daysShort, mapDay, passesLeft, passOpen, sortDays } from "@/lib/services/event-days"
import { loadBoxOfficeSettings } from "@/lib/services/event-settings"
import { isOnSaleNow } from "@/lib/services/event-windows"
import { findStaffAccess } from "@/lib/staff-access"
import { isUnlocked, lockStaff, unlockStaff } from "@/lib/staff-unlock"
import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { findStaffShop } from "../data"
import type { Fail, MySale, PayMethod, Plain, Sold, Till, TillEvent, TillReply } from "./types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Scope = { db: ServerClient; tenantId: string; staffId: string }

const GENERIC: Fail = { ok: false, error: "Something went wrong. Please try again." }
const SIGNED_OUT: Fail = { ok: false, error: "You don't have the box office any more.", signedOut: true }
const LOCKED: Fail = { ok: false, error: "Locked. Enter your PIN to carry on.", locked: true }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v)
/** "Your sales" runs from this hour, so a night that passes midnight stays together. */
const DAY_STARTS = 6

/** Run `work` only for a phone that is allowed on the box office right now. */
async function atTill<T>(slug: string, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  try {
    const shop = await findStaffShop(String(slug))
    const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
    if (!shop || !staff || !staff.screens.includes("boxoffice")) return SIGNED_OUT
    return await work({ db: shop.db, tenantId: shop.tenantId, staffId: staff.staffId })
  } catch (error) {
    console.error("[staff-boxoffice] failed:", error)
    return GENERIC
  }
}

/** The same, and the PIN lock must be open. */
function unlocked<T>(slug: string, active: boolean, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  return atTill<T | Fail>(slug, async (s) => ((await isUnlocked(s.db, s.tenantId, s.staffId, active)) ? work(s) : LOCKED))
}

export async function unlockBoxOffice(slug: string, pin: string): Promise<Plain> {
  return atTill<Plain>(slug, async (s) => {
    const problem = await unlockStaff(s.db, s.tenantId, s.staffId, pin)
    return problem ? { ok: false, error: problem } : { ok: true }
  })
}

export async function lockBoxOffice(slug: string): Promise<Plain> {
  return atTill<Plain>(slug, async (s) => {
    await lockStaff(s.db, s.tenantId, s.staffId)
    return { ok: true }
  })
}

/** Events on sale, with what can really be sold today (the same rules as the admin till). */
async function onSale(s: Scope, timezone: string): Promise<TillEvent[]> {
  const { data, error } = await s.db
    .from("events")
    .select(
      "id,name,start_time,status," +
        "event_ticket_types(id,name,price,capacity,sold,entries_allowed,is_active,sort_order,sales_starts_at,sales_ends_at,all_days,event_ticket_type_days(day_id)),event_days(" +
        DAY_COLUMNS + ")",
    )
    .eq("tenant_id", s.tenantId)
    .eq("status", "active")
    .order("start_time", { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as any[]).map((e) => {
    const days = sortDays(((e.event_days ?? []) as Array<Record<string, unknown>>).map(mapDay))
    const tiers = [...((e.event_ticket_types ?? []) as any[])]
      .sort((a, b) => a.sort_order - b.sort_order || Number(a.price) - Number(b.price))
      .filter((t) => t.is_active && isOnSaleNow(t))
      .flatMap((t) => {
        let left = Math.max(Number(t.capacity) - Number(t.sold), 0)
        if (days.length) {
          const cover = { allDays: t.all_days !== false, dayIds: ((t.event_ticket_type_days ?? []) as Array<{ day_id: string }>).map((d) => d.day_id) }
          if (!coveredDays(days, cover).length || !passOpen(days, cover, false, 0)) return []
          left = passesLeft(days, cover, left)
        }
        return [{ id: String(t.id), name: String(t.name), price: Number(t.price), entries: Number(t.entries_allowed) || 1, left }]
      })
    return { id: String(e.id), name: String(e.name), when: days.length ? daysShort(days, timezone) : formatEventDate(e.start_time, timezone), tiers }
  })
}

/** What this person has sold since the day started, so they can hand over the right money. */
async function mySales(s: Scope, timezone: string): Promise<MySale[]> {
  const shifted = new Date(Date.now() - DAY_STARTS * 3_600_000)
  let key = dateKeyInTz(shifted, timezone)
  if (!key) key = addDaysKey(dateKeyInTz(new Date(), timezone), -1)
  const since = new Date(startOfDayUtc(key, timezone).getTime() + DAY_STARTS * 3_600_000).toISOString()

  const { data: actions, error } = await s.db
    .from("staff_device_actions")
    .select("reference")
    .eq("tenant_id", s.tenantId)
    .eq("staff_id", s.staffId)
    .eq("screen", "boxoffice")
    .gte("created_at", since)
    .limit(500)
  if (error) throw new Error(error.message)
  const ids = (actions ?? []).map((a) => String(a.reference).slice(5)).filter(isUuid)
  if (!ids.length) return []
  const { data: orders, error: orderError } = await s.db
    .from("event_orders")
    .select("id,ticket_type_id,quantity,total,refunded_total,payment_method,created_at")
    .eq("tenant_id", s.tenantId)
    .in("id", ids)
    .order("created_at", { ascending: false })
  if (orderError) throw new Error(orderError.message)
  const { data: types } = await s.db
    .from("event_ticket_types")
    .select("id,name")
    .eq("tenant_id", s.tenantId)
    .in("id", [...new Set((orders ?? []).map((o) => String(o.ticket_type_id)))])
  const names = new Map((types ?? []).map((t) => [String(t.id), String(t.name)]))
  return (orders ?? []).map((o) => ({
    orderId: String(o.id),
    label: `${o.quantity} × ${names.get(String(o.ticket_type_id)) ?? "Ticket"}`,
    total: Number(o.total),
    refunded: Number(o.refunded_total ?? 0),
    method: String(o.payment_method),
    at: new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(String(o.created_at))),
  }))
}

export async function loadTill(slug: string, active: boolean): Promise<TillReply> {
  return unlocked<TillReply>(slug, active === true, async (s) => {
    const { timezone } = await loadDisplayContext(s.db, s.tenantId)
    const [events, mine, settings, currency] = await Promise.all([
      onSale(s, timezone),
      mySales(s, timezone),
      loadBoxOfficeSettings(s.db, s.tenantId),
      s.db.from("tenant_settings").select("currency").eq("tenant_id", s.tenantId).maybeSingle(),
    ])
    const totals: Till["totals"] = { cash: 0, card: 0, eft: 0, refunded: 0 }
    for (const sale of mine) {
      if (sale.method === "cash" || sale.method === "card" || sale.method === "eft") totals[sale.method] += sale.total
      totals.refunded += sale.refunded
    }
    return { ok: true, till: { events, mine, totals, admit: settings.admitAtDoor, currency: currency.data?.currency || "ZAR" } }
  })
}

/** The tickets of one order, with a QR for each one that still has to get through the gate. */
async function slipsFor(s: Scope, orderId: string) {
  const { data, error } = await s.db
    .from("event_tickets")
    .select("ticket_number,status,qr_token,seat_label")
    .eq("order_id", orderId)
    .eq("tenant_id", s.tenantId)
    .in("status", ["issued", "used"])
    .order("ticket_number")
  if (error) throw new Error(error.message)
  return Promise.all(
    (data ?? []).map(async (t) => ({
      number: String(t.ticket_number),
      seat: (t.seat_label as string | null) ?? null,
      admitted: t.status === "used",
      qr: t.status === "issued" && t.qr_token ? await QRCode.toDataURL(String(t.qr_token), { errorCorrectionLevel: "M", margin: 2, width: 360 }) : null,
    })),
  )
}

export async function sellAtTill(
  slug: string,
  input: { eventId: string; ticketTypeId: string; quantity: number; paymentMethod: PayMethod; phone: string; key: string },
): Promise<Sold> {
  return unlocked<Sold>(slug, true, async (s) => {
    if (!isUuid(input?.eventId) || !isUuid(input?.ticketTypeId)) return { ok: false, error: "That ticket isn't available any more." }
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) return { ok: false, error: "Sell between 1 and 50 tickets at a time." }
    if (!["cash", "card", "eft"].includes(input.paymentMethod)) return { ok: false, error: "Choose how the customer is paying." }
    if (!isUuid(input.key)) return { ok: false, error: "Couldn't start the sale. Reload the page and try again." }
    const phone = typeof input.phone === "string" ? input.phone.replace(/[^\d+]/g, "").slice(0, 20) : ""
    const settings = await loadBoxOfficeSettings(s.db, s.tenantId)
    const { data, error } = await s.db.rpc("staff_box_office_sell", {
      p_tenant_id: s.tenantId,
      p_staff_id: s.staffId,
      p_event_id: input.eventId,
      p_ticket_type_id: input.ticketTypeId,
      p_quantity: input.quantity,
      p_payment_method: input.paymentMethod,
      p_customer_phone: phone || null,
      p_admit: settings.admitAtDoor,
      p_idempotency_key: `staff:${input.key}`,
    })
    if (error) {
      console.error("[staff-boxoffice] sale refused:", error.message)
      // Messages the database raises on purpose are written for people; anything technical is not shown.
      const m = error.message ?? ""
      const readable = m.length <= 160 && !/violates|duplicate key|syntax|relation |column |function |permission denied|row-level|schema cache/i.test(m)
      return { ok: false, error: readable && m ? m : "The sale didn't go through. Check your sales below before trying again." }
    }
    const order = data as { id?: string; total?: number; payment_method?: string } | null
    if (!order?.id) return { ok: false, error: "The sale didn't go through. Check your sales below before trying again." }
    // The sale is made: a failure to draw the tickets must not look like a failed sale.
    const slips = await slipsFor(s, order.id).catch(() => [])
    return { ok: true, orderId: order.id, total: Number(order.total), method: String(order.payment_method), slips }
  })
}

/** Show the tickets again, for the holder's own sales only. */
export async function showSale(slug: string, orderId: string): Promise<Sold> {
  return unlocked<Sold>(slug, true, async (s) => {
    const missing: Fail = { ok: false, error: "Sale not found." }
    if (!isUuid(orderId)) return missing
    const { data: mine } = await s.db
      .from("staff_device_actions")
      .select("reference")
      .eq("tenant_id", s.tenantId)
      .eq("staff_id", s.staffId)
      .eq("screen", "boxoffice")
      .eq("reference", `sale:${orderId}`)
      .limit(1)
    if (!mine?.length) return missing
    const { data: order } = await s.db.from("event_orders").select("total,payment_method").eq("id", orderId).eq("tenant_id", s.tenantId).maybeSingle()
    if (!order) return missing
    return { ok: true, orderId, total: Number(order.total), method: String(order.payment_method), slips: await slipsFor(s, orderId) }
  })
}
