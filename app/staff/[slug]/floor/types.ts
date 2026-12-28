import type { ShishaActionResult, ShishaSnapshot } from "@/app/admin/shisha/shisha-types"

export type Fail = { ok: false; error: string; signedOut?: boolean }
export type FloorLoad = { ok: true; snap: ShishaSnapshot; timezone: string } | Fail
export type FloorSent = Extract<ShishaActionResult, { ok: true }> | Fail
