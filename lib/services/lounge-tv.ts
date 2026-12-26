// lib/services/lounge-tv.ts
//
// Which Lounge TV screens a shop's plan includes. The TV is part of the plan, not a separately priced
// add-on, so there is no rate in lib/services/addons.ts and no invoice line: the plan row
// (lounge_billing_plans.included_addons, set at Platform > Lounge) is the only switch.
//
//   lounge_tv_floor  the Floor board: every pod with a countdown ring, by zone
//   lounge_tv_door   the Door welcome screen: capacity, hours, house rules
//
// Plain constants plus one server loader. The public display route and the Settings drawer both call
// getLoungeTvAccess(), so the plan check lives in exactly one place.

import type { SupabaseClient } from "@supabase/supabase-js"

import { getTenantLoungePlan } from "./plans"

export type LoungeTvScreen = "floor" | "door"

export const LOUNGE_TV_ADDONS = [
  { key: "lounge_tv_floor", screen: "floor", label: "Floor board" },
  { key: "lounge_tv_door", screen: "door", label: "Door welcome" },
] as const satisfies ReadonlyArray<{ key: string; screen: LoungeTvScreen; label: string }>

export const LOUNGE_TV_ADDON_KEYS: string[] = LOUNGE_TV_ADDONS.map((a) => a.key)

/** The screens a plan includes, in display order. */
export function loungeTvScreens(includedAddons: readonly string[]): LoungeTvScreen[] {
  return LOUNGE_TV_ADDONS.filter((a) => includedAddons.includes(a.key)).map((a) => a.screen)
}

/** "Floor board and Door welcome" / "Floor board" / "" (nothing included). For the plan cards. */
export function tvSummary(includedAddons: readonly string[]): string {
  return LOUNGE_TV_ADDONS.filter((a) => includedAddons.includes(a.key)).map((a) => a.label).join(" and ")
}

export interface LoungeTvAccess {
  planKey: string
  planName: string
  /** Screens the plan includes. Empty = no TV on this plan (Starter). */
  screens: LoungeTvScreen[]
}

/** What the shop's Lounge plan lets its TV show. Throws like getTenantLoungePlan if the plan can't be read. */
export async function getLoungeTvAccess(supabase: SupabaseClient, tenantId: string): Promise<LoungeTvAccess> {
  const plan = await getTenantLoungePlan(supabase, tenantId)
  return { planKey: plan.key, planName: plan.name, screens: loungeTvScreens(plan.includedAddons) }
}
