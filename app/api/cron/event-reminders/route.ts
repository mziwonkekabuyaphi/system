// app/api/cron/event-reminders/route.ts
/**
 * Day-before WhatsApp reminders for ticket and table holders. Only shops that switched reminders ON.
 * Runs daily (see vercel.json). Safe to re-run: each number is messaged once per event.
 * Without an approved template name, WhatsApp only delivers to people who messaged in the last 24 hours.
 */
import { daysShort, loadEventDays } from "@/lib/services/event-days"
import { NextResponse } from "next/server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { getTenantTimezone } from "@/lib/services/shared/tenant-scheduling"
import { getTenantDisplayName } from "@/lib/whatsapp/ticket-image"
import { eventRecipients, eventWhen, loadEventMessageSettings, queueEventMessages, sendQueuedEventMessages } from "@/lib/services/event-messages"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const HOUR = 3_600_000

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET
  if (!expected) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  if (request.headers.get("authorization") !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase isn't configured" }, { status: 503 })

  const deadline = Date.now() + 50_000
  const summary = { events: 0, sent: 0, failed: 0, remaining: 0, errors: 0 }

  const { data: on, error: onError } = await supabase.from("tenant_event_settings").select("tenant_id").eq("reminders_enabled", true)
  if (onError) return NextResponse.json({ error: "Query failed" }, { status: 500 })
  if (!on || on.length === 0) return NextResponse.json(summary)

  const { data: events, error } = await supabase
    .from("events")
    .select("id, tenant_id, name, location, start_time")
    .in("tenant_id", on.map((s) => s.tenant_id))
    .eq("status", "active")
    .gt("start_time", new Date().toISOString())
    .lte("start_time", new Date(Date.now() + 48 * HOUR).toISOString())
    .order("start_time", { ascending: true })
  if (error) return NextResponse.json({ error: "Query failed" }, { status: 500 })

  for (const e of events ?? []) {
    if (Date.now() > deadline) break
    try {
      if (!(await isModuleEnabled(e.tenant_id, "events"))) continue
      const timeZone = (await getTenantTimezone(supabase, e.tenant_id)) || "Africa/Johannesburg"
      // "Tomorrow" on the shop's own calendar.
      const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(ms))
      if (day(Date.parse(e.start_time)) !== day(Date.now() + 24 * HOUR)) continue

      const settings = await loadEventMessageSettings(supabase, e.tenant_id)
      const shop = await getTenantDisplayName(supabase, e.tenant_id)
      const days = (await loadEventDays(supabase, e.tenant_id, [e.id])).get(e.id)
      const when = days ? daysShort(days, timeZone) : eventWhen(e.start_time, timeZone)
      const where = e.location || shop

      await queueEventMessages(supabase, e.tenant_id, e.id, "reminder", await eventRecipients(supabase, e.tenant_id, e.id))
      const result = await sendQueuedEventMessages({
        supabase,
        tenantId: e.tenant_id,
        eventId: e.id,
        kind: "reminder",
        text: `⏰ *See you tomorrow!*\n\n*${e.name}*\n📅 ${when}\n📍 ${where}\n\nReply *My Tickets* to get your QR code.\n\n${shop}`,
        template: settings.reminderTemplate,
        language: settings.templateLanguage,
        params: [e.name, when, where],
        deadline,
      })
      summary.events++
      summary.sent += result.sent
      summary.failed += result.failed
      summary.remaining += result.remaining
    } catch (err) {
      summary.errors++
      console.error("[event-reminders] event failed", { eventId: e.id, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return NextResponse.json(summary)
}
