"use server"

// Staff phone shisha counter. Every action re-checks: paired phone, active staff member, "counter" ticked,
// Staff Management and Shisha switched on, and (except unlocking) that the holder typed their own PIN and
// hasn't been idle. It does what the admin counter does (shisha-counter-core.ts). Prices come from the menu;
// price changes, stock, history and close-out stay in admin.
import { loadDisplayContext } from "@/app/admin/admin-data"
import * as counter from "@/app/admin/shisha/shisha-counter-core"
import { loadShishaSnapshot } from "@/app/admin/shisha/shisha-data"
import type { ShishaActionResult, ShishaSnapshot, ShishaTipInput } from "@/app/admin/shisha/shisha-types"
import { findStaffAccess } from "@/lib/staff-access"
import { logStaffAction } from "@/lib/staff-devices"
import { isUnlocked, lockStaff, unlockStaff } from "@/lib/staff-unlock"
import { findStaffShop } from "../data"
import type { CounterLoad, CounterSent, Fail, Plain } from "./types"

type Scope = { ctx: counter.Ctx; staffId: string }

const GENERIC: Fail = { ok: false, error: "Something went wrong. Please try again." }
const SIGNED_OUT: Fail = { ok: false, error: "You don't have the shisha counter any more.", signedOut: true }
const LOCKED: Fail = { ok: false, error: "Locked. Enter your PIN to carry on.", locked: true }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v)

/** Run `work` only for a phone that is allowed on the counter right now. */
async function atCounter<T>(slug: string, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  try {
    const shop = await findStaffShop(String(slug))
    const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
    if (!shop || !staff || !staff.screens.includes("counter")) return SIGNED_OUT
    // A staff id is not a login id. "Handled by" only takes a login, so it stays empty for someone without
    // one; a tip then goes to their Workforce record. The action log always has their name.
    const { data } = await shop.db.from("staff").select("profile_id").eq("id", staff.staffId).eq("tenant_id", shop.tenantId).maybeSingle()
    const profileId = (data as { profile_id: string | null } | null)?.profile_id ?? null
    return await work({
      staffId: staff.staffId,
      ctx: { supabase: shop.db, tenantId: shop.tenantId, actorId: profileId, tipId: profileId ?? staff.staffId },
    })
  } catch (error) {
    console.error("[staff-counter] failed:", error)
    return GENERIC
  }
}

/** The same, and the PIN lock must be open. */
function unlocked<T>(slug: string, active: boolean, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  return atCounter<T | Fail>(slug, async (s) =>
    (await isUnlocked(s.ctx.supabase, s.ctx.tenantId, s.staffId, active)) ? work(s) : LOCKED,
  )
}

export async function unlockCounter(slug: string, pin: string): Promise<Plain> {
  return atCounter<Plain>(slug, async (s) => {
    const problem = await unlockStaff(s.ctx.supabase, s.ctx.tenantId, s.staffId, pin)
    return problem ? { ok: false, error: problem } : { ok: true }
  })
}

export async function lockCounter(slug: string): Promise<Plain> {
  return atCounter<Plain>(slug, async (s) => {
    await lockStaff(s.ctx.supabase, s.ctx.tenantId, s.staffId)
    return { ok: true }
  })
}

/** Only what the counter shows: no takings, costs, stock, usage fees or full phone numbers. */
function forPhone(snap: ShishaSnapshot): ShishaSnapshot {
  const ending = (phone: string | null) => (phone ? `Number ending ${phone.slice(-4)}` : null)
  return {
    ...snap,
    usage: null,
    today: { sessions: 0, revenue: 0 },
    floorRecent: [],
    flavours: snap.flavours.map((f) => ({ ...f, trackStock: false, stockGrams: 0, gramsPerSession: 0, tinGrams: null, costPerTin: null, lowStockGrams: 0 })),
    sessions: snap.sessions.map((s) => ({ ...s, customerId: null, customerPhone: ending(s.customerPhone) })),
    requests: snap.requests.map((r) => ({ ...r, customerId: null, customerPhone: ending(r.customerPhone) })),
  }
}

export async function loadCounter(slug: string, active: boolean): Promise<CounterLoad> {
  return unlocked<CounterLoad>(slug, active === true, async ({ ctx }) => {
    const [snap, { timezone }] = await Promise.all([
      loadShishaSnapshot(ctx.supabase, ctx.tenantId),
      loadDisplayContext(ctx.supabase, ctx.tenantId),
    ])
    return { ok: true, snap: forPhone(snap), timezone }
  })
}

/** One tap on the counter: checked, done, and written to the staff action log. */
function act(slug: string, what: string, work: (ctx: counter.Ctx) => Promise<ShishaActionResult>): Promise<CounterSent> {
  return unlocked<CounterSent>(slug, true, async (s) => {
    const res = await work(s.ctx)
    if (res.ok) await logStaffAction(s.ctx.supabase, s.ctx.tenantId, s.staffId, "counter", what)
    return res
  })
}

const BAD: Fail = { ok: false, error: "That isn't there any more." }
const badId = (): Promise<CounterSent> => Promise.resolve(BAD)

export async function counterStart(
  slug: string,
  input: { deviceId: string; productId: string; locationId: string; customerPhone: string; paymentMethod: string },
): Promise<CounterSent> {
  if (!isUuid(input?.deviceId) || !isUuid(input?.productId)) return badId()
  // Only these fields: nothing else the phone sends (a pricing time, a customer) is passed on.
  const clean = {
    deviceId: input.deviceId,
    productId: input.productId,
    locationId: isUuid(input.locationId) ? input.locationId : null,
    customerPhone: typeof input.customerPhone === "string" ? input.customerPhone.slice(0, 20) : "",
    paymentMethod: typeof input.paymentMethod === "string" ? input.paymentMethod : null,
  }
  return act(slug, `start ${clean.deviceId}`, (ctx) => counter.start(ctx, clean))
}

export async function counterPause(slug: string, id: string): Promise<CounterSent> {
  return isUuid(id) ? act(slug, `pause ${id}`, (ctx) => counter.pause(ctx, id)) : badId()
}

export async function counterResume(slug: string, id: string): Promise<CounterSent> {
  return isUuid(id) ? act(slug, `resume ${id}`, (ctx) => counter.resume(ctx, id)) : badId()
}

export async function counterRefill(slug: string, id: string): Promise<CounterSent> {
  return isUuid(id) ? act(slug, `refill ${id}`, (ctx) => counter.refill(ctx, id)) : badId()
}

export async function counterEnd(slug: string, id: string, method: string | null, tip: ShishaTipInput | null): Promise<CounterSent> {
  return isUuid(id) ? act(slug, `end ${id}`, (ctx) => counter.end(ctx, id, method, tip)) : badId()
}

export async function counterAccept(
  slug: string,
  input: { requestId: string; deviceId?: string | null; locationId?: string | null; paymentMethod?: string | null; tip?: ShishaTipInput | null },
): Promise<CounterSent> {
  if (!isUuid(input?.requestId)) return badId()
  return act(slug, `accept ${input.requestId}`, (ctx) =>
    counter.acceptRequest(ctx, {
      requestId: input.requestId,
      deviceId: isUuid(input.deviceId) ? input.deviceId : null,
      locationId: isUuid(input.locationId) ? input.locationId : null,
      // undefined and null mean different things here (see acceptRequest), so keep them as sent.
      paymentMethod: input.paymentMethod,
      tip: input.tip ?? null,
    }),
  )
}

export async function counterReject(slug: string, requestId: string, reason: string): Promise<CounterSent> {
  return isUuid(requestId) ? act(slug, `reject ${requestId}`, (ctx) => counter.rejectRequest(ctx, requestId, reason)) : badId()
}
