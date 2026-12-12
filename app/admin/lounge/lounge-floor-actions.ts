// app/admin/lounge/lounge-floor-actions.ts
"use server"

/**
 * The Floor, day to day: see the pods, start / extend / end a timed session, run the cleaning gate, hang
 * hire items on a session and mark it paid. Needs lounge.operate and the owner's accepted terms; every
 * query is scoped by tenant_id (service-role client). The CLIENT NEVER DECIDES: every rule below (pod
 * free and clean, member inside and active, sessions per visit, zone limit, extensions) is checked here.
 *
 * Race-proofing lives in the database: one active session per pod and one per member are unique
 * indexes (lounge_sessions_one_active_per_*), so two staff pressing Start at once cannot double-book.
 */

import { fail, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"
import {
  INSIDE_WINDOW_HOURS,
  rowToLoungeSettings,
  sessionTotal,
  type FloorHireItem,
  type FloorInsideMember,
  type FloorPod,
  type FloorSession,
  type FloorState,
  type FloorZone,
  type HireBilling,
  type LoungeFloor,
  type PodStatus,
} from "./lounge-types"

type S = Extract<Awaited<ReturnType<typeof scopedAccepted>>, { ok: true }>
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)
const cleanNote = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 120) : null)

async function floorRules(s: S): Promise<LoungeFloor> {
  const { data } = await s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle()
  return rowToLoungeSettings(data as Record<string, unknown> | null).floor
}

type SessionRow = {
  id: string; pod_id: string; member_id: string | null; checkin_id: string | null; party_size: number; started_at: string
  planned_minutes: number; extended_minutes: number; extensions: number; ends_at: string; status: string
  last_time_check_at: string | null; settled_at: string | null
  lounge_members: { member_no: number; tenant_customers: { full_name: string | null } | { full_name: string | null }[] | null } | { member_no: number; tenant_customers: { full_name: string | null } | { full_name: string | null }[] | null }[] | null
}

const SESSION_SELECT =
  "id, pod_id, member_id, checkin_id, party_size, started_at, planned_minutes, extended_minutes, extensions, ends_at, status, last_time_check_at, settled_at, " +
  "lounge_members(member_no, tenant_customers(full_name))"

// ---- load -------------------------------------------------------------------------------

export async function loadFloor(): Promise<{ ok: true; state: FloorState } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  try {
    const sinceInside = new Date(Date.now() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
    const sinceBills = new Date(Date.now() - 24 * 3_600_000).toISOString()
    const [zonesRes, podsRes, itemsRes, activeRes, billsRes, insideRes] = await Promise.all([
      s.supabase.from("lounge_zones").select("id, name, smoking, session_limit, is_active").eq("tenant_id", s.tenantId).is("archived_at", null).order("sort_order").order("name"),
      s.supabase.from("lounge_pods").select("id, code, zone_id, seats, status, status_note, is_active").eq("tenant_id", s.tenantId).is("archived_at", null).order("sort_order").order("code"),
      s.supabase.from("lounge_hire_items").select("id, name, price, billing, is_active").eq("tenant_id", s.tenantId).is("archived_at", null).order("sort_order").order("name"),
      s.supabase.from("lounge_sessions").select(SESSION_SELECT).eq("tenant_id", s.tenantId).eq("status", "active").limit(300),
      s.supabase.from("lounge_sessions").select(SESSION_SELECT).eq("tenant_id", s.tenantId).eq("status", "ended").is("settled_at", null).gte("ended_at", sinceBills).limit(300),
      s.supabase
        .from("lounge_checkins")
        .select("id, member_id, lounge_members(member_no, tenant_customers(full_name))")
        .eq("tenant_id", s.tenantId).eq("result", "admitted").is("checked_out_at", null).gte("checked_in_at", sinceInside).not("member_id", "is", null).limit(500),
    ])
    const firstError = [zonesRes, podsRes, itemsRes, activeRes, billsRes, insideRes].find((r) => r.error)?.error
    if (firstError) throw new Error(firstError.message)

    const active = (activeRes.data ?? []) as unknown as SessionRow[]
    const bills = (billsRes.data ?? []) as unknown as SessionRow[]
    const sessionIds = [...active, ...bills].map((r) => r.id)
    const itemRows = sessionIds.length
      ? (((await s.supabase.from("lounge_session_items").select("id, session_id, name, unit_price, qty").eq("tenant_id", s.tenantId).in("session_id", sessionIds)).data ?? []) as Array<{ id: string; session_id: string; name: string; unit_price: number | string; qty: number }>)
      : []

    const toSession = (r: SessionRow): FloorSession => {
      const m = one(r.lounge_members)
      const items = itemRows.filter((i) => i.session_id === r.id).map((i) => ({ id: i.id, name: i.name, unitPrice: Number(i.unit_price), qty: i.qty }))
      return {
        id: r.id, memberId: r.member_id, memberName: one(m?.tenant_customers ?? null)?.full_name?.trim() || "Guest", memberNo: m?.member_no ?? null,
        partySize: r.party_size, startedAt: r.started_at, endsAt: r.ends_at, plannedMinutes: r.planned_minutes, extensions: r.extensions,
        lastTimeCheckAt: r.last_time_check_at, settledAt: r.settled_at, items, total: sessionTotal(items),
      }
    }
    const activeByPod = new Map(active.map((r) => [r.pod_id, toSession(r)]))
    const billByPod = new Map<string, FloorSession>()
    for (const r of bills) if (!billByPod.has(r.pod_id)) billByPod.set(r.pod_id, toSession(r))

    const pods: FloorPod[] = ((podsRes.data ?? []) as unknown as Array<{ id: string; code: string; zone_id: string | null; seats: number; status: string; status_note: string | null; is_active: boolean }>).map((p) => ({
      id: p.id, code: p.code, zoneId: p.zone_id, seats: p.seats, status: p.status as PodStatus, statusNote: p.status_note, isActive: p.is_active,
      session: activeByPod.get(p.id) ?? null, unsettled: billByPod.get(p.id) ?? null,
    }))

    const checkinIds = ((insideRes.data ?? []) as unknown as Array<{ id: string }>).map((c) => c.id)
    const visitSessions = checkinIds.length
      ? (((await s.supabase.from("lounge_sessions").select("checkin_id, status").eq("tenant_id", s.tenantId).in("checkin_id", checkinIds)).data ?? []) as Array<{ checkin_id: string; status: string }>)
      : []
    const inside: FloorInsideMember[] = ((insideRes.data ?? []) as unknown as Array<{ id: string; member_id: string; lounge_members: SessionRow["lounge_members"] }>).map((c) => {
      const m = one(c.lounge_members)
      const mine = visitSessions.filter((x) => x.checkin_id === c.id)
      return {
        memberId: c.member_id, checkinId: c.id, name: one(m?.tenant_customers ?? null)?.full_name?.trim() || "Member", memberNo: m?.member_no ?? 0,
        sessionsThisVisit: mine.length, seated: mine.some((x) => x.status === "active"),
      }
    })

    return {
      ok: true,
      state: {
        zones: ((zonesRes.data ?? []) as unknown as Array<{ id: string; name: string; smoking: boolean; session_limit: number | null; is_active: boolean }>).map<FloorZone>((z) => ({ id: z.id, name: z.name, smoking: z.smoking, sessionLimit: z.session_limit, isActive: z.is_active })),
        pods,
        items: ((itemsRes.data ?? []) as unknown as Array<{ id: string; name: string; price: number | string; billing: string; is_active: boolean }>).map<FloorHireItem>((i) => ({ id: i.id, name: i.name, price: Number(i.price), billing: i.billing as HireBilling, isActive: i.is_active })),
        inside,
        serverNow: new Date().toISOString(),
      },
    }
  } catch (err) {
    console.error("[lounge] loadFloor failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't load the floor.")
  }
}

// ---- sessions ------------------------------------------------------------------------------

export async function startSession(input: { podId: string; memberId: string; minutes?: number }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.podId) || !UUID_RE.test(input?.memberId)) return fail("Pick a pod and a member.")
  const floor = await floorRules(s)
  const minutes = input.minutes ?? floor.defaultMinutes
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 600) return fail("Session length is 15 to 600 minutes.")

  const { data: pod } = await s.supabase.from("lounge_pods").select("id, code, zone_id, status, is_active").eq("tenant_id", s.tenantId).eq("id", input.podId).is("archived_at", null).maybeSingle()
  const p = pod as { id: string; code: string; zone_id: string | null; status: PodStatus; is_active: boolean } | null
  if (!p || !p.is_active) return fail("That pod isn't available.")
  if (p.status === "cleaning") return fail(`${p.code} needs to be sanitised first.`)
  if (p.status === "out_of_service") return fail(`${p.code} is out of service.`)

  if (p.zone_id) {
    const { data: zone } = await s.supabase.from("lounge_zones").select("is_active, session_limit").eq("tenant_id", s.tenantId).eq("id", p.zone_id).maybeSingle()
    const z = zone as { is_active: boolean; session_limit: number | null } | null
    if (z && !z.is_active) return fail("That zone is closed.")
    if (z?.session_limit) {
      const { data: zp } = await s.supabase.from("lounge_pods").select("id").eq("tenant_id", s.tenantId).eq("zone_id", p.zone_id)
      const podIds = ((zp ?? []) as Array<{ id: string }>).map((x) => x.id)
      const { count } = await s.supabase.from("lounge_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "active").in("pod_id", podIds)
      if ((count ?? 0) >= z.session_limit) return fail("That zone is at its session limit.")
    }
  }

  // The member must be inside (door check-in) and still active.
  const since = new Date(Date.now() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
  const [{ data: ci }, { data: mem }] = await Promise.all([
    s.supabase.from("lounge_checkins").select("id").eq("tenant_id", s.tenantId).eq("member_id", input.memberId).eq("result", "admitted").is("checked_out_at", null).gte("checked_in_at", since).order("checked_in_at", { ascending: false }).limit(1),
    s.supabase.from("lounge_members").select("status").eq("tenant_id", s.tenantId).eq("id", input.memberId).maybeSingle(),
  ])
  const checkinId = ((ci ?? []) as Array<{ id: string }>)[0]?.id
  if (!checkinId) return fail("Check them in at the door first.")
  const status = (mem as { status?: string } | null)?.status
  if (status !== "active") return fail("This member isn't active.")

  const { count: used } = await s.supabase.from("lounge_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("checkin_id", checkinId)
  if ((used ?? 0) >= floor.maxSessionsPerVisit) return fail(`They've had ${floor.maxSessionsPerVisit} sessions this visit.`)

  const now = new Date()
  const { error } = await s.supabase.from("lounge_sessions").insert([
    { tenant_id: s.tenantId, pod_id: p.id, member_id: input.memberId, checkin_id: checkinId, party_size: 1, started_at: now.toISOString(), planned_minutes: minutes, ends_at: new Date(now.getTime() + minutes * 60_000).toISOString(), started_by: s.actorId },
  ])
  if (error) return error.code === "23505" ? fail("That pod or that member already has a session running.") : fail(error.message)
  return { ok: true }
}

async function activeSession(s: S, id: string) {
  if (!UUID_RE.test(id)) return null
  const { data } = await s.supabase.from("lounge_sessions").select("id, pod_id, ends_at, extended_minutes, extensions, status, settled_at").eq("tenant_id", s.tenantId).eq("id", id).maybeSingle()
  return (data as { id: string; pod_id: string; ends_at: string; extended_minutes: number; extensions: number; status: string; settled_at: string | null } | null) ?? null
}

export async function extendSession(input: { sessionId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const sess = await activeSession(s, input?.sessionId)
  if (!sess || sess.status !== "active") return fail("That session has already ended.")
  const floor = await floorRules(s)
  if (sess.extensions >= floor.maxExtensions) return fail(floor.maxExtensions === 0 ? "Extensions are switched off." : `Already extended ${floor.maxExtensions} times.`)
  // Counted from the later of "now" and the planned end, so a late extend doesn't hand out free minutes.
  const base = Math.max(Date.now(), new Date(sess.ends_at).getTime())
  const { data, error } = await s.supabase
    .from("lounge_sessions")
    .update({ extended_minutes: sess.extended_minutes + floor.extendStepMinutes, extensions: sess.extensions + 1, ends_at: new Date(base + floor.extendStepMinutes * 60_000).toISOString(), reminder_sent_at: null, reminder_status: null })
    .eq("id", sess.id).eq("tenant_id", s.tenantId).eq("status", "active").eq("extensions", sess.extensions)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("It was changed by someone else. Try again.")
  return { ok: true }
}

export async function endSession(input: { sessionId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const sess = await activeSession(s, input?.sessionId)
  if (!sess) return fail("That session wasn't found.")
  const floor = await floorRules(s)
  const { data, error } = await s.supabase
    .from("lounge_sessions")
    .update({ status: "ended", ended_at: new Date().toISOString(), ended_by: s.actorId })
    .eq("id", sess.id).eq("tenant_id", s.tenantId).eq("status", "active")
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("That session has already ended.")
  // The cleaning gate: the pod can't be given to the next guest until it is sanitised.
  if (floor.requireSanitise) {
    await s.supabase.from("lounge_pods").update({ status: "cleaning", status_note: null }).eq("id", sess.pod_id).eq("tenant_id", s.tenantId).eq("status", "free")
  }
  return { ok: true }
}

export async function logTimeCheck(input: { sessionId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const sess = await activeSession(s, input?.sessionId)
  if (!sess || sess.status !== "active") return fail("That session has already ended.")
  const { error } = await s.supabase.from("lounge_sessions").update({ last_time_check_at: new Date().toISOString() }).eq("id", sess.id).eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  return { ok: true }
}

// ---- cleaning gate / service ------------------------------------------------------------

export async function markPodSanitised(input: { podId: string; ticked: string[] }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.podId)) return fail("That pod wasn't found.")
  const floor = await floorRules(s)
  const ticked = Array.isArray(input.ticked) ? input.ticked.filter((t): t is string => typeof t === "string").slice(0, 20) : []
  if (floor.requireAllChecklistItems) {
    const missing = floor.cleaningChecklist.find((c) => !ticked.includes(c))
    if (missing) return fail(`Tick "${missing}" first.`)
  }
  const { data: pod } = await s.supabase.from("lounge_pods").select("id, status").eq("tenant_id", s.tenantId).eq("id", input.podId).is("archived_at", null).maybeSingle()
  const p = pod as { id: string; status: PodStatus } | null
  if (!p) return fail("That pod wasn't found.")
  if (p.status !== "cleaning") return fail("That pod isn't waiting to be cleaned.")
  const { data: running } = await s.supabase.from("lounge_sessions").select("id").eq("tenant_id", s.tenantId).eq("pod_id", p.id).eq("status", "active").limit(1)
  if (((running ?? []) as unknown[]).length > 0) return fail("A session is still running there.")

  const { data, error } = await s.supabase.from("lounge_pods").update({ status: "free", status_note: null }).eq("id", p.id).eq("tenant_id", s.tenantId).eq("status", "cleaning").select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("Someone else already did that.")
  await s.supabase.from("lounge_cleaning_log").insert([{ tenant_id: s.tenantId, pod_id: p.id, kind: "sanitised", items: ticked.filter((t) => floor.cleaningChecklist.includes(t)), done_by: s.actorId }])
  return { ok: true }
}

/** Take a pod out of service (broken, being deep-cleaned) or put it back. Back in service means it still needs sanitising when the gate is on. */
export async function setPodService(input: { podId: string; outOfService: boolean; note?: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.podId)) return fail("That pod wasn't found.")
  const floor = await floorRules(s)
  const { data: pod } = await s.supabase.from("lounge_pods").select("id, status").eq("tenant_id", s.tenantId).eq("id", input.podId).is("archived_at", null).maybeSingle()
  const p = pod as { id: string; status: PodStatus } | null
  if (!p) return fail("That pod wasn't found.")
  const note = cleanNote(input.note)
  if (input.outOfService) {
    const { data: running } = await s.supabase.from("lounge_sessions").select("id").eq("tenant_id", s.tenantId).eq("pod_id", p.id).eq("status", "active").limit(1)
    if (((running ?? []) as unknown[]).length > 0) return fail("End the session first.")
    const { error } = await s.supabase.from("lounge_pods").update({ status: "out_of_service", status_note: note }).eq("id", p.id).eq("tenant_id", s.tenantId)
    if (error) return fail(error.message)
    await s.supabase.from("lounge_cleaning_log").insert([{ tenant_id: s.tenantId, pod_id: p.id, kind: "out_of_service", note, done_by: s.actorId }])
    return { ok: true }
  }
  if (p.status !== "out_of_service") return fail("That pod is already in service.")
  const { error } = await s.supabase.from("lounge_pods").update({ status: floor.requireSanitise ? "cleaning" : "free", status_note: null }).eq("id", p.id).eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  await s.supabase.from("lounge_cleaning_log").insert([{ tenant_id: s.tenantId, pod_id: p.id, kind: "back_in_service", note, done_by: s.actorId }])
  return { ok: true }
}

// ---- items and payment ----------------------------------------------------------------

export async function addSessionItem(input: { sessionId: string; itemId: string; qty?: number }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const sess = await activeSession(s, input?.sessionId)
  if (!sess) return fail("That session wasn't found.")
  if (sess.settled_at) return fail("That session is already paid.")
  if (!UUID_RE.test(input.itemId)) return fail("Pick an item.")
  const { data: item } = await s.supabase.from("lounge_hire_items").select("id, name, price, billing, is_active").eq("tenant_id", s.tenantId).eq("id", input.itemId).is("archived_at", null).maybeSingle()
  const it = item as { id: string; name: string; price: number | string; billing: HireBilling; is_active: boolean } | null
  if (!it || !it.is_active) return fail("That item isn't available.")
  let qty = input.qty ?? 1
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) return fail("Quantity is 1 to 99.")
  if (it.billing === "per_session") {
    // Charged once per session: a second tap is a mistake, not a second charge.
    const { data: already } = await s.supabase.from("lounge_session_items").select("id").eq("tenant_id", s.tenantId).eq("session_id", sess.id).eq("item_id", it.id).limit(1)
    if (((already ?? []) as unknown[]).length > 0) return fail(`${it.name} is already on this session.`)
    qty = 1
  }
  const { error } = await s.supabase.from("lounge_session_items").insert([{ tenant_id: s.tenantId, session_id: sess.id, item_id: it.id, name: it.name, unit_price: Number(it.price), qty, added_by: s.actorId }])
  if (error) return fail(error.message)
  return { ok: true }
}

export async function removeSessionItem(input: { rowId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.rowId)) return fail("That item wasn't found.")
  const { data: row } = await s.supabase.from("lounge_session_items").select("id, session_id").eq("tenant_id", s.tenantId).eq("id", input.rowId).maybeSingle()
  const r = row as { id: string; session_id: string } | null
  if (!r) return fail("That item wasn't found.")
  const sess = await activeSession(s, r.session_id)
  if (!sess || sess.settled_at) return fail("That session is already paid.")
  const { error } = await s.supabase.from("lounge_session_items").delete().eq("id", r.id).eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  return { ok: true }
}

/** Marks the bill as paid at the counter. (Wallet payment comes later.) */
export async function settleSession(input: { sessionId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const sess = await activeSession(s, input?.sessionId)
  if (!sess) return fail("That session wasn't found.")
  const { data, error } = await s.supabase
    .from("lounge_sessions")
    .update({ settled_at: new Date().toISOString(), settled_method: "counter", settled_by: s.actorId })
    .eq("id", sess.id).eq("tenant_id", s.tenantId).is("settled_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("That session is already paid.")
  return { ok: true }
}
