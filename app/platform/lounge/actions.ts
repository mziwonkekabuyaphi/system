// app/platform/lounge/actions.ts — platform-admin actions for Lounge billing plans (lounge_billing_plans).
// Server actions are public endpoints, so requirePlatformAdmin() runs FIRST in every one.
// Money is typed in rands on the page and stored as cents. Changing a plan's prices applies to every shop on it
// from the next invoice run. (Switching the Lounge module on or off is done at Platform > Modules & add-ons.)
"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { LOUNGE_TV_ADDON_KEYS } from "@/lib/services/lounge-tv"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PLAN_KEY_RE = /^[a-z][a-z0-9_]{1,30}$/

function fail(message: string): never {
  redirect(`/platform/lounge?error=${encodeURIComponent(message)}`)
}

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

/** Puts a shop on a Lounge plan (tenants.lounge_plan_key). Only an active plan can be chosen. */
export async function setLoungePlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const tenantId = String(formData.get("tenantId") ?? "")
  const planKey = String(formData.get("planKey") ?? "")
  if (!UUID.test(tenantId)) fail("Invalid shop.")
  if (!PLAN_KEY_RE.test(planKey)) fail("Invalid plan.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: plan, error: planError } = await supabase.from("lounge_billing_plans").select("key, is_active").eq("key", planKey).maybeSingle()
  if (planError) fail(planError.message)
  if (!plan) fail("That plan doesn't exist.")
  if (!(plan as { is_active: boolean }).is_active) fail("That plan is switched off. Switch it on first.")

  const { error } = await supabase.from("tenants").update({ lounge_plan_key: planKey }).eq("id", tenantId)
  if (error) fail(error.message)

  revalidatePath("/platform/lounge")
}

/** Saves one plan's name, description, prices and allowances. */
export async function saveLoungePlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const key = String(formData.get("key") ?? "")
  if (!PLAN_KEY_RE.test(key)) fail("Invalid plan.")
  const name = String(formData.get("name") ?? "").trim()
  if (name.length < 2 || name.length > 40) fail("Give the plan a name of 2 to 40 characters.")

  const update = {
    name,
    description: String(formData.get("description") ?? "").trim().slice(0, 300),
    price_cents: randsField(formData, "price", "Monthly fee"),
    included_staff: countField(formData, "includedStaff", "Included staff"),
    extra_staff_price_cents: randsField(formData, "extraStaffPrice", "Extra staff price"),
    included_members: countField(formData, "includedMembers", "Included active members"),
    member_overage_cents: randsField(formData, "memberOverage", "Price per extra member"),
    // Only known add-on keys are stored, so a tampered form can't write anything else.
    included_addons: formData.getAll("includedAddons").map(String).filter((k) => LOUNGE_TV_ADDON_KEYS.includes(k)),
    is_active: formData.get("isActive") === "on",
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: existing, error: readError } = await supabase.from("lounge_billing_plans").select("key").eq("key", key).maybeSingle()
  if (readError) fail(readError.message)
  if (!existing) fail("That plan doesn't exist.")
  // Starter is where every shop starts and where a shop with a missing plan falls back to: it must stay available.
  if (key === "starter" && !update.is_active) fail("Starter can't be switched off: it is where new shops start.")

  const { error } = await supabase.from("lounge_billing_plans").update(update).eq("key", key)
  if (error) fail(error.message)

  revalidatePath("/platform/lounge")
}

/** Adds an empty plan. It starts switched off (shops can't be put on it) until you price it and switch it on. */
export async function addLoungePlanAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin()

  const key = String(formData.get("key") ?? "").trim().toLowerCase()
  const name = String(formData.get("name") ?? "").trim()
  if (!PLAN_KEY_RE.test(key)) fail("The plan code must start with a letter and use only a-z, 0-9 and _ (2 to 31 characters).")
  if (name.length < 2 || name.length > 40) fail("Give the plan a name of 2 to 40 characters.")

  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")

  const { data: existing } = await supabase.from("lounge_billing_plans").select("key").eq("key", key).maybeSingle()
  if (existing) fail("A plan with that code already exists.")

  const { data: last } = await supabase.from("lounge_billing_plans").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle()
  const sortOrder = ((last as { sort_order: number } | null)?.sort_order ?? 0) + 10

  const { error } = await supabase.from("lounge_billing_plans").insert([{ key, name, description: "", sort_order: sortOrder, is_active: false }])
  if (error) fail(error.message)

  revalidatePath("/platform/lounge")
}
