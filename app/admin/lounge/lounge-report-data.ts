// app/admin/lounge/lounge-report-data.ts
//
// Reads the rows the Reports page and the closing summary are built from. Not a "use server" file: the server
// actions import it. Everything is scoped by tenant_id (service-role client); the callers check permissions first.

import type { ScopedOk } from "./lounge-scope"
import { MAX_REPORT_DAYS, buildNightSummary, type NightSummary, type RawCheckin, type RawItem, type RawSession } from "./lounge-report"

export const ROW_LIMIT = 5000
const CHUNK = 150

type SessionDb = {
  id: string; pod_id: string; member_id: string | null; started_at: string; ended_at: string | null; status: string
  planned_minutes: number; extended_minutes: number; time_charge: number | string | null; settled_at: string | null; party_size: number
}

export interface RawRows { sessions: RawSession[]; items: RawItem[]; checkins: RawCheckin[]; guestCheckIns: string[]; truncated: boolean }

export async function tenantClock(s: ScopedOk): Promise<{ tz: string; currency: string }> {
  const { data } = await s.supabase.from("tenant_settings").select("timezone, currency").eq("tenant_id", s.tenantId).maybeSingle()
  const row = data as { timezone?: string | null; currency?: string | null } | null
  return { tz: row?.timezone?.trim() || "Africa/Johannesburg", currency: row?.currency?.trim() || "ZAR" }
}

/** Everything that started in [since, until). */
export async function loadRawRows(s: ScopedOk, since: string, until: string): Promise<RawRows> {
  const [sessionsRes, checkinsRes, guestsRes] = await Promise.all([
    s.supabase
      .from("lounge_sessions")
      .select("id, pod_id, member_id, started_at, ended_at, status, planned_minutes, extended_minutes, time_charge, settled_at, party_size")
      .eq("tenant_id", s.tenantId).gte("started_at", since).lt("started_at", until).order("started_at").limit(ROW_LIMIT),
    s.supabase
      .from("lounge_checkins")
      .select("checked_in_at, result, refusal_reason, party_size")
      .eq("tenant_id", s.tenantId).gte("checked_in_at", since).lt("checked_in_at", until).order("checked_in_at").limit(ROW_LIMIT),
    s.supabase.from("lounge_guests").select("checked_in_at").eq("tenant_id", s.tenantId).gte("checked_in_at", since).lt("checked_in_at", until).limit(ROW_LIMIT),
  ])
  const err = [sessionsRes, checkinsRes, guestsRes].find((r) => r.error)?.error
  if (err) throw new Error(err.message)

  const sessionRows = (sessionsRes.data ?? []) as unknown as SessionDb[]
  const sessions: RawSession[] = sessionRows.map((r) => ({
    id: r.id, podId: r.pod_id, memberId: r.member_id, startedAt: r.started_at, endedAt: r.ended_at, status: r.status,
    plannedMinutes: r.planned_minutes, extendedMinutes: r.extended_minutes, timeCharge: Number(r.time_charge ?? 0), settledAt: r.settled_at, partySize: r.party_size,
  }))

  const items: RawItem[] = []
  for (let i = 0; i < sessions.length; i += CHUNK) {
    const ids = sessions.slice(i, i + CHUNK).map((x) => x.id)
    const { data, error } = await s.supabase.from("lounge_session_items").select("session_id, name, unit_price, qty").eq("tenant_id", s.tenantId).in("session_id", ids).limit(ROW_LIMIT)
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as Array<{ session_id: string; name: string; unit_price: number | string; qty: number }>) {
      items.push({ sessionId: r.session_id, name: r.name, unitPrice: Number(r.unit_price), qty: r.qty })
    }
  }

  const checkRows = (checkinsRes.data ?? []) as Array<{ checked_in_at: string; result: string; refusal_reason: string | null; party_size: number }>
  const guestRows = (guestsRes.data ?? []) as Array<{ checked_in_at: string }>
  return {
    sessions,
    items,
    checkins: checkRows.map((c) => ({ checkedInAt: c.checked_in_at, result: c.result, refusalReason: c.refusal_reason, partySize: c.party_size })),
    guestCheckIns: guestRows.map((g) => g.checked_in_at),
    truncated: sessionRows.length >= ROW_LIMIT || checkRows.length >= ROW_LIMIT || guestRows.length >= ROW_LIMIT,
  }
}

/** The night so far: since the last closing (if it was in the last 30 hours), otherwise the last 18 hours. */
export async function buildTonight(s: ScopedOk, tz: string, nowMs = Date.now()): Promise<NightSummary> {
  const { data } = await s.supabase.from("lounge_closings").select("closed_at").eq("tenant_id", s.tenantId).order("closed_at", { ascending: false }).limit(1)
  const last = ((data ?? []) as Array<{ closed_at: string }>)[0]?.closed_at
  const lastMs = last ? Date.parse(last) : Number.NaN
  const startMs = Number.isFinite(lastMs) && nowMs - lastMs <= 30 * 3_600_000 ? lastMs : nowMs - 18 * 3_600_000
  const windowStart = new Date(startMs).toISOString()
  const windowEnd = new Date(nowMs).toISOString()
  const rows = await loadRawRows(s, windowStart, new Date(nowMs + 60_000).toISOString())
  return buildNightSummary({ windowStart, windowEnd, sessions: rows.sessions, items: rows.items, checkins: rows.checkins, guestsAdded: rows.guestCheckIns.length, tz, nowMs })
}

export const MAX_RANGE_MS = MAX_REPORT_DAYS * 86_400_000
