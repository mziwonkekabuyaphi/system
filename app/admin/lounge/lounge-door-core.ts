// app/admin/lounge/lounge-door-core.ts
//
// The door's rules and database work, shared by the admin door (lounge-door-actions.ts) and the staff
// phone door (app/staff/[slug]/door). NOT a "use server" file: nothing here checks who is asking, so it
// must never be callable from a browser. Every query is scoped by tenant_id.

import { fail, UUID_RE, type LoungeActionResult, type ScopedOk } from "./lounge-scope"
import { notifyMemberActivated } from "@/lib/services/lounge-bot"
import {
  INSIDE_WINDOW_HOURS,
  NO_PLAN_GUEST_LIMIT,
  WEEKDAYS,
  evaluateEntry,
  parseMemberNo,
  rowToLoungeSettings,
  type DoorContext,
  type DoorGuest,
  type DoorInside,
  type IdCheckKind,
  type DoorLookup,
  type DoorMember,
  type DoorState,
  type LoungeMemberStatus,
  type LoungeSettings,
  type Weekday,
  ID_CHECK_KINDS,
  addPeriod,
  type PlanPeriod,
} from "./lounge-types"
import { ensureCustomer, updateCustomer } from "@/lib/services/tenant-customer"
import { MEMBER_QR_PREFIX } from "@/lib/whatsapp/lounge-ticket-image"

/** The caller has ALREADY checked who is asking. actorId is a profile id (admin) or null (staff phone). */
export type S = Pick<ScopedOk, "supabase" | "tenantId" | "actorId">

const MEMBER_SELECT =
  "id, member_no, status, age_confirmed, id_verified_at, expires_at, rules_version_signed, plan_id, " +
  "tenant_customers(full_name, phone), lounge_membership_plans(name)"

type MemberJoin = {
  id: string; member_no: number; status: string; age_confirmed: boolean; id_verified_at: string | null
  expires_at: string | null; rules_version_signed: number | null; plan_id: string | null
  tenant_customers: { full_name: string | null; phone: string | null } | { full_name: string | null; phone: string | null }[] | null
  lounge_membership_plans: { name: string } | { name: string }[] | null
}
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)

export async function load(s: S): Promise<{ settings: LoungeSettings; tz: string }> {
  const [a, b] = await Promise.all([
    s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle(),
    s.supabase.from("tenant_settings").select("timezone").eq("tenant_id", s.tenantId).maybeSingle(),
  ])
  return {
    settings: rowToLoungeSettings(a.data as Record<string, unknown> | null),
    tz: (b.data as { timezone?: string | null } | null)?.timezone?.trim() || "Africa/Johannesburg",
  }
}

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

async function insideRows(s: S): Promise<Array<{ id: string; member_id: string | null; party_size: number; checked_in_at: string }>> {
  const since = new Date(Date.now() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
  const { data } = await s.supabase
    .from("lounge_checkins")
    .select("id, member_id, party_size, checked_in_at")
    .eq("tenant_id", s.tenantId)
    .eq("result", "admitted")
    .is("checked_out_at", null)
    .gte("checked_in_at", since)
    .order("checked_in_at", { ascending: false })
    .limit(500)
  return (data ?? []) as Array<{ id: string; member_id: string | null; party_size: number; checked_in_at: string }>
}

function toDoorMember(r: MemberJoin, insideSince: string | null): DoorMember {
  const c = one(r.tenant_customers)
  return {
    id: r.id,
    memberNo: r.member_no,
    name: c?.full_name?.trim() || "No name yet",
    phone: c?.phone ?? null,
    status: r.status as LoungeMemberStatus,
    planName: one(r.lounge_membership_plans)?.name ?? null,
    expiresAt: r.expires_at,
    idVerified: r.id_verified_at !== null && r.age_confirmed,
    insideSince,
  }
}

function contextFor(settings: LoungeSettings, tz: string, insideNow: number, party: number): DoorContext {
  const now = new Date()
  const p = localParts(now, tz)
  return { insideNow, partySize: party, now, localDay: p.day, localHHMM: p.hhmm }
}

async function verdictFor(s: S, r: MemberJoin, settings: LoungeSettings, tz: string) {
  const inside = await insideRows(s)
  const insideNow = inside.reduce((n, x) => n + x.party_size, 0)
  const mine = inside.find((x) => x.member_id === r.id)
  const verdict = evaluateEntry(
    { status: r.status as LoungeMemberStatus, ageConfirmed: r.age_confirmed, idVerifiedAt: r.id_verified_at, expiresAt: r.expires_at, rulesVersionSigned: r.rules_version_signed },
    settings,
    contextFor(settings, tz, insideNow, 1),
  )
  return { verdict, member: toDoorMember(r, mine?.checked_in_at ?? null), insideNow, alreadyInside: Boolean(mine) }
}

async function memberById(s: S, id: string): Promise<MemberJoin | null> {
  if (!UUID_RE.test(id)) return null
  const { data } = await s.supabase.from("lounge_members").select(MEMBER_SELECT).eq("tenant_id", s.tenantId).eq("id", id).maybeSingle()
  return (data as unknown as MemberJoin | null) ?? null
}

const PERIODS: readonly PlanPeriod[] = ["day", "week", "month", "year"]

// ---- lookup ----------------------------------------------------------------------------

/** `query` can be a scanned QR value, a member number (e.g. M0007 or 7; the lounge's own prefix), a phone number, or part of a name. */
export async function lookup(s: S, input: { query: string }): Promise<{ ok: true; result: DoorLookup } | { ok: false; error: string }> {
  const q = typeof input?.query === "string" ? input.query.trim() : ""
  if (!q || q.length > 200) return fail("Scan a code or type a name, phone or member number.")
  const { settings, tz } = await load(s)
  const d = settings.door

  let rows: MemberJoin[] = []
  const bare = q.toUpperCase().startsWith(MEMBER_QR_PREFIX) ? q.slice(MEMBER_QR_PREFIX.length) : q
  if (/^[0-9a-f]{40,80}$/i.test(bare)) {
    if (!d.entryQr) return fail("QR check-in is switched off.")
    const { data } = await s.supabase.from("lounge_members").select(MEMBER_SELECT).eq("tenant_id", s.tenantId).eq("qr_token", bare.toLowerCase()).limit(1)
    rows = (data ?? []) as unknown as MemberJoin[]
  } else if (parseMemberNo(q, settings.idPrefix) !== null) {
    const n = parseMemberNo(q, settings.idPrefix) as number
    const { data } = await s.supabase.from("lounge_members").select(MEMBER_SELECT).eq("tenant_id", s.tenantId).eq("member_no", n).limit(1)
    rows = (data ?? []) as unknown as MemberJoin[]
  } else {
    if (!d.entryPhone) return fail("Phone and name lookup is switched off.")
    const digits = q.replace(/\D/g, "")
    let custIds: string[] = []
    if (digits.length >= 7) {
      const { data } = await s.supabase.from("tenant_customers").select("id").eq("tenant_id", s.tenantId).ilike("phone", `%${digits.slice(-9)}`).limit(10)
      custIds = ((data ?? []) as Array<{ id: string }>).map((c) => c.id)
    } else if (q.length >= 2) {
      const safe = q.replace(/[%_,()\\]/g, " ").trim()
      const { data } = await s.supabase.from("tenant_customers").select("id").eq("tenant_id", s.tenantId).ilike("full_name", `%${safe}%`).limit(10)
      custIds = ((data ?? []) as Array<{ id: string }>).map((c) => c.id)
    }
    if (custIds.length > 0) {
      const { data } = await s.supabase.from("lounge_members").select(MEMBER_SELECT).eq("tenant_id", s.tenantId).in("customer_id", custIds).limit(10)
      rows = (data ?? []) as unknown as MemberJoin[]
    }
  }

  if (rows.length === 0) return { ok: true, result: { kind: "none" } }
  if (rows.length > 1) {
    return {
      ok: true,
      result: {
        kind: "many",
        options: rows.map((r) => {
          const c = one(r.tenant_customers)
          return { id: r.id, memberNo: r.member_no, name: c?.full_name?.trim() || "No name yet", phone: c?.phone ?? null }
        }),
      },
    }
  }
  const v = await verdictFor(s, rows[0], settings, tz)
  return { ok: true, result: { kind: "one", member: v.member, verdict: v.verdict } }
}

export async function pick(s: S, input: { memberId: string }): Promise<{ ok: true; result: DoorLookup } | { ok: false; error: string }> {
  const r = await memberById(s, input?.memberId)
  if (!r) return fail("That member wasn't found.")
  const { settings, tz } = await load(s)
  const v = await verdictFor(s, r, settings, tz)
  return { ok: true, result: { kind: "one", member: v.member, verdict: v.verdict } }
}

export async function state(s: S): Promise<{ ok: true; state: DoorState } | { ok: false; error: string }> {
  const { settings, tz } = await load(s)
  const inside = await insideRows(s)
  const ids = inside.map((x) => x.member_id).filter((x): x is string => Boolean(x))
  const names = new Map<string, { name: string; no: number }>()
  if (ids.length > 0) {
    const { data } = await s.supabase.from("lounge_members").select("id, member_no, tenant_customers(full_name)").eq("tenant_id", s.tenantId).in("id", ids)
    for (const r of (data ?? []) as unknown as Array<{ id: string; member_no: number; tenant_customers: { full_name: string | null } | { full_name: string | null }[] | null }>) {
      names.set(r.id, { name: one(r.tenant_customers)?.full_name?.trim() || "No name yet", no: r.member_no })
    }
  }
  // Guests of the visits that are open, and how many each host's plan lets them bring.
  const checkinIds = inside.map((x) => x.id)
  const guestRows = checkinIds.length
    ? (((await s.supabase.from("lounge_guests").select("id, checkin_id, name, phone, id_kind, checked_in_at, checked_out_at").eq("tenant_id", s.tenantId).in("checkin_id", checkinIds).order("checked_in_at")).data ?? []) as Array<{ id: string; checkin_id: string; name: string; phone: string | null; id_kind: string | null; checked_in_at: string; checked_out_at: string | null }>)
    : []
  const limits = new Map<string, number>()
  if (ids.length > 0) {
    const { data } = await s.supabase.from("lounge_members").select("id, lounge_membership_plans(guests_allowed)").eq("tenant_id", s.tenantId).in("id", ids)
    for (const r of (data ?? []) as unknown as Array<{ id: string; lounge_membership_plans: { guests_allowed: number } | { guests_allowed: number }[] | null }>) {
      limits.set(r.id, one(r.lounge_membership_plans)?.guests_allowed ?? NO_PLAN_GUEST_LIMIT)
    }
  }
  // "Today" = since local midnight.
  const now = new Date()
  const p = localParts(now, tz)
  const [hh, mm] = p.hhmm.split(":").map(Number)
  const startOfDay = new Date(now.getTime() - ((hh * 60 + mm) * 60 + now.getSeconds()) * 1000).toISOString()
  const { data: today } = await s.supabase
    .from("lounge_checkins")
    .select("result")
    .eq("tenant_id", s.tenantId)
    .gte("checked_in_at", startOfDay)
    .limit(2000)
  const t = (today ?? []) as Array<{ result: string }>
  return {
    ok: true,
    state: {
      insideCount: inside.reduce((n, x) => n + x.party_size, 0),
      capacity: settings.capacity,
      inside: inside.slice(0, 60).map<DoorInside>((x) => ({
        checkinId: x.id,
        memberId: x.member_id,
        name: x.member_id ? (names.get(x.member_id)?.name ?? "Member") : "Walk-in",
        memberNo: x.member_id ? (names.get(x.member_id)?.no ?? null) : null,
        since: x.checked_in_at,
        guests: guestRows.filter((g) => g.checkin_id === x.id).map<DoorGuest>((g) => ({ id: g.id, name: g.name, phone: g.phone, idKind: g.id_kind as IdCheckKind | null, checkedInAt: g.checked_in_at, checkedOutAt: g.checked_out_at })),
        guestLimit: x.member_id ? (limits.get(x.member_id) ?? NO_PLAN_GUEST_LIMIT) : 0,
      })),
      admittedToday: t.filter((r) => r.result === "admitted").length,
      refusedToday: t.filter((r) => r.result === "refused").length,
    },
  }
}

// ---- admit / refuse / check out ---------------------------------------------------------

export async function admit(s: S, input: {
  memberId: string
  method: "qr" | "phone" | "walkin"
  override?: boolean
  overrideReason?: string
}): Promise<LoungeActionResult> {
  const r = await memberById(s, input?.memberId)
  if (!r) return fail("That member wasn't found.")
  if (!["qr", "phone", "walkin"].includes(input.method)) return fail("Unknown check-in method.")
  const { settings, tz } = await load(s)
  const v = await verdictFor(s, r, settings, tz)
  if (v.alreadyInside) return fail("They're already inside.")

  let override = false
  let overrideReason: string | null = null
  if (!v.verdict.admit) {
    const stuck = v.verdict.blockers.filter((b) => !b.overridable)
    if (stuck.length > 0) return fail(stuck[0].text)
    if (!settings.door.allowOverride || !input.override) return fail(v.verdict.blockers[0].text)
    overrideReason = typeof input.overrideReason === "string" ? input.overrideReason.trim().replace(/\s+/g, " ").slice(0, 200) : ""
    if (!overrideReason) return fail("Give a reason to let them in anyway.")
    override = true
  }

  // Re-entry: someone who left a moment ago comes back on their old check-in instead of a new one.
  if (settings.door.reentryMinutes > 0) {
    const since = new Date(Date.now() - settings.door.reentryMinutes * 60_000).toISOString()
    const { data: recent } = await s.supabase
      .from("lounge_checkins")
      .select("id")
      .eq("tenant_id", s.tenantId)
      .eq("member_id", r.id)
      .eq("result", "admitted")
      .gte("checked_out_at", since)
      .order("checked_out_at", { ascending: false })
      .limit(1)
    const prev = ((recent ?? []) as Array<{ id: string }>)[0]
    if (prev && v.verdict.admit) {
      const { error } = await s.supabase.from("lounge_checkins").update({ checked_out_at: null }).eq("id", prev.id).eq("tenant_id", s.tenantId)
      if (error) return fail(error.message)
      return { ok: true }
    }
  }

  const { error } = await s.supabase.from("lounge_checkins").insert([
    {
      tenant_id: s.tenantId, member_id: r.id, result: "admitted", method: input.method, party_size: 1,
      override, override_reason: overrideReason, staff_id: s.actorId,
    },
  ])
  if (error) return fail(error.message)
  return { ok: true }
}

export async function refuse(s: S, input: { memberId: string | null; reason: string; method: "qr" | "phone" | "walkin" }): Promise<LoungeActionResult> {
  const reason = typeof input?.reason === "string" ? input.reason.trim().replace(/\s+/g, " ").slice(0, 120) : ""
  if (!reason) return fail("Pick a reason.")
  if (!["qr", "phone", "walkin"].includes(input.method)) return fail("Unknown check-in method.")
  let memberId: string | null = null
  if (input.memberId) {
    const r = await memberById(s, input.memberId)
    if (!r) return fail("That member wasn't found.")
    memberId = r.id
  }
  const { error } = await s.supabase
    .from("lounge_checkins")
    .insert([{ tenant_id: s.tenantId, member_id: memberId, result: "refused", refusal_reason: reason, method: input.method, staff_id: s.actorId }])
  if (error) return fail(error.message)
  return { ok: true }
}

export async function checkOut(s: S, input: { checkinId: string }): Promise<LoungeActionResult> {
  if (!UUID_RE.test(input?.checkinId)) return fail("That check-in wasn't found.")
  const { data, error } = await s.supabase
    .from("lounge_checkins")
    .update({ checked_out_at: new Date().toISOString() })
    .eq("id", input.checkinId)
    .eq("tenant_id", s.tenantId)
    .eq("result", "admitted")
    .is("checked_out_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("They're already checked out.")
  // Guests leave with their host, and the head-count goes back to 1 so a quick re-entry doesn't inherit them.
  await s.supabase.from("lounge_guests").update({ checked_out_at: new Date().toISOString() }).eq("tenant_id", s.tenantId).eq("checkin_id", input.checkinId).is("checked_out_at", null)
  await s.supabase.from("lounge_checkins").update({ party_size: 1 }).eq("id", input.checkinId).eq("tenant_id", s.tenantId)
  return { ok: true }
}

// ---- walk-in at the door -----------------------------------------------------------------

/** Someone with no Member ID: staff enter name and phone, confirm the age and rules, and they become a pending member. */
export async function registerWalkIn(s: S, input: { name: string; phone: string; rulesAgreed: boolean }): Promise<{ ok: true; memberId: string } | { ok: false; error: string }> {
  const { settings } = await load(s)
  if (!settings.door.entryWalkin) return fail("Walk-in registration is switched off.")
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : ""
  if (name.length < 2 || name.length > 60 || !/\p{L}/u.test(name)) return fail("Enter their full name.")
  // WhatsApp-style number: country code, digits only. A leading 0 is read as South Africa.
  let digits = (typeof input.phone === "string" ? input.phone : "").replace(/\D/g, "")
  if (digits.startsWith("0")) digits = `27${digits.slice(1)}`
  if (digits.length < 10 || digits.length > 15) return fail("Enter a phone number with area code, like 072 123 4567.")

  try {
    const customer = await ensureCustomer(s.tenantId, digits)
    if (!customer.name) await updateCustomer(s.tenantId, digits, { name })
    const { data: existing } = await s.supabase.from("lounge_members").select("id, status").eq("tenant_id", s.tenantId).eq("customer_id", customer.id).maybeSingle()
    const ex = existing as { id: string; status: string } | null
    if (ex && ex.status !== "left") return { ok: true, memberId: ex.id }

    const signed = settings.rulesText && input.rulesAgreed ? settings.rulesVersion : null
    const now = new Date().toISOString()
    if (ex) {
      const { error } = await s.supabase.from("lounge_members").update({
        status: "pending", left_at: null, age_confirmed: true, id_verified_at: null, id_verified_by: null, expires_at: null,
        rules_version_signed: signed, rules_signed_at: signed ? now : null, joined_at: now,
      }).eq("id", ex.id).eq("tenant_id", s.tenantId)
      if (error) return fail(error.message)
      return { ok: true, memberId: ex.id }
    }
    const { data, error } = await s.supabase
      .from("lounge_members")
      .insert({ tenant_id: s.tenantId, customer_id: customer.id, member_no: 0, status: "pending", age_confirmed: true, rules_version_signed: signed, rules_signed_at: signed ? now : null })
      .select("id")
      .single()
    if (error) return fail(error.message)
    return { ok: true, memberId: (data as { id: string }).id }
  } catch (err) {
    console.error("[lounge] doorRegisterWalkIn failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't register them. Please try again.")
  }
}

// ---- ID check -----------------------------------------------------------------------------

export async function loadMember(s: S, id: string) {
  if (!UUID_RE.test(id)) return null
  const { data } = await s.supabase
    .from("lounge_members")
    .select("id, status, plan_id, id_verified_at, expires_at")
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  return (data as { id: string; status: string; plan_id: string | null; id_verified_at: string | null; expires_at: string | null } | null) ?? null
}

export async function planPeriod(
  s: S,
  planId: string | null,
): Promise<{ ok: true; period: PlanPeriod | null } | { ok: false; error: string }> {
  if (!planId) return { ok: true, period: null }
  if (!UUID_RE.test(planId)) return fail("That plan wasn't found.")
  const { data } = await s.supabase
    .from("lounge_membership_plans")
    .select("period")
    .eq("id", planId)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .maybeSingle()
  const period = (data as { period?: string } | null)?.period
  if (!period || !(PERIODS as readonly string[]).includes(period)) return fail("That plan wasn't found.")
  return { ok: true, period: period as PlanPeriod }
}

/** Door staff checked the person's ID in person: activates the member (and starts their plan, if any). */
export async function verifyId(s: S, input: { memberId: string; kind: IdCheckKind }): Promise<LoungeActionResult> {
  if (!(ID_CHECK_KINDS as readonly string[]).includes(input?.kind)) return fail("Pick the kind of ID you checked.")
  const m = await loadMember(s, input.memberId)
  if (!m) return fail("That member wasn't found.")
  if (m.status === "banned" || m.status === "left") return fail("This member can't be activated.")

  const plan = await planPeriod(s, m.plan_id)
  if (!plan.ok) return plan
  const expiresAt = m.expires_at ?? (plan.period ? addPeriod(new Date(), plan.period).toISOString() : null)

  const { error } = await s.supabase
    .from("lounge_members")
    .update({
      status: "active",
      age_confirmed: true,
      id_verified_at: new Date().toISOString(),
      id_verified_by: s.actorId,
      id_check_kind: input.kind,
      expires_at: expiresAt,
    })
    .eq("id", m.id)
    .eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  // Tell them on WhatsApp (best-effort; never blocks the door).
  if (m.status !== "active") await notifyMemberActivated(s.tenantId, m.id)
  return { ok: true }
}
