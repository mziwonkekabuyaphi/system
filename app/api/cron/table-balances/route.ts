// app/api/cron/table-balances/route.ts
/**
 * WhatsApp notices for tables booked with a deposit. Runs daily (see vercel.json). Safe to re-run: each number is told
 * once per event and kind. Only shops with deposits ON and "balance reminders" ON are messaged.
 *
 *   balance_due     the balance deadline is within the next 36 hours
 *   table_released  the table was released (balance unpaid at the deadline) in the last 48 hours
 *
 * The release itself is NOT done here: the database does it every 5 minutes (vvip_release_unpaid_tables).
 * Without an approved template name (Event settings) these only reach people who messaged in the last 24 hours.
 */
import { NextResponse } from "next/server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { getTenantDisplayName } from "@/lib/whatsapp/ticket-image"
import { eventWhen, queueEventMessages, sendQueuedEventMessages, type EventMessageKind } from "@/lib/services/event-messages"
import { loadVvipExtras } from "@/lib/services/vvip-extras"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const HOUR = 3_600_000

function money(n: number): string {
  return `R${n.toFixed(Math.abs(n % 1) < 0.005 ? 0 : 2)}`
}

interface Notice {
  eventId: string
  eventName: string
  phone: string
  amount: number
  dueAt: string | null
}

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET
  if (!expected) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  if (request.headers.get("authorization") !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase isn't configured" }, { status: 503 })

  const deadline = Date.now() + 50_000
  const summary = { sent: 0, failed: 0, remaining: 0, errors: 0 }

  const { data: on, error: onError } = await supabase.from("tenant_event_settings").select("tenant_id").eq("deposits_enabled", true).eq("balance_reminders", true)
  if (onError) return NextResponse.json({ error: "Query failed" }, { status: 500 })
  if (!on || on.length === 0) return NextResponse.json(summary)

  for (const { tenant_id: tenantId } of on as Array<{ tenant_id: string }>) {
    if (Date.now() > deadline) break
    try {
      const settings = await loadVvipExtras(supabase, tenantId)
      if (!settings.depositsEnabled || !settings.balanceReminders) continue
      const timeZone = (await getTenantTimezone(supabase, tenantId)) || "Africa/Johannesburg"
      const shop = await getTenantDisplayName(supabase, tenantId)

      const jobs: Array<{ kind: EventMessageKind; rows: Notice[] }> = []
      for (const kind of ["balance_due", "table_released"] as const) {
        const query = supabase
          .from("vvip_bookings")
          .select("id, customer_id, package_id, balance_due, balance_due_at, price_paid, status, cancel_reason")
          .eq("tenant_id", tenantId)
        const { data, error } =
          kind === "balance_due"
            ? await query
                .eq("status", "confirmed")
                .gt("balance_due", 0)
                .gt("balance_due_at", new Date().toISOString())
                .lte("balance_due_at", new Date(Date.now() + 36 * HOUR).toISOString())
                .limit(500)
            : await query.eq("status", "cancelled").eq("cancel_reason", "Balance not paid in time").gt("cancelled_at", new Date(Date.now() - 48 * HOUR).toISOString()).limit(500)
        if (error) throw new Error(error.message)
        const rows = (data ?? []) as Array<{ customer_id: string; package_id: string; balance_due: number | string; balance_due_at: string | null; price_paid: number | string }>
        if (rows.length === 0) continue

        const { data: pkgs } = await supabase.from("vvip_packages").select("id, event_id").eq("tenant_id", tenantId).in("id", [...new Set(rows.map((r) => r.package_id))])
        const eventOf = new Map(((pkgs ?? []) as Array<{ id: string; event_id: string }>).map((p) => [p.id, p.event_id]))
        const { data: evs } = await supabase.from("events").select("id, name").eq("tenant_id", tenantId).in("id", [...new Set([...eventOf.values()])])
        const eventName = new Map(((evs ?? []) as Array<{ id: string; name: string }>).map((e) => [e.id, e.name]))
        const { data: custs } = await supabase.from("tenant_customers").select("id, phone").eq("tenant_id", tenantId).in("id", [...new Set(rows.map((r) => r.customer_id))])
        const phoneOf = new Map(((custs ?? []) as Array<{ id: string; phone: string | null }>).map((c) => [c.id, c.phone]))

        jobs.push({
          kind,
          rows: rows.flatMap((r): Notice[] => {
            const eventId = eventOf.get(r.package_id)
            const phone = phoneOf.get(r.customer_id)
            if (!eventId || !phone) return []
            return [{ eventId, eventName: eventName.get(eventId) ?? "your event", phone, amount: Number(r.balance_due) || Number(r.price_paid) || 0, dueAt: r.balance_due_at }]
          }),
        })
      }

      for (const job of jobs) {
        const byEvent = new Map<string, Notice[]>()
        for (const n of job.rows) byEvent.set(n.eventId, [...(byEvent.get(n.eventId) ?? []), n])
        for (const [eventId, notices] of byEvent) {
          if (Date.now() > deadline) break
          await queueEventMessages(supabase, tenantId, eventId, job.kind, notices.map((n) => n.phone))
          // Each person gets their own amount and deadline (a customer with two tables is told once, about the first).
          const byPhone = new Map<string, Notice>()
          for (const n of notices) if (!byPhone.has(n.phone)) byPhone.set(n.phone, n)
          const noticeFor = (phone: string): Notice => byPhone.get(phone) ?? notices[0]
          const whenFor = (n: Notice) => (n.dueAt ? eventWhen(n.dueAt, timeZone) : "")
          const result = await sendQueuedEventMessages({
            supabase,
            tenantId,
            eventId,
            kind: job.kind,
            text: (phone: string) => {
              const n = noticeFor(phone)
              return job.kind === "balance_due"
                ? `⏳ *Table balance due*\n\nYour table for *${n.eventName}* has a balance of *${money(n.amount)}* due by ${whenFor(n)}.\n\nReply *Pay balance* to settle it. Unpaid tables are released after the deadline.\n\n${shop}`
                : `Your table for *${n.eventName}* was released because the balance wasn't paid by the deadline.\n\nIf you'd still like a table, reply *tables*.\n\n${shop}`
            },
            template: job.kind === "balance_due" ? settings.balanceTemplate : null,
            language: "en",
            params: (phone: string) => {
              const n = noticeFor(phone)
              return [n.eventName, money(n.amount), whenFor(n)]
            },
            deadline,
          })
          summary.sent += result.sent
          summary.failed += result.failed
          summary.remaining += result.remaining
        }
      }
    } catch (err) {
      summary.errors++
      console.error("[table-balances] tenant failed", { tenantId, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return NextResponse.json(summary)
}
