// app/platform/shisha/actions.ts — platform-admin switch for the Shisha module.
// Server actions are public endpoints, so the platform-admin gate is repeated
// here (the layout check alone is never enough).
"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { invalidateModuleCache } from "@/lib/tenant/modules"
import { invalidateEffectiveCache } from "@/lib/tenant/effective-modules"

// Literal on purpose: independent of MODULE_KEYS.shisha existing in plans.ts.
const SHISHA_MODULE_KEY = "shisha"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(message: string): never {
  redirect(`/platform/shisha?error=${encodeURIComponent(message)}`)
}

/** Switch Shisha on/off for one shop (writes tenant_modules). Shisha is not in
 *  any plan, so this row is the ONLY thing that grants access. */
export async function setShishaEnabledAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const enable = formData.get("enable") === "true"
  if (!UUID.test(tenantId)) fail("Invalid shop.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: tenant, error: tenantError } = await supabase.from("tenants").select("id").eq("id", tenantId).maybeSingle()
  if (tenantError || !tenant) fail("Shop not found.")

  const { data: mod, error: modError } = await supabase.from("modules").select("id").eq("key", SHISHA_MODULE_KEY).maybeSingle()
  if (modError) fail(`Couldn't read the modules table: ${modError.message}`)
  if (!mod) fail("No 'shisha' row in the modules table of the database this app uses. Check the migration ran on the right project.")

  const { data: existing, error: existingError } = await supabase
    .from("tenant_modules")
    .select("enabled")
    .eq("tenant_id", tenantId)
    .eq("module_id", mod.id)
    .maybeSingle()
  if (existingError) fail(existingError.message)

  const { error } = existing
    ? await supabase.from("tenant_modules").update({ enabled: enable }).eq("tenant_id", tenantId).eq("module_id", mod.id)
    : await supabase.from("tenant_modules").insert([{ tenant_id: tenantId, module_id: mod.id, enabled: enable }])
  if (error) fail(error.message)

  // WhatsApp caches module lookups for a few seconds; drop this shop's entry so
  // the instance that handled the toggle sees it straight away.
  invalidateModuleCache(tenantId, SHISHA_MODULE_KEY)
  invalidateEffectiveCache(tenantId)

  revalidatePath("/platform/shisha")
}

// ---------------------------------------------------------------------------------------------
// Shisha billing plans (shisha_plans). Money is typed in rands on the page and stored as cents.
// Changing a plan's prices applies to every shop on it from the next invoice run.
// ---------------------------------------------------------------------------------------------

const PLAN_KEY_RE = /^[a-z][a-z0-9_]{1,30}$/

/** "49.90" or "49,90" rands -> 4990 cents. Empty = 0. Anything else is refused. */
function randsField(formData: FormData, name: string, label: string): number {
  const raw = String(formData.get(name) ?? "").trim().replace(",", ".")
  if (raw === "") return 0
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) fail(`${label} must be an amount in rands, 0 or more.`)
  return Math.round(n * 100)
}

/** A whole number, 0 or more. Empty = 0. */
function countField(formData: FormData, name: string, label: string): number {
  const raw = String(formData.get(name) ?? "").trim()
  if (raw === "") return 0
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0 || n > 1_000_000) fail(`${label} must be a whole number, 0 or more.`)
  return n
}

/** Puts a shop on a Shisha plan (tenants.shisha_plan_key). Only an active plan can be chosen. */
export async function setShishaPlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const planKey = String(formData.get("planKey") ?? "")
  if (!UUID.test(tenantId)) fail("Invalid shop.")
  if (!PLAN_KEY_RE.test(planKey)) fail("Invalid plan.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: plan, error: planError } = await supabase.from("shisha_plans").select("key, is_active").eq("key", planKey).maybeSingle()
  if (planError) fail(planError.message)
  if (!plan) fail("That plan doesn't exist.")
  if (!(plan as { is_active: boolean }).is_active) fail("That plan is switched off. Switch it on first.")

  const { error } = await supabase.from("tenants").update({ shisha_plan_key: planKey }).eq("id", tenantId)
  if (error) fail(error.message)

  revalidatePath("/platform/shisha")
}

/** Saves one plan's name, description, prices and allowances. Pay as you go has no prices of its own and can't be edited here. */
export async function saveShishaPlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const key = String(formData.get("key") ?? "")
  if (!PLAN_KEY_RE.test(key)) fail("Invalid plan.")
  const name = String(formData.get("name") ?? "").trim()
  if (name.length < 2 || name.length > 40) fail("Give the plan a name of 2 to 40 characters.")
  const description = String(formData.get("description") ?? "").trim().slice(0, 300)

  const update = {
    name,
    description,
    price_cents: randsField(formData, "price", "Monthly fee"),
    included_staff: countField(formData, "includedStaff", "Included staff"),
    extra_staff_price_cents: randsField(formData, "extraStaffPrice", "Extra staff price"),
    included_uses: countField(formData, "includedUses", "Included sessions and refills"),
    session_overage_cents: randsField(formData, "sessionOverage", "Price per extra session"),
    refill_overage_cents: randsField(formData, "refillOverage", "Price per extra refill"),
    is_active: formData.get("isActive") === "on",
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: existing, error: readError } = await supabase.from("shisha_plans").select("key, is_pay_as_you_go").eq("key", key).maybeSingle()
  if (readError) fail(readError.message)
  if (!existing) fail("That plan doesn't exist.")
  if ((existing as { is_pay_as_you_go: boolean }).is_pay_as_you_go) fail("Pay as you go has no prices of its own: its rates are set at Platform > Pricing.")

  const { error } = await supabase.from("shisha_plans").update(update).eq("key", key)
  if (error) fail(error.message)

  revalidatePath("/platform/shisha")
}

/** Adds an empty plan. It starts switched off (shops can't be put on it) until you price it and switch it on. */
export async function addShishaPlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const key = String(formData.get("key") ?? "").trim().toLowerCase()
  const name = String(formData.get("name") ?? "").trim()
  if (!PLAN_KEY_RE.test(key)) fail("The plan code must start with a letter and use only a-z, 0-9 and _ (2 to 31 characters).")
  if (name.length < 2 || name.length > 40) fail("Give the plan a name of 2 to 40 characters.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: existing } = await supabase.from("shisha_plans").select("key").eq("key", key).maybeSingle()
  if (existing) fail("A plan with that code already exists.")

  const { data: last } = await supabase.from("shisha_plans").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle()
  const sortOrder = ((last as { sort_order: number } | null)?.sort_order ?? 0) + 10

  const { error } = await supabase.from("shisha_plans").insert([{ key, name, description: "", is_pay_as_you_go: false, sort_order: sortOrder, is_active: false }])
  if (error) fail(error.message)

  revalidatePath("/platform/shisha")
}
