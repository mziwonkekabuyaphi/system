import type { ShishaActionResult, ShishaSnapshot } from "@/app/admin/shisha/shisha-types"

export type Fail = { ok: false; error: string; signedOut?: boolean; locked?: boolean }
export type CounterLoad = { ok: true; snap: ShishaSnapshot; timezone: string } | Fail
export type CounterSent = Extract<ShishaActionResult, { ok: true }> | Fail
export type Plain = { ok: true } | Fail
