"use server"

// Staff phone shisha floor. Every action re-checks: paired phone, active staff member, "floor" ticked,
// Staff Management, Shisha and the Shisha mobile POS add-on switched on. Like the admin floor screen it
// never starts, changes or closes a session: each tap files a request the counter approves
// (shisha-floor-core.ts).
import { loadDisplayContext } from "@/app/admin/admin-data"
import { loadShishaSnapshot } from "@/app/admin/shisha/shisha-data"
import * as floor from "@/app/admin/shisha/shisha-floor-core"
import type { ShishaActionResult, ShishaSnapshot } from "@/app/admin/shisha/shisha-types"
import { findStaffAccess } from "@/lib/staff-access"
import { logStaffAction } from "@/lib/staff-devices"
import { findStaffShop } from "../data"
import type { Fail, FloorLoad, FloorSent } from "./types"

const GENERIC: Fail = { ok: false, error: "Something went wrong. Please try again." }
const SIGNED_OUT: Fail = { ok: false, error: "You don't have the shisha floor any more.", signedOut: true }

type Scope = floor.FloorCtx & { staffId: string }

/** Run `work` only for a phone that is allowed on the floor right now. */
async function onFloor<T>(slug: string, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  try {
    const shop = await findStaffShop(String(slug))
    const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
    if (!shop || !staff || !staff.screens.includes("floor")) return SIGNED_OUT
    return await work({
      supabase: shop.db,
      tenantId: shop.tenantId,
      staffId: staff.staffId,
      // A staff id is not a login id. A tip is credited to the person's login when their Workforce record
      // has one (so it adds up with what they earn signed in), otherwise to the Workforce record itself.
      who: async () => {
        const { data } = await shop.db.from("staff").select("profile_id").eq("id", staff.staffId).eq("tenant_id", shop.tenantId).maybeSingle()
        const profileId = (data as { profile_id: string | null } | null)?.profile_id
        return { id: profileId ?? staff.staffId, name: staff.name.trim().split(/\s+/)[0]?.slice(0, 30) || null }
      },
    })
  } catch (error) {
    console.error("[staff-floor] failed:", error)
    return GENERIC
  }
}

/** Only what the floor screen shows: no takings, costs, stock, WhatsApp requests or full phone numbers. */
function forPhone(snap: ShishaSnapshot): ShishaSnapshot {
  return {
    ...snap,
    devices: [],
    requests: [],
    usage: null,
    today: { sessions: 0, revenue: 0 },
    flavours: snap.flavours.map((f) => ({ ...f, trackStock: false, stockGrams: 0, gramsPerSession: 0, tinGrams: null, costPerTin: null, lowStockGrams: 0 })),
    sessions: snap.sessions.map((s) => ({
      ...s,
      customerId: null,
      customerPhone: s.customerPhone ? `Number ending ${s.customerPhone.slice(-4)}` : null,
    })),
  }
}

export async function loadFloor(slug: string): Promise<FloorLoad> {
  return onFloor<FloorLoad>(slug, async (s) => {
    const [snap, recent, { timezone }] = await Promise.all([
      loadShishaSnapshot(s.supabase, s.tenantId),
      floor.loadFloorRecent(s.supabase, s.tenantId),
      loadDisplayContext(s.supabase, s.tenantId),
    ])
    return { ok: true, snap: forPhone({ ...snap, floorRecent: recent }), timezone }
  })
}

async function send(slug: string, what: string, work: (s: Scope) => Promise<ShishaActionResult>): Promise<FloorSent> {
  return onFloor<FloorSent>(slug, async (s) => {
    const res = await work(s)
    if (res.ok) await logStaffAction(s.supabase, s.tenantId, s.staffId, "floor", what)
    return res
  })
}

export async function sendFloorOrder(
  slug: string,
  input: { productId: string; locationId: string; customerPhone: string; paymentMethod: string; clientRef: string },
): Promise<FloorSent> {
  return send(slug, `order ${String(input?.clientRef).slice(0, 64)}`, (s) => floor.submitOrder(s, input))
}

export async function sendFloorRefill(slug: string, sessionId: string, clientRef: string): Promise<FloorSent> {
  return send(slug, `refill ${String(sessionId).slice(0, 36)}`, (s) => floor.submitRefill(s, sessionId, clientRef))
}

export async function sendFloorEnd(slug: string, sessionId: string, paymentMethod: string | null, clientRef: string): Promise<FloorSent> {
  return send(slug, `close ${String(sessionId).slice(0, 36)}`, (s) => floor.submitEnd(s, sessionId, paymentMethod, clientRef))
}
