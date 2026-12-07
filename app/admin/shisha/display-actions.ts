// app/admin/shisha/display-actions.ts
"use server"

/**
 * Admin actions for the Shisha TV display settings (the right-hand drawer).
 * Same guard as ./actions.ts: shisha.manage for THEIR tenant (tenantId comes
 * from the membership, never the client) + the shisha module switched on.
 * Kept in its own file because `scoped()` in actions.ts is private, and a
 * "use server" file must not export helpers that would become callable actions.
 */

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { MODULE_KEYS, isTenantModuleEnabled, tenantHasModule } from "@/lib/services/plans"
import {
  displayLabelMax,
  DISPLAY_TICKER_MAX,
  DISPLAY_TITLE_MAX,
  SHISHA_DISPLAY_LABELS,
  SHISHA_DISPLAY_SELECT,
  FEATURED_NOTE_MAX,
  isHex6,
  isUuid,
  shishaScreensError,
  normalizeShishaDisplaySettings,
  rowToShishaDisplaySettings,
  shishaDisplaySettingsToRow,
  type ShishaDisplaySettings,
} from "./shisha-display-types"
import type { ShishaActionResult } from "./shisha-types"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Scoped = { ok: true; supabase: ServerClient; tenantId: string } | { ok: false; error: string }

async function scopedManage(): Promise<Scoped> {
  const check = await requireTenantPermission("shisha.manage")
  if (!check.ok) return { ok: false, error: check.error }

  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }

  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return { ok: false, error: "Shisha isn't switched on for your business." }
  }
  // The TV monitor is an add-on of Shisha (platform admin > Modules > Shisha monitor).
  if (!(await isModuleEnabled(tenantId, "shisha_monitor"))) {
    return { ok: false, error: "The Shisha monitor isn't switched on for your business." }
  }
  return { ok: true, supabase, tenantId }
}

export type ShishaDisplayAdminState = {
  settings: ShishaDisplaySettings
  tenantSlug: string
  /** Custom background colours need the 'branding' module (same rule as the queue display). */
  canCustomizeBranding: boolean
  /** Flavours that can be picked as the Featured blend (available, not archived). */
  products: Array<{ id: string; name: string }>
}

export async function loadShishaDisplaySettings(): Promise<
  ({ ok: true } & ShishaDisplayAdminState) | { ok: false; error: string }
> {
  const s = await scopedManage()
  if (!s.ok) return s
  try {
    const [settingsRes, tenantRes, canCustomizeBranding, productsRes] = await Promise.all([
      s.supabase.from("shisha_display_settings").select(SHISHA_DISPLAY_SELECT).eq("tenant_id", s.tenantId).maybeSingle(),
      s.supabase.from("tenants").select("slug").eq("id", s.tenantId).maybeSingle(),
      tenantHasModule(s.supabase, s.tenantId, MODULE_KEYS.branding).catch(() => false),
      s.supabase
        .from("shisha_products")
        .select("id, name")
        .eq("tenant_id", s.tenantId)
        .eq("is_available", true)
        .is("archived_at", null)
        .order("name", { ascending: true }),
    ])
    if (productsRes.error) throw new Error(productsRes.error.message)
    if (settingsRes.error) throw new Error(settingsRes.error.message)
    if (tenantRes.error || !tenantRes.data) throw new Error(tenantRes.error?.message ?? "Tenant not found")

    return {
      ok: true,
      settings: rowToShishaDisplaySettings(settingsRes.data as unknown as Record<string, unknown> | null),
      tenantSlug: (tenantRes.data as { slug: string }).slug,
      canCustomizeBranding,
      products: ((productsRes.data ?? []) as unknown as Array<{ id: string; name: string }>).map((p) => ({ id: p.id, name: p.name })),
    }
  } catch (err) {
    console.error("[shisha] loadShishaDisplaySettings failed", { tenantId: s.tenantId, error: err })
    return { ok: false, error: "Couldn't load the display settings." }
  }
}

const BOOLEAN_KEYS = [
  "isEnabled",
  "showBoardScreen",
  "showLoungeScreen",
  "showLiveOrdersScreen",
  "showStats",
  "showFlavour",
  "showStation",
  "showCustomerName",
  "showFreeDevices",
  "showClock",
  "showTicker",
  "showMenu",
  "showFlavoursScreen",
  "showFlavourPrices",
  "timeUpAlertEnabled",
] as const

export async function updateShishaDisplaySettings(input: ShishaDisplaySettings): Promise<ShishaActionResult> {
  const s = await scopedManage()
  if (!s.ok) return s

  // The input comes from the browser: re-check every field, don't trust the types.
  if (!input || typeof input !== "object") return { ok: false, error: "Invalid settings." }
  for (const key of BOOLEAN_KEYS) {
    if (typeof input[key] !== "boolean") return { ok: false, error: "Invalid settings." }
  }
  if (input.theme !== "dark" && input.theme !== "light" && input.theme !== "custom") {
    return { ok: false, error: "Pick a colour theme." }
  }
  // Screens to show: at least one on, and a sane time for every screen that is on.
  const screensError = shishaScreensError(input)
  if (screensError) return { ok: false, error: screensError }
  // A switched-off screen's timing is never shown, so don't let a stray value block the save: store a safe one.
  for (const key of ["rotateBoardSeconds", "rotateLoungeSeconds", "flavoursSeconds", "liveOrdersSeconds"] as const) {
    if (!Number.isInteger(input[key]) || input[key] < 5 || input[key] > 300) input[key] = 20
  }
  if (input.sort !== "code" && input.sort !== "urgency") return { ok: false, error: "Pick a sort order." }
  if (!Number.isInteger(input.timeUpAlertSeconds) || input.timeUpAlertSeconds < 3 || input.timeUpAlertSeconds > 60) {
    return { ok: false, error: "Alert duration must be a whole number between 3 and 60 seconds." }
  }

  const value = normalizeShishaDisplaySettings(input)

  const tooLong = (v: string | null, max: number, name: string) =>
    v !== null && v.length > max ? `${name} is too long (${max} characters max).` : null
  const lengthError =
    tooLong(value.title, DISPLAY_TITLE_MAX, "The heading") ??
    tooLong(value.tickerText, DISPLAY_TICKER_MAX, "The ticker message") ??
    tooLong(value.featuredNote, FEATURED_NOTE_MAX, "The featured blend note") ??
    SHISHA_DISPLAY_LABELS.map((l) => tooLong(value.labels[l.key], displayLabelMax(l), `"${l.title}"`)).find(Boolean) ??
    null
  if (lengthError) return { ok: false, error: lengthError }

  // The featured blend must be one of THIS tenant's flavours (the id comes from the browser).
  if (value.featuredProductId !== null) {
    if (!isUuid(value.featuredProductId)) return { ok: false, error: "Pick a flavour from the list." }
    const { data: product, error: productError } = await s.supabase
      .from("shisha_products")
      .select("id")
      .eq("id", value.featuredProductId)
      .eq("tenant_id", s.tenantId)
      .maybeSingle()
    if (productError) return { ok: false, error: "Couldn't check the featured flavour." }
    if (!product) return { ok: false, error: "That flavour doesn't exist any more. Pick another." }
  }

  if (value.theme === "custom") {
    if (!isHex6(value.backgroundColor)) return { ok: false, error: "Use a 6-digit background colour like #15110D." }
    if (!(await tenantHasModule(s.supabase, s.tenantId, MODULE_KEYS.branding).catch(() => false))) {
      return { ok: false, error: "Custom background colours are a Business plan feature." }
    }
  }

  const { error } = await s.supabase
    .from("shisha_display_settings")
    .upsert([{ tenant_id: s.tenantId, ...shishaDisplaySettingsToRow(value) }], { onConflict: "tenant_id" })
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}
