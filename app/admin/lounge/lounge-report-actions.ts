// app/admin/lounge/lounge-report-actions.ts
"use server"

/**
 * The Reports page: takings, activity, pods, peak hours, hire items, refusals, unpaid bills, members and past
 * closings for a date range (up to 92 days). lounge.manage only: it shows money. Read-only.
 */

import { fail, scoped } from "./lounge-scope"
import { loadRawRows, tenantClock, MAX_RANGE_MS } from "./lounge-report-data"
import { buildReport, businessDate, isDateString, type ClosingRow, type LoungeReportPage, type NightSummary, type ReportMembers } from "./lounge-report"
import { rowToLoungeSettings } from "./lounge-types"

export async function loadLoungeReport(input: { from: string; to: string }): Promise<{ ok: true; page: LoungeReportPage } | { ok: false; error: string }> {
  const s = await scoped("lounge.manage")
  if (!s.ok) return s
  if (!isDateString(input?.from) || !isDateString(input?.to)) return fail("Pick a start and an end date.")
  const fromMs = Date.parse(`${input.from}T00:00:00Z`)
  const toMs = Date.parse(`${input.to}T00:00:00Z`)
  if (toMs < fromMs) return fail("The end date is before the start date.")
  if (toMs - fromMs + 86_400_000 > MAX_RANGE_MS) return fail("Pick a range of 92 days or less.")

  try {
    const { tz, currency } = await tenantClock(s)
    // Wider than the range so the business-day rule (before 06:00 counts as the day before) can't cut a night in half.
    const since = new Date(fromMs - 36 * 3_600_000).toISOString()
    const until = new Date(toMs + 60 * 3_600_000).toISOString()
    const nowMs = Date.now()

    const [rows, settingsRes, podsRes, closingsRes, joinedRes, leftRes, activeRes, pendingRes, expiredRes] = await Promise.all([
      loadRawRows(s, since, until),
      s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle(),
      s.supabase.from("lounge_pods").select("id, code, archived_at, lounge_zones(name)").eq("tenant_id", s.tenantId),
      s.supabase.from("lounge_closings").select("id, closed_at, note, unpaid_sessions, summary, report_sent_to").eq("tenant_id", s.tenantId).order("closed_at", { ascending: false }).limit(30),
      s.supabase.from("lounge_members").select("joined_at").eq("tenant_id", s.tenantId).gte("joined_at", since).lt("joined_at", until).limit(5000),
      s.supabase.from("lounge_members").select("left_at").eq("tenant_id", s.tenantId).not("left_at", "is", null).gte("left_at", since).lt("left_at", until).limit(5000),
      s.supabase.from("lounge_members").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "active"),
      s.supabase.from("lounge_members").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "pending"),
      s.supabase.from("lounge_members").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "expired"),
    ])
    const err = [settingsRes, podsRes, closingsRes, joinedRes, leftRes, activeRes, pendingRes, expiredRes].find((r) => r.error)?.error
    if (err) throw new Error(err.message)

    const settings = rowToLoungeSettings(settingsRes.data as Record<string, unknown> | null)
    const used = new Set(rows.sessions.map((x) => x.podId))
    const pods = ((podsRes.data ?? []) as unknown as Array<{ id: string; code: string; archived_at: string | null; lounge_zones: { name: string } | { name: string }[] | null }>)
      .filter((p) => p.archived_at === null || used.has(p.id))
      .map((p) => ({ id: p.id, code: p.code, zoneName: (Array.isArray(p.lounge_zones) ? p.lounge_zones[0] : p.lounge_zones)?.name ?? null }))

    const report = buildReport({ from: input.from, to: input.to, tz, hours: settings.hours, pods, sessions: rows.sessions, items: rows.items, checkins: rows.checkins, guestCheckIns: rows.guestCheckIns, nowMs })

    // Expiring soon: active members whose membership ends within the "renew soon" warning.
    const warnDays = settings.door.renewWarnDays || 14
    const { count: expiring } = await s.supabase
      .from("lounge_members").select("id", { count: "exact", head: true })
      .eq("tenant_id", s.tenantId).eq("status", "active").gt("expires_at", new Date(nowMs).toISOString()).lte("expires_at", new Date(nowMs + warnDays * 86_400_000).toISOString())

    const inRange = (iso: string) => {
      const d = businessDate(iso, tz)
      return d >= input.from && d <= input.to
    }
    const members: ReportMembers = {
      active: activeRes.count ?? 0,
      pending: pendingRes.count ?? 0,
      expired: expiredRes.count ?? 0,
      expiringSoon: expiring ?? 0,
      newInRange: ((joinedRes.data ?? []) as Array<{ joined_at: string }>).filter((r) => inRange(r.joined_at)).length,
      leftInRange: ((leftRes.data ?? []) as Array<{ left_at: string }>).filter((r) => inRange(r.left_at)).length,
    }

    const closings: ClosingRow[] = ((closingsRes.data ?? []) as Array<{ id: string; closed_at: string; note: string | null; unpaid_sessions: number; summary: NightSummary | null; report_sent_to: number | null }>).map((c) => ({
      id: c.id, closedAt: c.closed_at, note: c.note, unpaidSessions: c.unpaid_sessions, total: c.summary?.total ?? null, sessions: c.summary?.sessions ?? null, reportSentTo: c.report_sent_to ?? 0,
    }))

    return { ok: true, page: { report, members, closings, currency, timezone: tz, truncated: rows.truncated } }
  } catch (err) {
    console.error("[lounge] loadLoungeReport failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't load the report.")
  }
}
