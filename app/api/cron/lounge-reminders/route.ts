// app/api/cron/lounge-reminders/route.ts
/**
 * Lounge "time nearly up" WhatsApp reminders.
 *
 * WHAT: every run, finds running lounge sessions that are within their shop's "warn" window of ending and have
 * not been reminded yet, and sends the member the shop's "session nearly over" message ({minutes} is filled in).
 *
 * SAFE TO RE-RUN / OVERLAP: each session is CLAIMED first (reminder_sent_at set where it was still null), and only
 * the run that wins the claim sends. Extending a session clears the claim, so a new reminder fires before the new end.
 *
 * HOW IT SENDS (lib/whatsapp/lounge-notify.ts):
 *   - Member messaged the number in the last ~23.5 hours -> the shop's own wording as a free-form message.
 *   - Otherwise -> the shop's APPROVED "lounge_time_nearly_up" template (Settings > WhatsApp messages), but only to
 *     members who opted in to WhatsApp updates.
 *   - If neither is possible nothing is sent. The session records reminder_status = 'failed' with reminder_detail
 *     saying why ("template isn't approved", "not opted in"…). It is not retried: it would fail the same way.
 *     Members can always type "time left" to ask.
 *   - Only shops with the Lounge module on, the owner's terms accepted, reminders switched on and a warn time > 0.
 *
 * TRIGGER: like promote-bookings, call this URL every minute from your external scheduler with
 * `Authorization: Bearer <CRON_SECRET>`. (vercel.json only has daily jobs; a per-minute job needs your scheduler or a paid Vercel plan.)
 */

import { NextResponse } from "next/server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { LOUNGE_TEMPLATES } from "@/lib/whatsapp/lounge-templates"
import { businessName, sendLoungeNotice } from "@/lib/whatsapp/lounge-notify"
import { rowToLoungeSettings } from "@/app/admin/lounge/lounge-types"

export const dynamic = "force-dynamic"

const HORIZON_MINUTES = 125 // the largest warn time is 120
const MAX_PER_RUN = 300

interface Row {
  id: string
  tenant_id: string
  ends_at: string
  lounge_members: { tenant_customers: Customer | Customer[] | null } | { tenant_customers: Customer | Customer[] | null }[] | null
}
type Customer = { phone: string | null; full_name: string | null }
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

async function handle(request: Request) {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    console.error("[lounge-reminders] CRON_SECRET is not configured; refusing to run")
    return NextResponse.json({ error: "Not configured" }, { status: 503 })
  }
  if (request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase isn't configured" }, { status: 503 })

  const now = Date.now()
  const { data, error } = await supabase
    .from("lounge_sessions")
    .select("id, tenant_id, ends_at, lounge_members(tenant_customers(phone, full_name))")
    .eq("status", "active")
    .is("reminder_sent_at", null)
    .gt("ends_at", new Date(now).toISOString())
    .lte("ends_at", new Date(now + HORIZON_MINUTES * 60_000).toISOString())
    .order("ends_at", { ascending: true })
    .limit(MAX_PER_RUN)
  if (error) {
    console.error("[lounge-reminders] query failed", error.message)
    return NextResponse.json({ error: "Query failed" }, { status: 500 })
  }
  const rows = (data ?? []) as unknown as Row[]
  const tenantIds = [...new Set(rows.map((r) => r.tenant_id))]
  const settingsByTenant = new Map<string, ReturnType<typeof rowToLoungeSettings>>()
  if (tenantIds.length > 0) {
    const { data: srows } = await supabase.from("lounge_settings").select("*").in("tenant_id", tenantIds)
    for (const r of (srows ?? []) as Array<Record<string, unknown> & { tenant_id: string }>) settingsByTenant.set(r.tenant_id, rowToLoungeSettings(r))
  }
  const moduleOn = new Map<string, boolean>()
  const names = new Map<string, string>()

  const summary = { checked: rows.length, sent: 0, failed: 0, skipped: 0 }
  for (const r of rows) {
    const settings = settingsByTenant.get(r.tenant_id)
    if (!settings || !settings.termsAcceptedAt || !settings.floor.reminderEnabled || settings.floor.warnMinutes <= 0) { summary.skipped++; continue }
    const msLeft = new Date(r.ends_at).getTime() - now
    if (msLeft > settings.floor.warnMinutes * 60_000) { summary.skipped++; continue }
    if (!moduleOn.has(r.tenant_id)) moduleOn.set(r.tenant_id, await isModuleEnabled(r.tenant_id, "lounge"))
    if (!moduleOn.get(r.tenant_id)) { summary.skipped++; continue }

    // Claim first: only the run that flips reminder_sent_at from null sends.
    const { data: claimed } = await supabase
      .from("lounge_sessions")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("id", r.id)
      .eq("tenant_id", r.tenant_id)
      .eq("status", "active")
      .is("reminder_sent_at", null)
      .select("id")
    if (!claimed || claimed.length === 0) { summary.skipped++; continue }

    const customer = one(one(r.lounge_members)?.tenant_customers)
    const phone = customer?.phone
    const minutes = Math.max(1, Math.round(msLeft / 60_000))
    let result: Awaited<ReturnType<typeof sendLoungeNotice>> = { status: "skipped", mode: "none", detail: "the member has no phone number" }
    if (phone) {
      if (!names.has(r.tenant_id)) names.set(r.tenant_id, await businessName(r.tenant_id))
      result = await sendLoungeNotice({
        tenantId: r.tenant_id,
        phone,
        templateKey: LOUNGE_TEMPLATES.timeNearlyUp.key,
        values: { member_name: customer?.full_name?.trim().split(/\s+/)[0] || "there", business_name: names.get(r.tenant_id) ?? "us", minutes: String(minutes) },
        text: settings.messages.timeNearlyUp.replaceAll("{minutes}", String(minutes)),
        requireOptIn: true,
      })
    }
    const status: "sent" | "failed" = result.status === "sent" ? "sent" : "failed"
    await supabase.from("lounge_sessions").update({ reminder_status: status }).eq("id", r.id).eq("tenant_id", r.tenant_id)
    // Why, for the owner. Best effort: these columns come from the pricing/guests migration.
    await supabase.from("lounge_sessions").update({ reminder_mode: result.mode, reminder_detail: result.detail.slice(0, 300) }).eq("id", r.id).eq("tenant_id", r.tenant_id)
    if (status === "sent") summary.sent++
    else summary.failed++
  }
  return NextResponse.json(summary)
}

export async function GET(request: Request) {
  return handle(request)
}
export async function POST(request: Request) {
  return handle(request)
}
