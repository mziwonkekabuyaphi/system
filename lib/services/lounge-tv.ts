// lib/services/lounge-tv.ts
//
// Which Lounge TV screens a shop's plan includes. The TV is part of the plan, not a separately priced
// add-on: a shop with Lounge (see isLoungeEnabled) gets both screens.
//
//   lounge_tv_floor  the Floor board: every pod with a countdown ring, by zone
//   lounge_tv_door   the Door welcome screen: capacity, hours, house rules
//
// Plain constants plus one server loader. The public display route and the Settings drawer both call
// getLoungeTvAccess(), so the plan check lives in exactly one place.

import type { SupabaseClient } from "@supabase/supabase-js"

import { isLoungeEnabled } from "./plans"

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

/** Every shop with Lounge gets both TV screens. */
export async function getLoungeTvAccess(supabase: SupabaseClient, tenantId: string): Promise<LoungeTvAccess> {
  const on = await isLoungeEnabled(supabase, tenantId)
  return { planKey: "shisha", planName: "Shisha", screens: on ? loungeTvScreens(LOUNGE_TV_ADDON_KEYS) : [] }
}
