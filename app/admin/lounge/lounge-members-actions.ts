// app/admin/lounge/lounge-members-actions.ts
"use server"

/**
 * Member actions for the Lounge admin screen: list, verify ID in person, change plan / renew, and
 * suspend / ban / reinstate / leave. Same guard as lounge-actions.ts; every query is scoped with
 * .eq("tenant_id", ...) because these run on the service-role client.
 *
 * ID handling: staff look at the person's ID and press "Verify". We store the RESULT only (who,
 * when, which kind of ID). No photo and no ID number is ever kept.
 */

import { fail, scoped, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"
import { notifyMemberActivated } from "@/lib/services/lounge-bot"
import {
  ID_CHECK_KINDS,
  addPeriod,
  type IdCheckKind,
  type LoungeMemberRow,
  type LoungeMemberStatus,
  type MemberStatusAction,
  type PlanPeriod,
} from "./lounge-types"

const STATUSES: readonly LoungeMemberStatus[] = ["pending", "active", "expired", "suspended", "banned", "left"]
const PERIODS: readonly PlanPeriod[] = ["day", "week", "month", "year"]

type MemberJoin = {
  id: string
  member_no: number
  status: string
  plan_id: string | null
  id_verified_at: string | null
  rules_version_signed: number | null
  joined_at: string
  expires_at: string | null
  ban_reason: string | null
  tenant_customers: { full_name: string | null; phone: string | null } | { full_name: string | null; phone: string | null }[] | null
  lounge_membership_plans: { name: string } | { name: string }[] | null
}

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)

export async function listLoungeMembers(): Promise<
  { ok: true; members: LoungeMemberRow[]; truncated: boolean } | { ok: false; error: string }
> {
  const s = await scoped("lounge.operate")
  if (!s.ok) return s
  const LIMIT = 500
  const [membersRes, settingsRes] = await Promise.all([
    s.supabase
      .from("lounge_members")
      .select(
        "id, member_no, status, plan_id, id_verified_at, rules_version_signed, joined_at, expires_at, ban_reason, " +
          "tenant_customers(full_name, phone), lounge_membership_plans(name)",
      )
      .eq("tenant_id", s.tenantId)
      .order("member_no", { ascending: false })
      .limit(LIMIT + 1),
    s.supabase.from("lounge_settings").select("rules_version").eq("tenant_id", s.tenantId).maybeSingle(),
  ])
  if (membersRes.error || settingsRes.error) {
    console.error("[lounge] listLoungeMembers failed", { tenantId: s.tenantId, members: membersRes.error, settings: settingsRes.error })
    return fail("Couldn't load the members.")
  }
  const rulesVersion = (settingsRes.data as { rules_version?: number } | null)?.rules_version ?? 1
  const rows = (membersRes.data ?? []) as unknown as MemberJoin[]
  const now = Date.now()
  const members: LoungeMemberRow[] = rows.slice(0, LIMIT).map((r) => {
    const customer = one(r.tenant_customers)
    const plan = one(r.lounge_membership_plans)
    let status = (STATUSES as readonly string[]).includes(r.status) ? (r.status as LoungeMemberStatus) : "pending"
    // An active member whose date has passed shows as expired, even before any nightly job runs.
    if (status === "active" && r.expires_at && new Date(r.expires_at).getTime() < now) status = "expired"
    return {
      id: r.id,
      memberNo: r.member_no,
      name: customer?.full_name?.trim() || "No name yet",
      phone: customer?.phone ?? null,
      status,
      planId: r.plan_id,
      planName: plan?.name ?? null,
      idVerifiedAt: r.id_verified_at,
      rulesCurrent: r.rules_version_signed !== null && r.rules_version_signed >= rulesVersion,
      joinedAt: r.joined_at,
      expiresAt: r.expires_at,
      banReason: r.ban_reason,
    }
  })
  return { ok: true, members, truncated: rows.length > LIMIT }
}

async function loadMember(s: Extract<Awaited<ReturnType<typeof scoped>>, { ok: true }>, id: string) {
  if (!UUID_RE.test(id)) return null
  const { data } = await s.supabase
    .from("lounge_members")
    .select("id, status, plan_id, id_verified_at, expires_at")
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  return (data as { id: string; status: string; plan_id: string | null; id_verified_at: string | null; expires_at: string | null } | null) ?? null
}

async function planPeriod(
  s: Extract<Awaited<ReturnType<typeof scoped>>, { ok: true }>,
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
export async function verifyMemberId(input: { memberId: string; kind: IdCheckKind }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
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

/** Put a member on a plan and start a fresh period from today (also how renewals are recorded). */
export async function setMemberPlan(input: { memberId: string; planId: string | null }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const m = await loadMember(s, input.memberId)
  if (!m) return fail("That member wasn't found.")
  if (m.status === "banned" || m.status === "left") return fail("This member can't be changed.")
  const plan = await planPeriod(s, input.planId ?? null)
  if (!plan.ok) return plan

  // Renew from the later of today and the current end date, so renewing early loses no days.
  const base = m.expires_at && new Date(m.expires_at).getTime() > Date.now() ? new Date(m.expires_at) : new Date()
  const expiresAt = plan.period ? addPeriod(base, plan.period).toISOString() : null
  // Only a member whose ID was checked becomes (or stays) active.
  const status: LoungeMemberStatus = m.id_verified_at ? "active" : "pending"
  const { error } = await s.supabase
    .from("lounge_members")
    .update({ plan_id: input.planId ?? null, expires_at: expiresAt, status })
    .eq("id", m.id)
    .eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  return { ok: true }
}

export async function setMemberStatus(input: { memberId: string; action: MemberStatusAction; reason?: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const m = await loadMember(s, input.memberId)
  if (!m) return fail("That member wasn't found.")
  const reason = typeof input.reason === "string" ? input.reason.trim().replace(/\s+/g, " ").slice(0, 200) : ""
  const now = new Date().toISOString()

  let patch: Record<string, unknown>
  switch (input.action) {
    case "suspend":
      if (m.status === "banned" || m.status === "left") return fail("This member can't be suspended.")
      patch = { status: "suspended" }
      break
    case "reinstate":
      if (m.status !== "suspended" && m.status !== "left") return fail("Only suspended members can be reinstated.")
      patch = { status: m.id_verified_at ? "active" : "pending", left_at: null }
      break
    case "ban":
      if (!reason) return fail("Give a reason for the ban.")
      patch = { status: "banned", ban_reason: reason, banned_at: now }
      break
    case "unban":
      if (m.status !== "banned") return fail("This member isn't banned.")
      patch = { status: m.id_verified_at ? "active" : "pending", ban_reason: null, banned_at: null }
      break
    case "leave":
      patch = { status: "left", left_at: now }
      break
    default:
      return fail("Unknown action.")
  }
  const { error } = await s.supabase.from("lounge_members").update(patch).eq("id", m.id).eq("tenant_id", s.tenantId)
  if (error) return fail(error.message)
  return { ok: true }
}
