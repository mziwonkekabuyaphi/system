// app/admin/day/page.tsx
// Today, one column per staff member: appointments and walk-ins together.
import type { Metadata } from "next"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isProductEnabled } from "@/lib/services/plans"
import { assignWalkIn } from "./actions"
import { AutoRefresh } from "./AutoRefresh"

export const metadata: Metadata = { title: "Today by staff member" }
export const dynamic = "force-dynamic"

const GAP_MINUTES = 15
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

type Item = {
  id: string
  staffId: string | null
  kind: "appointment" | "walkin"
  name: string
  service: string
  start: number
  end: number | null
  state: string
  entryId: string | null
}

export default async function DayPage() {
  const [bookingView, queueView, queueManage] = await Promise.all([
    requireTenantPermission("bookings.view"),
    requireTenantPermission("queue.view"),
    requireTenantPermission("queue.manage"),
  ])
  const member = bookingView.ok ? bookingView.member : queueView.ok ? queueView.member : null
  const db = getSupabaseServerClient()
  if (!member || !db) return <p className="p-4 text-ink">You don’t have permission to see this page.</p>
  const tenantId = member.tenantId

  const [bookingOn, queueOn] = await Promise.all([
    isProductEnabled(db, tenantId, "booking"),
    isProductEnabled(db, tenantId, "queue"),
  ])
  const showBookings = bookingOn && bookingView.ok
  const showQueue = queueOn && queueView.ok

  // A wide window, then keep what falls on today's date in the shop's time zone.
  const now = Date.now()
  const from = new Date(now - 36 * 3600_000).toISOString()
  const to = new Date(now + 36 * 3600_000).toISOString()

  const [settings, staffRes, bookings, queue] = await Promise.all([
    db.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle(),
    db.from("staff").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name"),
    db
      .from("bookings")
      .select("id, staff_id, start_time, end_time, status, checked_in_at, services!bookings_service_id_fkey ( name ), tenant_customers ( full_name )")
      .eq("tenant_id", tenantId)
      .in("status", ["confirmed", "completed", "pending_approval", "awaiting_payment"])
      .gte("start_time", from)
      .lte("start_time", to),
    db
      .from("queue_entries")
      .select("id, staff_id, booking_id, status, joined_at, ticket_number, services!queue_entries_service_id_fkey ( name ), tenant_customers ( full_name )")
      .eq("tenant_id", tenantId)
      .in("status", ["waiting", "called", "done"])
      .gte("joined_at", from),
  ])
  if (staffRes.error || bookings.error || queue.error) {
    console.error("[day-view] load failed:", staffRes.error?.message, bookings.error?.message, queue.error?.message)
    return <p className="p-4 text-ink">Couldn’t load today. Refresh the page to try again.</p>
  }

  const timeZone = (settings.data as { timezone?: string } | null)?.timezone || "Africa/Johannesburg"
  const dayOf = (t: number | string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(t))
  const time = (t: number) => new Intl.DateTimeFormat("en-ZA", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(t)
  const today = dayOf(now)

  const entries = showQueue ? ((queue.data ?? []) as any[]).filter((q) => dayOf(q.joined_at) === today) : []
  const promoted = new Map(entries.filter((q) => q.booking_id).map((q) => [q.booking_id, q]))
  const todays = showBookings ? ((bookings.data ?? []) as any[]).filter((b) => dayOf(b.start_time) === today) : []
  const shown = new Set(todays.map((b) => b.id))

  const items: Item[] = [
    ...todays.map((b): Item => {
      const q = promoted.get(b.id)
      return {
        id: b.id,
        staffId: b.staff_id,
        kind: "appointment",
        name: one<any>(b.tenant_customers)?.full_name || "Guest",
        service: one<any>(b.services)?.name ?? "",
        start: Date.parse(b.start_time),
        end: Date.parse(b.end_time),
        state:
          b.status === "completed" || q?.status === "done" ? "Done"
          : q?.status === "called" ? "Being served"
          : b.checked_in_at ? "Arrived"
          : b.status === "awaiting_payment" ? "Awaiting payment"
          : b.status === "pending_approval" ? "Needs approval"
          : "Booked",
        entryId: null,
      }
    }),
    // A booking that has entered the queue is already listed above.
    ...entries.filter((q) => !shown.has(q.booking_id)).map((q): Item => ({
      id: q.id,
      staffId: q.staff_id,
      kind: "walkin",
      name: one<any>(q.tenant_customers)?.full_name || "Guest",
      service: one<any>(q.services)?.name ?? "",
      start: Date.parse(q.joined_at),
      end: null,
      state: q.status === "done" ? "Done" : q.status === "called" ? "Being served" : `Waiting, ticket ${q.ticket_number ?? ""}`,
      entryId: q.status === "done" ? null : q.id,
    })),
  ].sort((a, b) => a.start - b.start)

  const staff = (staffRes.data ?? []) as Array<{ id: string; name: string }>
  const known = new Set(staff.map((s) => s.id))
  const columns = [
    { id: null as string | null, name: "Not assigned", list: items.filter((i) => !i.staffId || !known.has(i.staffId)) },
    ...staff.map((s) => ({ id: s.id as string | null, name: s.name, list: items.filter((i) => i.staffId === s.id) })),
  ].filter((c) => c.id || c.list.length)

  return (
    <div className="p-4">
      <AutoRefresh />
      <a href="/admin" className="text-sm text-ink-muted">Back to admin</a>
      <h1 className="font-[family-name:var(--font-admin-serif)] text-xl text-ink">Today by staff member</h1>
      <p className="mb-4 text-sm text-ink-muted">Appointments and walk-ins together. Updates every 30 seconds.</p>
      {columns.length === 0 && <p className="text-ink">Add your staff to see their day here.</p>}
      <div className="flex items-start gap-3 overflow-x-auto pb-4">
        {columns.map((col) => {
          let busyUntil = now
          return (
            <section key={col.id ?? "none"} className="w-64 shrink-0">
              <h2 className="mb-2 font-semibold text-ink">{col.name}</h2>
              <ul className="flex flex-col gap-2">
                {col.list.map((i) => {
                  const gap = col.id && i.kind === "appointment" && i.start - busyUntil >= GAP_MINUTES * 60_000 ? [busyUntil, i.start] : null
                  if (i.end) busyUntil = Math.max(busyUntil, i.end)
                  return (
                    <li key={i.id}>
                      {gap && <p className="mb-2 text-center text-sm text-success">Free {time(gap[0])} to {time(gap[1])}</p>}
                      <div className={`rounded-lg border p-3 ${i.kind === "walkin" ? "border-dashed border-accent" : "border-ink-muted/30"} ${i.state === "Done" ? "opacity-50" : ""}`}>
                        <p className="text-sm text-ink-muted">
                          {i.end ? `${time(i.start)} to ${time(i.end)}` : `Walk-in, joined ${time(i.start)}`}
                        </p>
                        <p className="text-ink">{i.name}</p>
                        <p className="text-sm text-ink-muted">{i.service}</p>
                        <p className="text-sm font-semibold text-ink">{i.state}</p>
                        {i.entryId && queueManage.ok && (
                          <form action={assignWalkIn} className="mt-2 flex gap-2">
                            <input type="hidden" name="entry" value={i.entryId} />
                            <select key={i.staffId ?? ""} name="staff" defaultValue={i.staffId ?? ""} aria-label={`Staff member for ${i.name}`} className="min-w-0 flex-1 rounded-md border border-ink-muted/30 bg-transparent px-2 py-1 text-sm text-ink">
                              <option value="">Not assigned</option>
                              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                            <button type="submit" className="rounded-md bg-primary px-3 py-1 text-sm text-on-primary">Assign</button>
                          </form>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
              {col.list.length === 0 && <p className="text-sm text-ink-muted">Nothing yet today.</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
