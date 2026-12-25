// app/admin/shisha/price-rule-actions.ts
"use server"

/**
 * Server Actions for Shisha happy hour rules ("20% off Mon-Thu 14:00-19:00").
 *
 * Same guard as ./actions.ts: the signed-in person must hold the permission for THEIR tenant (tenantId
 * comes from the membership, never from the client) and the Shisha module must be on. Reading needs
 * shisha.view; changing rules needs shisha.manage. Every query is scoped with .eq("tenant_id", ...)
 * because these run on the service-role client.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"
import { PRICE_RULE_COLUMNS, rowToPriceRule, type PriceRule } from "@/lib/services/shisha-happy-hour"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PriceRuleInput = {
  name: string
  days: number[]
  startMinute: number
  endMinute: number
  percentOff: number
  /** null or empty = every flavour */
  productIds: string[] | null
  isActive: boolean
}

export type PriceRuleResult = { ok: true } | { ok: false; error: string }
export type PriceRuleListResult = { ok: true; rules: PriceRule[] } | { ok: false; error: string }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

async function scoped(permission: PermissionKey) {
  const check = await requireTenantPermission(permission)
  if (!check.ok) return { ok: false as const, error: check.error }
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false as const, error: "Supabase isn't configured." }
  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return { ok: false as const, error: "Shisha isn't switched on for your business." }
  }
  return { ok: true as const, supabase, tenantId }
}

export async function listPriceRules(): Promise<PriceRuleListResult> {
  const s = await scoped("shisha.view")
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("shisha_price_rules")
    .select(PRICE_RULE_COLUMNS)
    .eq("tenant_id", s.tenantId)
    .is("archived_at", null)
    .order("created_at", { ascending: true })
  if (error) return fail("Couldn't load happy hour rules.")
  return { ok: true, rules: ((data ?? []) as unknown as Record<string, unknown>[]).map(rowToPriceRule) }
}

async function clean(
  s: { supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>; tenantId: string },
  input: PriceRuleInput,
): Promise<{ ok: true; row: Record<string, unknown> } | { ok: false; error: string }> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 60) : ""
  if (!name) return fail("Give the happy hour a name, like \"Weekday happy hour\".")
  const days = Array.isArray(input.days) ? Array.from(new Set(input.days.map(Number))) : []
  if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return fail("Pick at least one day.")
  const start = Number(input.startMinute)
  const end = Number(input.endMinute)
  if (!Number.isInteger(start) || start < 0 || start > 1439) return fail("Start time isn't valid.")
  if (!Number.isInteger(end) || end < 1 || end > 1440) return fail("End time isn't valid.")
  if (start === end) return fail("Start and end time can't be the same.")
  const percent = Number(input.percentOff)
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return fail("Discount must be more than 0% and at most 100%.")

  let productIds: string[] | null = null
  if (Array.isArray(input.productIds) && input.productIds.length > 0) {
    const ids = Array.from(new Set(input.productIds))
    if (ids.length > 200 || ids.some((id) => typeof id !== "string" || !UUID_RE.test(id))) return fail("Flavour list isn't valid.")
    const { data, error } = await s.supabase.from("shisha_products").select("id").eq("tenant_id", s.tenantId).in("id", ids)
    if (error) return fail("Couldn't check the flavours. Please try again.")
    if ((data ?? []).length !== ids.length) return fail("One of the flavours wasn't found.")
    productIds = ids
  }
  return {
    ok: true,
    row: {
      name,
      days: days.sort((a, b) => a - b),
      start_minute: start,
      end_minute: end,
      percent_off: Math.round(percent * 100) / 100,
      product_ids: productIds,
      is_active: input.isActive !== false,
    },
  }
}

export async function createPriceRule(input: PriceRuleInput): Promise<PriceRuleResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  const c = await clean(s, input)
  if (!c.ok) return c
  const { error } = await s.supabase.from("shisha_price_rules").insert({ ...c.row, tenant_id: s.tenantId })
  if (error) return fail("Couldn't save the happy hour. Please try again.")
  return { ok: true }
}

export async function updatePriceRule(id: string, input: PriceRuleInput): Promise<PriceRuleResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (typeof id !== "string" || !UUID_RE.test(id)) return fail("Happy hour not found.")
  const c = await clean(s, input)
  if (!c.ok) return c
  const { data, error } = await s.supabase
    .from("shisha_price_rules")
    .update(c.row)
    .eq("tenant_id", s.tenantId)
    .eq("id", id)
    .is("archived_at", null)
    .select("id")
  if (error) return fail("Couldn't save the happy hour. Please try again.")
  if (!data || data.length === 0) return fail("Happy hour not found.")
  return { ok: true }
}

export async function setPriceRuleActive(id: string, isActive: boolean): Promise<PriceRuleResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (typeof id !== "string" || !UUID_RE.test(id)) return fail("Happy hour not found.")
  const { error } = await s.supabase
    .from("shisha_price_rules")
    .update({ is_active: isActive === true })
    .eq("tenant_id", s.tenantId)
    .eq("id", id)
    .is("archived_at", null)
  if (error) return fail("Couldn't update the happy hour. Please try again.")
  return { ok: true }
}

/** Removing a rule keeps it in the database (archived) so old sessions can still show which rule priced them. */
export async function archivePriceRule(id: string): Promise<PriceRuleResult> {
  const s = await scoped("shisha.manage")
  if (!s.ok) return s
  if (typeof id !== "string" || !UUID_RE.test(id)) return fail("Happy hour not found.")
  const { error } = await s.supabase
    .from("shisha_price_rules")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("tenant_id", s.tenantId)
    .eq("id", id)
    .is("archived_at", null)
  if (error) return fail("Couldn't remove the happy hour. Please try again.")
  return { ok: true }
}
