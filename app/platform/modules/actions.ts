// app/platform/modules/actions.ts — platform-admin on/off switch for the
// modules that are switchable per shop. Server actions are public endpoints,
// so the platform-admin gate is repeated here.
"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { invalidateModuleCache } from "@/lib/tenant/modules"
import { invalidateEffectiveCache } from "@/lib/tenant/effective-modules"
import { ORDER_MODULE_KEY, STANDARD_PLAN_KEY } from "@/lib/services/order-plans"
import { EVENT_MODULE_KEY } from "@/lib/services/event-plans"

// ONLY these can be switched. Everything else is decided by the shop's plan
// (plan_modules), where a tenant_modules row would do nothing. Keep in sync
// with SWITCHABLE in ./page.tsx and with PRODUCT_KEYS / ADDON_KEYS in
// lib/services/plans.ts.
const SWITCHABLE_KEYS = [
  // products
  "booking", "queue", "shisha", "lounge", "staff", "orders", "wallet", "events",
  // add-ons that sit under a product (see FAMILIES in ./page.tsx)
  "stock_take", "barcode_labels", // under orders
  "shifts", "payroll", "staff_clock_in", "whatsapp", // under staff
  "box_office", "vvip", // under events
  "kiosk", "display", // under booking / queue
  "shisha_monitor", "shisha_pos", // under shisha
  "pos", // under booking / queue
  // standalone extras
  "custom_domain",
  "web", // ZozoWeb: tenant website (standalone; templates read shisha, events or booking data)
] as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(message: string): never {
  redirect(`/platform/modules?error=${encodeURIComponent(message)}`)
}

export async function setTenantModuleAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const moduleKey = String(formData.get("moduleKey") ?? "")
  const enable = formData.get("enable") === "true"

  if (!UUID.test(tenantId)) fail("Invalid shop.")
  if (!(SWITCHABLE_KEYS as readonly string[]).includes(moduleKey)) {
    fail("That module is set by the shop's plan and can't be switched here.")
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: tenant, error: tenantError } = await supabase.from("tenants").select("id").eq("id", tenantId).maybeSingle()
  if (tenantError) fail(`Couldn't read the shop: ${tenantError.message}`)
  if (!tenant) fail("Shop not found.")

  const { data: mod, error: modError } = await supabase.from("modules").select("id").eq("key", moduleKey).maybeSingle()
  if (modError) fail(`Couldn't read the modules table: ${modError.message}`)
  if (!mod) fail(`Module '${moduleKey}' isn't registered in the modules table.`)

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
  invalidateModuleCache(tenantId, moduleKey)
  invalidateEffectiveCache(tenantId)

  revalidatePath("/platform/modules")
  revalidatePath("/platform/shisha")
}

/** Set a shop's own cap on active staff (tenants.staff_limit). Blank = no cap.
 *  Lowering it below the current head-count doesn't remove anyone; it only
 *  blocks adding or reactivating staff until the count is back under the cap
 *  (see staffLimitError in lib/services/plans.ts). */
export async function setStaffLimitAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const raw = String(formData.get("staffLimit") ?? "").trim()
  if (!UUID.test(tenantId)) fail("Invalid shop.")

  let limit: number | null = null
  if (raw !== "") {
    limit = Number(raw)
    if (!Number.isInteger(limit) || limit < 1 || limit > 10000) fail("Staff cap must be a whole number from 1 up, or blank for no cap.")
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data, error } = await supabase.from("tenants").update({ staff_limit: limit }).eq("id", tenantId).select("id").maybeSingle()
  if (error) fail(error.message)
  if (!data) fail("Shop not found.")

  revalidatePath("/platform/modules")
}

/** Put a shop on a billing plan (Standard, Plus or Pro) for Order or Event Management. "standard" removes the
 *  assignment (Standard is the default, billed from order_billing_rates / event_billing_rates). The whole month is
 *  billed on the plan the shop is on when the invoice runs on the 1st, so change a shop's plan before then if the
 *  new terms should apply to last month. */
export async function setProductPlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const moduleKey = String(formData.get("moduleKey") ?? "")
  const planKey = String(formData.get("planKey") ?? "")
  if (!UUID.test(tenantId)) fail("Invalid shop.")
  if (moduleKey !== ORDER_MODULE_KEY && moduleKey !== EVENT_MODULE_KEY) fail("That product has no billing plans.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  if (planKey === STANDARD_PLAN_KEY) {
    const { error } = await supabase.from("tenant_product_plans").delete().eq("tenant_id", tenantId).eq("module_key", moduleKey)
    if (error) fail(error.message)
  } else {
    const { data: plan, error: planError } = await supabase.from("product_plans").select("key").eq("module_key", moduleKey).eq("key", planKey).eq("is_active", true).maybeSingle()
    if (planError) fail(planError.message)
    if (!plan) fail("That plan doesn't exist or is switched off.")
    const { error } = await supabase
      .from("tenant_product_plans")
      .upsert([{ tenant_id: tenantId, module_key: moduleKey, plan_key: planKey, assigned_at: new Date().toISOString() }], { onConflict: "tenant_id,module_key" })
    if (error) fail(error.message)
  }

  revalidatePath("/platform/modules")
}
