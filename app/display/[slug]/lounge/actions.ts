"use server"

// app/display/[slug]/lounge/actions.ts
/**
 * Public, read-only loader for the Lounge TV (/display/[slug]/lounge).
 *
 * SECURITY: same posture as app/display/[slug]/shisha/actions.ts. The tenant is resolved from (slug,
 * status = 'active') on every call, never from anything the client sends, and every query carries
 * .eq("tenant_id", tenantId) because this runs on the service-role client (RLS does not protect it).
 *
 * THE PLAN DECIDES WHAT CAN APPEAR. The screens that leave this function are the owner's switches
 * intersected with what the shop's Lounge plan includes (getLoungeTvAccess), so a downgrade takes
 * effect on the next poll and a hand-edited settings row can't unlock a screen.
 *
 * PRIVACY BY OMISSION: this is a members-only venue and the TV is a public address. Anything the owner
 * has not switched on (names, member numbers, guest counts, the inside count, free pods) is never put in the
 * payload, so it can't be read from the network tab. Names are turned into initials or a first name HERE.
 * Phone numbers, bills, hire items and the "out of service" note are never sent at all.
 *
 * TIMERS: sessions carry their stored start and end. The screen ticks locally each second; `serverNow`
 * lets it correct for a TV whose clock is wrong.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { MODULE_KEYS, isTenantModuleEnabled, tenantHasModule } from "@/lib/services/plans"
import { getLoungeTvAccess } from "@/lib/services/lounge-tv"
import {
  displayName,
  effectiveNames,
  enabledLoungeScreens,
  readLoungeDisplay,
  ruleLines,
  type LoungeDisplaySettings,
  type TvSlide,
} from "@/app/admin/lounge/lounge-display-types"
import { INSIDE_WINDOW_HOURS, formatMemberNo, isOpenAt, rowToLoungeSettings, WEEKDAYS, type PodStatus, type Weekday } from "@/app/admin/lounge/lounge-types"

export interface LoungeDisplayZone { id: string; name: string; smoking: boolean; sessionLimit: number | null }

export interface LoungeDisplaySession {
  startedAt: string
  endsAt: string
  /** Initials or first name, per the owner's setting. null = not shown. */
  name: string | null
  /** Formatted Member ID (e.g. M0007), only when the owner shows member numbers. */
  memberNo: string | null
  partySize: number | null
}

export interface LoungeDisplayPod {
  id: string
  code: string
  zoneId: string | null
  seats: number
  status: PodStatus
  session: LoungeDisplaySession | null
}

/** Headcount for both screens. null = the owner doesn't show it. */
export interface LoungeDisplayInside { count: number; capacity: number | null }

export interface LoungeDisplayDoor {
  openToday: string | null
  openNow: boolean
  lastCall: string | null
  minAge: number
  rules: string[]
}

export interface LoungeDisplayData {
  serverNow: number
  timezone: string
  /** The owner's switches as stored, for the look of the screen. */
  settings: LoungeDisplaySettings
  /** What actually takes turns: switches AND plan. */
  slides: TvSlide[]
  branding: { displayName: string | null; primaryColor: string | null }
  labels: { pod: string; zone: string }
  warnMinutes: number
  /** Empty unless the Floor board is on. */
  zones: LoungeDisplayZone[]
  pods: LoungeDisplayPod[]
  inside: LoungeDisplayInside | null
  /** null unless the Door welcome is on. */
  door: LoungeDisplayDoor | null
}

export type LoungeDisplayFailure = "not_found" | "lounge_off" | "not_set_up" | "plan_off" | "screen_off" | "error"
export type LoungeDisplayResult = { ok: true; data: LoungeDisplayData } | { ok: false; reason: LoungeDisplayFailure }

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

type SessionRow = {
  pod_id: string
  party_size: number | null
  started_at: string
  ends_at: string
  lounge_members: One<{ member_no: number; tenant_customers: One<{ full_name: string | null }> }>
}

/** Local weekday and "HH:MM" in the lounge's timezone (same rule as the Door). */
function localParts(now: Date, tz: string): { day: Weekday; hhmm: string } {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now)
    const get = (t: string) => f.find((p) => p.type === t)?.value ?? ""
    const day = get("weekday").toLowerCase().slice(0, 3) as Weekday
    const hh = get("hour") === "24" ? "00" : get("hour")
    return { day: (WEEKDAYS as readonly string[]).includes(day) ? day : "mon", hhmm: `${hh}:${get("minute")}` }
  } catch {
    return { day: "mon", hhmm: "12:00" }
  }
}

export async function fetchLoungeDisplayData(slug: string): Promise<LoungeDisplayResult> {
  try {
    const supabase = getSupabaseServerClient()
    if (!supabase) return { ok: false, reason: "error" }

    const { data: tenant, error: tenantError } = await supabase.from("tenants").select("id").eq("slug", slug).eq("status", "active").maybeSingle()
    if (tenantError) throw new Error(tenantError.message)
    if (!tenant) return { ok: false, reason: "not_found" }
    const tenantId = tenant.id as string

    // Lounge is opt-in and not plan-gated as a module: no tenant_modules row = off.
    if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.lounge, { defaultOn: false, requirePlan: false }))) {
      return { ok: false, reason: "lounge_off" }
    }

    const [loungeRes, displayRes, tzRes, brandingRes, brandingEntitled, access] = await Promise.all([
      supabase.from("lounge_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("lounge_display_settings").select("settings").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_branding").select("display_name, primary_color").eq("tenant_id", tenantId).maybeSingle(),
      tenantHasModule(supabase, tenantId, MODULE_KEYS.branding).catch(() => false),
      getLoungeTvAccess(supabase, tenantId),
    ])
    for (const res of [loungeRes, displayRes, tzRes, brandingRes]) if (res.error) throw new Error(res.error.message)

    const lounge = rowToLoungeSettings(loungeRes.data as Record<string, unknown> | null)
    // Same rule as the Floor: nothing runs until the owner has accepted the terms.
    if (!lounge.termsAcceptedAt) return { ok: false, reason: "not_set_up" }

    // The plan comes first: a shop whose plan has no TV never sees "switched off", it sees the plan message.
    if (access.screens.length === 0) return { ok: false, reason: "plan_off" }

    const settings = readLoungeDisplay((displayRes.data as { settings?: unknown } | null)?.settings)
    if (!settings.isEnabled) return { ok: false, reason: "screen_off" }

    const slides = enabledLoungeScreens(settings, access.screens)
    const showFloor = slides.some((s) => s.key === "floor")
    const showDoor = slides.some((s) => s.key === "door")
    const timezone = (tzRes.data as { timezone?: string | null } | null)?.timezone?.trim() || "Africa/Johannesburg"
    const now = new Date()

    // ---- Floor board ----
    let zones: LoungeDisplayZone[] = []
    let pods: LoungeDisplayPod[] = []
    if (showFloor) {
      const [zonesRes, podsRes, sessionsRes] = await Promise.all([
        supabase.from("lounge_zones").select("id, name, smoking, session_limit").eq("tenant_id", tenantId).eq("is_active", true).is("archived_at", null).order("sort_order").order("name"),
        supabase.from("lounge_pods").select("id, code, zone_id, seats, status").eq("tenant_id", tenantId).eq("is_active", true).is("archived_at", null).order("sort_order").order("code"),
        supabase
          .from("lounge_sessions")
          .select("pod_id, party_size, started_at, ends_at, lounge_members(member_no, tenant_customers(full_name))")
          .eq("tenant_id", tenantId)
          .eq("status", "active")
          .limit(300),
      ])
      for (const res of [zonesRes, podsRes, sessionsRes]) if (res.error) throw new Error(res.error.message)

      const mode = effectiveNames(settings.names, lounge.floor.showNames)
      const sessionByPod = new Map<string, LoungeDisplaySession>()
      for (const r of (sessionsRes.data ?? []) as unknown as SessionRow[]) {
        const m = one(r.lounge_members)
        sessionByPod.set(r.pod_id, {
          startedAt: r.started_at,
          endsAt: r.ends_at,
          name: displayName(one(m?.tenant_customers ?? null)?.full_name, mode),
          memberNo: settings.showMemberNo && m ? formatMemberNo(m.member_no, lounge.idPrefix) : null,
          partySize: settings.showGuests ? (r.party_size ?? null) : null,
        })
      }

      zones = ((zonesRes.data ?? []) as unknown as Array<{ id: string; name: string; smoking: boolean; session_limit: number | null }>).map((z) => ({
        id: z.id, name: z.name, smoking: z.smoking, sessionLimit: z.session_limit,
      }))
      pods = ((podsRes.data ?? []) as unknown as Array<{ id: string; code: string; zone_id: string | null; seats: number; status: string }>)
        .map<LoungeDisplayPod>((p) => ({
          id: p.id, code: p.code, zoneId: p.zone_id, seats: p.seats, status: p.status as PodStatus, session: sessionByPod.get(p.id) ?? null,
        }))
        // A free pod is only sent when the owner shows free pods.
        .filter((p) => settings.showFreePods || p.session !== null || p.status !== "free")
    }

    // ---- Headcount (either screen) ----
    let inside: LoungeDisplayInside | null = null
    if (settings.showInside && (showFloor || showDoor)) {
      const since = new Date(now.getTime() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
      const { data, error } = await supabase
        .from("lounge_checkins")
        .select("party_size")
        .eq("tenant_id", tenantId)
        .eq("result", "admitted")
        .is("checked_out_at", null)
        .gte("checked_in_at", since)
        .limit(500)
      if (error) throw new Error(error.message)
      inside = { count: ((data ?? []) as Array<{ party_size: number | null }>).reduce((n, r) => n + (r.party_size ?? 1), 0), capacity: lounge.capacity }
    }

    // ---- Door welcome ----
    let door: LoungeDisplayDoor | null = null
    if (showDoor) {
      const p = localParts(now, timezone)
      const today = lounge.hours[p.day]
      door = {
        openToday: today ? `${today.open} \u2013 ${today.close}` : null,
        openNow: isOpenAt(lounge.hours, p.day, p.hhmm),
        lastCall: today ? lounge.lastCall : null,
        minAge: lounge.minAge,
        rules: ruleLines(lounge.rulesText),
      }
    }

    const branding = brandingRes.data as { display_name: string | null; primary_color: string | null } | null
    return {
      ok: true,
      data: {
        serverNow: now.getTime(),
        timezone,
        settings,
        slides,
        branding: { displayName: branding?.display_name?.trim() || null, primaryColor: brandingEntitled ? (branding?.primary_color ?? null) : null },
        labels: { pod: lounge.labels.pod, zone: lounge.labels.zone },
        warnMinutes: lounge.floor.warnMinutes,
        zones,
        pods,
        inside,
        door,
      },
    }
  } catch (err) {
    console.error("[lounge] fetchLoungeDisplayData failed", { slug, error: err instanceof Error ? err.message : String(err) })
    return { ok: false, reason: "error" }
  }
}
