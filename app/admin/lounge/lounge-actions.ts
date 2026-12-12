// app/admin/lounge/lounge-actions.ts
"use server"

/**
 * Admin Server Actions for the Lounge module: settings, owner terms, membership plans.
 * Same guard as app/admin/shisha: requireTenantPermission() proves the signed-in person holds the
 * key for THEIR tenant (tenantId comes from the membership, never the client), then the lounge
 * module must be switched on. Every query is scoped with .eq("tenant_id", ...) because these run
 * on the service-role client and RLS is not protecting them.
 *
 * Until the owner accepts the terms (acceptLoungeTerms), everything except loading settings and
 * accepting is refused, so a tenant can't run the lounge before taking responsibility for it.
 */

import { fail, scoped, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"
import {
  LOUNGE_TERMS_TEXT,
  LOUNGE_TERMS_VERSION,
  PLAN_PERIODS,
  rowToLoungeSettings,
  validateLoungeSettings,
  type LoungePlan,
  type LoungeSettings,
  type PlanPeriod,
} from "./lounge-types"

// ---- settings ---------------------------------------------------------------

export async function loadLoungeSettings(): Promise<
  | { ok: true; settings: LoungeSettings; plans: LoungePlan[]; termsText: string; termsVersion: number }
  | { ok: false; error: string }
> {
  const s = await scoped("lounge.view")
  if (!s.ok) return s
  const [settingsRes, plansRes] = await Promise.all([
    s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle(),
    s.supabase
      .from("lounge_membership_plans")
      .select("id, name, description, price, period, guests_allowed, is_active")
      .eq("tenant_id", s.tenantId)
      .is("archived_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ])
  if (settingsRes.error || plansRes.error) {
    console.error("[lounge] loadLoungeSettings failed", { tenantId: s.tenantId, settings: settingsRes.error, plans: plansRes.error })
    return fail("Couldn't load the lounge settings.")
  }
  const plans: LoungePlan[] = ((plansRes.data ?? []) as unknown as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: typeof r.description === "string" ? r.description : null,
    price: Number(r.price),
    period: (PLAN_PERIODS as readonly string[]).includes(String(r.period)) ? (r.period as PlanPeriod) : "month",
    guestsAllowed: Number(r.guests_allowed),
    isActive: r.is_active === true,
  }))
  return {
    ok: true,
    settings: rowToLoungeSettings(settingsRes.data as Record<string, unknown> | null),
    plans,
    termsText: LOUNGE_TERMS_TEXT,
    termsVersion: LOUNGE_TERMS_VERSION,
  }
}

export async function acceptLoungeTerms(): Promise<LoungeActionResult> {
  const s = await scoped("lounge.manage")
  if (!s.ok) return s
  const { error } = await s.supabase.from("lounge_settings").upsert(
    [{ tenant_id: s.tenantId, terms_accepted_at: new Date().toISOString(), terms_accepted_by: s.actorId }],
    { onConflict: "tenant_id" },
  )
  if (error) return fail(error.message)
  return { ok: true }
}

export async function saveLoungeSettings(input: LoungeSettings): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!input || typeof input !== "object") return fail("Invalid settings.")
  const problem = validateLoungeSettings(input)
  if (problem) return fail(problem)

  // Changing the rules text starts a new version: members must sign it again.
  const { data: current, error: currentError } = await s.supabase
    .from("lounge_settings")
    .select("rules_text, rules_version")
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  if (currentError) return fail("Couldn't save. Please try again.")
  const before = current as { rules_text?: string | null; rules_version?: number } | null
  const rulesText = input.rulesText.trim()
  const changed = (before?.rules_text ?? "") !== rulesText
  const rulesVersion = (before?.rules_version ?? 1) + (changed && rulesText ? 1 : 0)

  const { error } = await s.supabase.from("lounge_settings").upsert(
    [
      {
        tenant_id: s.tenantId,
        min_age: input.minAge,
        capacity: input.capacity,
        block_at_capacity: input.blockAtCapacity,
        last_call: input.lastCall,
        retention_days: input.retentionDays,
        id_prefix: input.idPrefix.trim().toUpperCase(),
        rules_text: rulesText || null,
        rules_version: rulesVersion,
        labels: input.labels,
        hours: input.hours,
        door: input.door,
        pass: input.pass,
        messages: input.messages,
        floor: input.floor,
      },
    ],
    { onConflict: "tenant_id" },
  )
  if (error) return fail(error.message)
  return { ok: true }
}

// ---- membership plans -------------------------------------------------------

export interface PlanInput {
  name: string
  description: string | null
  price: number
  period: PlanPeriod
  guestsAllowed: number
  isActive: boolean
}

function cleanPlan(input: PlanInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : ""
  if (!name || name.length > 40) return fail("Plan name is 1 to 40 characters.")
  const description = typeof input.description === "string" ? input.description.trim() : ""
  if (description.length > 200) return fail("Description can be up to 200 characters.")
  if (typeof input.price !== "number" || !Number.isFinite(input.price) || input.price < 0 || input.price > 100_000) {
    return fail("Price must be between 0 and 100000.")
  }
  if (!PLAN_PERIODS.includes(input.period)) return fail("Pick how often the plan renews.")
  if (!Number.isInteger(input.guestsAllowed) || input.guestsAllowed < 0 || input.guestsAllowed > 20) return fail("Guests allowed is 0 to 20.")
  return {
    ok: true,
    row: {
      name,
      description: description || null,
      price: Math.round(input.price * 100) / 100,
      period: input.period,
      guests_allowed: input.guestsAllowed,
      is_active: input.isActive === true,
    },
  }
}

export async function addLoungePlan(input: PlanInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  const clean = cleanPlan(input)
  if (!clean.ok) return clean
  const { error } = await s.supabase.from("lounge_membership_plans").insert([{ tenant_id: s.tenantId, ...clean.row }])
  if (error) return fail(error.message)
  return { ok: true }
}

export async function updateLoungePlan(id: string, input: PlanInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(id)) return fail("That plan wasn't found.")
  const clean = cleanPlan(input)
  if (!clean.ok) return clean
  const { data, error } = await s.supabase
    .from("lounge_membership_plans")
    .update(clean.row)
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("That plan wasn't found.")
  return { ok: true }
}

/** Plans are archived, never deleted: members keep the plan they joined on. */
export async function archiveLoungePlan(id: string): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.manage")
  if (!s.ok) return s
  if (!UUID_RE.test(id)) return fail("That plan wasn't found.")
  const { data, error } = await s.supabase
    .from("lounge_membership_plans")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("id", id)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .select("id")
  if (error) return fail(error.message)
  if (!data || data.length === 0) return fail("That plan wasn't found.")
  return { ok: true }
}
