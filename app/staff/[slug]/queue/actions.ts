"use server"

// Staff phone queue. Every action re-checks: paired phone, active staff member, "queue" ticked,
// Queue and Staff Management switched on. The shop and the staff member never come from the browser.
import { loadDisplayContext, loadQueueEntries } from "@/app/admin/admin-data"
import type { AdminQueueEntry } from "@/app/admin/types"
import { autoCallNext, callEntry, finishEntry, QUEUE_ENTRY_CHANGED, removeEntry, type QueueResult } from "@/lib/services/queue-actions"
import { findStaffAccess } from "@/lib/staff-access"
import { logStaffAction } from "@/lib/staff-devices"
import { findStaffShop } from "../data"
import type { QueueReply, StaffQueue, StaffQueueEntry } from "./types"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GENERIC = "Something went wrong. Please try again."

async function scope(slug: string) {
  const shop = await findStaffShop(String(slug))
  const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
  if (!shop || !staff || !staff.screens.includes("queue")) return null
  // Someone assigned to branches sees only those. Nobody assigned = the whole shop.
  const { data, error } = await shop.db.from("staff_locations").select("location_id").eq("tenant_id", shop.tenantId).eq("staff_id", staff.staffId)
  if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) throw new Error(error.message)
  return { db: shop.db, tenantId: shop.tenantId, staffId: staff.staffId, locations: (data ?? []).map((r) => String(r.location_id)) }
}

type Scope = NonNullable<Awaited<ReturnType<typeof scope>>>

async function load(c: Scope): Promise<StaffQueue> {
  const context = await loadDisplayContext(c.db, c.tenantId)
  const lists: AdminQueueEntry[][] = c.locations.length
    ? await Promise.all(c.locations.map((locationId) => loadQueueEntries(c.db, c.tenantId, { ...context, locationId })))
    : [await loadQueueEntries(c.db, c.tenantId, context)]
  const all = lists.flat()
  const toStaff = (q: AdminQueueEntry): StaffQueueEntry => ({
    id: q.id,
    status: q.status === "called" ? "called" : "waiting",
    ticket: q.ticketLabel ?? q.bookingTicketLabel ?? q.bookingReference ?? "—",
    name: q.customerName ?? (q.customerPhone ? `Phone ending ${q.customerPhone.slice(-4)}` : "No name"),
    service: q.serviceName,
    since: (q.status === "called" && q.calledAt) || q.joinedAt,
    eta: q.etaMinutes,
    runningLate: q.runningLate,
  })
  const place = (q: AdminQueueEntry) => q.position ?? Number.MAX_SAFE_INTEGER
  return {
    waiting: all.filter((q) => q.status === "waiting").sort((a, b) => place(a) - place(b) || Date.parse(a.joinedAt) - Date.parse(b.joinedAt)).map(toStaff),
    serving: all.filter((q) => q.status === "called").map(toStaff).sort((a, b) => Date.parse(a.since) - Date.parse(b.since)),
    doneToday: all.filter((q) => q.status === "done").length,
  }
}

const signedOut: QueueReply = { ok: false, error: "You don't have the queue any more.", signedOut: true }

export async function loadStaffQueue(slug: string): Promise<QueueReply> {
  try {
    const c = await scope(slug)
    return c ? { ok: true, queue: await load(c) } : signedOut
  } catch (error) {
    console.error("[staff-queue] load failed:", error)
    return { ok: false, error: GENERIC }
  }
}

/** Check, make the change, record who did it, return the fresh list. */
async function change(slug: string, id: string, verb: "Called" | "Finished" | "Removed", run: (c: Scope) => Promise<QueueResult & { wasCalled?: boolean }>): Promise<QueueReply> {
  try {
    const c = await scope(slug)
    if (!c) return signedOut
    if (!UUID_RE.test(String(id))) return { ok: false, error: QUEUE_ENTRY_CHANGED }
    if (c.locations.length) {
      const own = await c.db.from("queue_entries").select("id").eq("tenant_id", c.tenantId).eq("id", id).in("location_id", c.locations).maybeSingle()
      if (own.error) throw new Error(own.error.message)
      if (!own.data) return { ok: false, error: QUEUE_ENTRY_CHANGED }
    }

    const result = await run(c)
    if (!result.ok) {
      console.error("[staff-queue] change refused:", result.error)
      return { ok: false, error: result.error === QUEUE_ENTRY_CHANGED ? QUEUE_ENTRY_CHANGED : GENERIC }
    }

    await logStaffAction(c.db, c.tenantId, c.staffId, "queue", `${verb.toLowerCase()} ${id}`)
    // Shows in the admin activity log. A staff member is not a profile, so actor_profile_id stays empty.
    const { error } = await c.db.from("staff_activity_logs").insert([
      { tenant_id: c.tenantId, staff_id: c.staffId, actor_profile_id: null, category: "queue", action: `${verb} a queue entry (staff phone)` },
    ])
    if (error) console.error("[staff-queue] activity log failed:", error.message)

    if (verb === "Finished" || result.wasCalled) await autoCallNext(c.db, c.tenantId)
    return { ok: true, queue: await load(c) }
  } catch (error) {
    console.error("[staff-queue] change failed:", error)
    return { ok: false, error: GENERIC }
  }
}

// overwrite: false = a phone never takes a customer away from the person already assigned.
export async function staffCall(slug: string, id: string) {
  return change(slug, id, "Called", (c) => callEntry(c.db, c.tenantId, id, { staffId: c.staffId, overwrite: false }))
}

export async function staffDone(slug: string, id: string) {
  return change(slug, id, "Finished", (c) => finishEntry(c.db, c.tenantId, id, { staffId: c.staffId, overwrite: false }))
}

export async function staffRemove(slug: string, id: string) {
  return change(slug, id, "Removed", (c) => removeEntry(c.db, c.tenantId, id))
}
