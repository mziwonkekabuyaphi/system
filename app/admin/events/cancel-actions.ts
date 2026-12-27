// app/admin/events/cancel-actions.ts
"use server"

/**
 * Cancel an event properly: stop sales, refund unused tickets and unseated tables, tell the holders.
 * Money moves only through the database functions (event_cancel_ticket, vvip_cancel_booking), on the
 * signed-in user's own session. Passport payments are credited back; cash/card/EFT are recorded as
 * refunds the shop must pay by hand. Works in batches and is safe to run again.
 */

import { daysShort, loadEventDays } from "@/lib/services/event-days"
import { createSessionClient } from "@/lib/supabase/session-server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { getTenantDisplayName } from "@/lib/whatsapp/ticket-image"
import { eventRecipients, eventWhen, loadEventMessageSettings, queueEventMessages, sendQueuedEventMessages } from "@/lib/services/event-messages"

export interface ManualRefund {
  name: string | null
  phone: string | null
  amount: number
  method: string
}

export interface CancelSummary {
  status: string
  unusedTickets: number
  usedTickets: number
  tables: number
  /** Table bookings the database won't cancel (seated, or the tab has activity). */
  tablesBlocked: string[]
  passportTotal: number
  manualRefunds: ManualRefund[]
  unsentPhones: string[]
}

export interface CancelBatch {
  ticketsDone: number
  tablesDone: number
  failures: Array<{ id: string; message: string }>
  messagesSent: number
  remaining: number
}

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GENERIC = "Something went wrong. Please try again."

async function scope(eventId: string) {
  const check = await requireTenantPermission("events.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const tenantId = check.member.tenantId
  const db = getSupabaseServerClient()
  if (!db) return { ok: false as const, error: "Supabase isn't configured." }
  if (!(await isModuleEnabled(tenantId, "events"))) return { ok: false as const, error: "Events isn't switched on for your business." }
  if (!UUID_RE.test(eventId)) return { ok: false as const, error: "Event not found." }
  const { data: event } = await db.from("events").select("id, name, status, start_time").eq("tenant_id", tenantId).eq("id", eventId).maybeSingle()
  if (!event) return { ok: false as const, error: "Event not found." }
  return { ok: true as const, db, tenantId, event }
}

type Db = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Row = Record<string, unknown>

async function readAll(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    const batch = (data ?? []) as Row[]
    rows.push(...batch)
    if (batch.length < 1000) return rows
  }
}

async function eventRows(db: Db, tenantId: string, eventId: string) {
  const tickets = await readAll((a, b) =>
    db.from("event_tickets").select("id, order_id, customer_id, customer_phone, status, entries_used, price_paid, refund_method").eq("tenant_id", tenantId).eq("event_id", eventId).order("id").range(a, b),
  )
  const orders = await readAll((a, b) => db.from("event_orders").select("id, payment_method").eq("tenant_id", tenantId).eq("event_id", eventId).order("id").range(a, b))
  const packages = await readAll((a, b) => db.from("vvip_packages").select("id").eq("tenant_id", tenantId).eq("event_id", eventId).order("id").range(a, b))
  const bookings = packages.length
    ? await readAll((a, b) =>
        db.from("vvip_bookings").select("id, reference, customer_id, status, price_paid, payment_method, refunded_amount, refund_method, refunded_manual").eq("tenant_id", tenantId).in("package_id", packages.map((p) => p.id as string)).order("id").range(a, b),
      )
    : []
  const tabbed = new Set<string>()
  for (let i = 0; i < bookings.length; i += 200) {
    const ids = bookings.slice(i, i + 200).map((r) => r.id as string)
    const ledger = await readAll((a, b) => db.from("vvip_tab_ledger").select("booking_id").eq("tenant_id", tenantId).in("booking_id", ids).neq("entry_type", "opening").order("id").range(a, b))
    for (const l of ledger) tabbed.add(l.booking_id as string)
  }
  // How much of each open table was paid from a Passport (the part that goes back automatically).
  const walletPaid = new Map<string, number>()
  const openIds = bookings.filter((r) => ["confirmed", "checked_in"].includes(r.status as string) && !tabbed.has(r.id as string)).map((r) => r.id as string)
  for (let i = 0; i < openIds.length; i += 200) {
    const paid = await readAll((a, b) => db.from("vvip_booking_payments").select("id, booking_id, amount").eq("tenant_id", tenantId).eq("method", "wallet").in("booking_id", openIds.slice(i, i + 200)).order("id").range(a, b))
    for (const p of paid) walletPaid.set(p.booking_id as string, (walletPaid.get(p.booking_id as string) ?? 0) + Number(p.amount))
  }
  const unused = tickets.filter((t) => t.status === "issued" && Number(t.entries_used) === 0)
  const open = bookings.filter((r) => (r.status === "confirmed" || r.status === "checked_in") && !tabbed.has(r.id as string))
  const blocked = bookings.filter((r) => r.status === "seated" || (["confirmed", "checked_in"].includes(r.status as string) && tabbed.has(r.id as string)))
  return { tickets, orders, bookings, unused, open, blocked, walletPaid }
}

export async function loadCancelSummary(eventId: string): Promise<Result<CancelSummary>> {
  try {
    const s = await scope(eventId)
    if (!s.ok) return s
    const { db, tenantId } = s
    const r = await eventRows(db, tenantId, eventId)
    const method = new Map(r.orders.map((o) => [o.id as string, o.payment_method as string]))

    let passportTotal = 0
    for (const t of r.unused) if (method.get(t.order_id as string) === "wallet") passportTotal += Number(t.price_paid)
    for (const b of r.open) passportTotal += Math.min(r.walletPaid.get(b.id as string) ?? 0, Number(b.price_paid))

    // What has been recorded as "refund by hand", grouped per person and method.
    const manual = [
      ...r.tickets.filter((t) => t.refund_method === "manual" && Number(t.price_paid) > 0).map((t) => ({ customerId: t.customer_id as string | null, phone: t.customer_phone as string | null, amount: Number(t.price_paid), method: method.get(t.order_id as string) ?? "" })),
      ...r.bookings.filter((b) => Number(b.refunded_manual) > 0).map((b) => ({ customerId: b.customer_id as string | null, phone: null, amount: Number(b.refunded_manual), method: b.payment_method as string })),
    ]
    const ids = [...new Set(manual.map((m) => m.customerId).filter((v): v is string => !!v))]
    const people = new Map<string, { full_name: string | null; phone: string | null }>()
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db.from("tenant_customers").select("id, full_name, phone").eq("tenant_id", tenantId).in("id", ids.slice(i, i + 200))
      for (const c of data ?? []) people.set(c.id, c)
    }
    const grouped = new Map<string, ManualRefund>()
    for (const m of manual) {
      const person = m.customerId ? people.get(m.customerId) : undefined
      const phone = person?.phone ?? m.phone
      const key = `${m.customerId ?? phone ?? "walk-in"}|${m.method}`
      const row = grouped.get(key) ?? { name: person?.full_name ?? null, phone, amount: 0, method: m.method }
      row.amount += m.amount
      grouped.set(key, row)
    }

    const { data: unsent } = await db.from("event_messages").select("phone").eq("tenant_id", tenantId).eq("event_id", eventId).eq("kind", "cancelled").neq("status", "sent")

    return {
      ok: true,
      data: {
        status: s.event.status,
        unusedTickets: r.unused.length,
        usedTickets: r.tickets.filter((t) => t.status === "used" || (t.status === "issued" && Number(t.entries_used) > 0)).length,
        tables: r.open.length,
        tablesBlocked: r.blocked.map((b) => String(b.reference)),
        passportTotal,
        manualRefunds: [...grouped.values()],
        unsentPhones: (unsent ?? []).map((u) => u.phone),
      },
    }
  } catch (err) {
    console.error("[events] cancel summary failed", err)
    return { ok: false, error: GENERIC }
  }
}

/** One batch. The caller repeats while `remaining` > 0, passing back the ids that failed so they aren't retried in a loop. */
export async function cancelEventBatch(eventId: string, notify: boolean, skip: string[]): Promise<Result<CancelBatch>> {
  try {
    const s = await scope(eventId)
    if (!s.ok) return s
    const { db, tenantId, event } = s
    const deadline = Date.now() + 8_000
    const skipped = new Set(skip)

    const before = await eventRows(db, tenantId, eventId)
    if (before.unused.length > 0 && !(await requireTenantPermission("tickets.manage")).ok) return { ok: false, error: "You also need permission to cancel tickets." }
    if (before.open.length > 0 && !(await requireTenantPermission("vvip.manage")).ok) return { ok: false, error: "You also need permission to manage table bookings." }

    const session = await createSessionClient()
    // Queue the notices BEFORE refunding: afterwards nobody "holds" a ticket any more.
    if (notify) await queueEventMessages(db, tenantId, eventId, "cancelled", await eventRecipients(db, tenantId, eventId))
    if (event.status !== "cancelled") {
      const { error } = await session.from("events").update({ status: "cancelled" }).eq("id", eventId).eq("tenant_id", tenantId)
      if (error) return { ok: false, error: GENERIC }
    }

    const out: CancelBatch = { ticketsDone: 0, tablesDone: 0, failures: [], messagesSent: 0, remaining: 0 }
    const work = [
      ...before.open.map((b) => ({ id: b.id as string, table: true })),
      ...before.unused.map((t) => ({ id: t.id as string, table: false })),
    ].filter((w) => !skipped.has(w.id))

    let handled = 0
    for (const w of work) {
      if (Date.now() > deadline) break
      handled++
      const { error } = w.table
        ? await session.rpc("vvip_cancel_booking", { p_booking_id: w.id, p_refund: true, p_reason: "Event cancelled" })
        : await session.rpc("event_cancel_ticket", { p_ticket_id: w.id, p_refund: true, p_reason: "Event cancelled" })
      if (error) out.failures.push({ id: w.id, message: error.message.slice(0, 160) })
      else if (w.table) out.tablesDone++
      else out.ticketsDone++
    }
    out.remaining = work.length - handled

    if (out.remaining === 0 && notify) {
      const settings = await loadEventMessageSettings(db, tenantId)
      const timeZone = (await getTenantTimezone(db, tenantId)) || "Africa/Johannesburg"
      const shop = await getTenantDisplayName(db, tenantId)
      const days = (await loadEventDays(db, tenantId, [eventId])).get(eventId)
      const when = days ? daysShort(days, timeZone) : eventWhen(event.start_time, timeZone)
      const result = await sendQueuedEventMessages({
        supabase: db,
        tenantId,
        eventId,
        kind: "cancelled",
        text: `⚠️ *${event.name}* on ${when} has been cancelled.\n\nIf you paid from your Passport, check your balance. If you paid another way, ${shop} will arrange your refund.\n\nSorry for the inconvenience.`,
        template: settings.cancelTemplate,
        language: settings.templateLanguage,
        params: [event.name, when, shop],
        deadline: deadline + 4_000,
      })
      out.messagesSent = result.sent
      out.remaining = result.remaining
    }
    return { ok: true, data: out }
  } catch (err) {
    console.error("[events] cancel batch failed", err)
    return { ok: false, error: GENERIC }
  }
}
