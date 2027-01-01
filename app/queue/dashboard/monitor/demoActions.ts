// Stand-in for loadMonitor(): built from the demo's own queue and appointments, so it follows what the visitor does.
import type { MonitorResult } from "../../../admin/monitor/monitor-types"
import { dateKeyInTz } from "../../../admin/tz"
import { TZ, getDemoBookings } from "../appointments/demoActions"
import { getDemoQueue } from "../queue/demoActions"

export async function loadMonitor(_eventId?: string | null): Promise<MonitorResult> {
  const now = Date.now()
  const queue = getDemoQueue()
  const waiting = queue.filter((e) => e.status === "waiting")
  const called = queue.filter((e) => e.status === "called")
  const today = dateKeyInTz(new Date(now), TZ)
  const all = getDemoBookings().filter((b) => dateKeyInTz(new Date(b.startTime), TZ) === today)
  const kept = all.filter((b) => b.status !== "cancelled")
  const upcoming = kept.filter((b) => b.status === "confirmed" && Date.parse(b.startTime) >= now)
  return {
    ok: true,
    snapshot: {
      generatedAt: new Date(now).toISOString(),
      tenantName: "Mzido’s Barbershop",
      timezone: TZ,
      currency: "ZAR",
      available: ["queue", "booking"],
      errors: {},
      queue: {
        waiting: waiting.length,
        called: called.length,
        doneToday: queue.filter((e) => e.status === "done").length,
        longestWaitMinutes: waiting.length
          ? Math.max(...waiting.map((e) => Math.floor((now - Date.parse(e.joinedAt)) / 60_000)))
          : null,
        rows: [...called, ...waiting].slice(0, 12).map((e) => ({
          id: e.id,
          label: e.ticketLabel ?? e.bookingTicketLabel ?? "—",
          status: e.status as "waiting" | "called",
          customerName: e.customerName,
          serviceName: e.serviceName,
          joinedAt: e.joinedAt,
        })),
      },
      booking: {
        total: kept.length,
        upcoming: upcoming.length,
        completed: all.filter((b) => b.status === "completed").length,
        needsAttention: all.filter((b) => b.status === "awaiting_payment" || b.status === "pending_approval").length,
        cancelled: all.length - kept.length,
        rows: upcoming.slice(0, 10).map((b) => ({
          id: b.id,
          startTime: b.startTime,
          status: b.status,
          customerName: b.customerName,
          serviceName: b.serviceName,
          staffName: b.staffName,
        })),
      },
    },
  }
}
