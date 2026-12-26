"use server"

// Staff phone door. Every action re-checks: paired phone, active staff member, "door" ticked, Lounge and
// Staff Management switched on, lounge terms accepted. The ID check, walk-in registration and letting
// someone in despite a failed check also need the holder's own clock-in PIN. The entry rules themselves
// are the admin door's (lounge-door-core.ts).
import * as door from "@/app/admin/lounge/lounge-door-core"
import { formatMemberNo, type DoorLookup } from "@/app/admin/lounge/lounge-types"
import { findStaffAccess } from "@/lib/staff-access"
import { logStaffAction } from "@/lib/staff-devices"
import { pinProblem } from "@/lib/staff-pin"
import { findStaffShop } from "../data"
import type { Done, Fail, Found, IdKind, Loaded, Lookup, Method } from "./types"

const GENERIC: Fail = { ok: false, error: "Something went wrong. Please try again." }
const SIGNED_OUT: Fail = { ok: false, error: "You don't have the door any more.", signedOut: true }

type Scope = door.S & { staffId: string; prefix: string }

/** Run `work` only for a phone that is allowed on the door right now. */
async function atDoor<T>(slug: string, work: (s: Scope) => Promise<T>): Promise<T | Fail> {
  try {
    const shop = await findStaffShop(String(slug))
    const staff = shop?.open ? await findStaffAccess(shop.db, shop.tenantId) : null
    if (!shop || !staff || !staff.screens.includes("door")) return SIGNED_OUT
    const base = { supabase: shop.db, tenantId: shop.tenantId, actorId: null }
    const { settings } = await door.load(base)
    if (!settings.termsAcceptedAt) return { ok: false, error: "The owner needs to accept the lounge terms first." }
    return await work({ ...base, staffId: staff.staffId, prefix: settings.idPrefix })
  } catch (error) {
    console.error("[staff-door] failed:", error)
    return GENERIC
  }
}

const log = (s: Scope, what: string) => logStaffAction(s.supabase, s.tenantId, s.staffId, "door", what)

/** Trim the admin's answer down to what a phone needs. */
function forPhone(result: DoorLookup, prefix: string): Lookup {
  if (result.kind === "none") return result
  if (result.kind === "many") {
    return {
      kind: "many",
      options: result.options.map((o) => ({ id: o.id, memberNo: formatMemberNo(o.memberNo, prefix), name: o.name, phoneEnd: o.phone ? o.phone.slice(-4) : "" })),
    }
  }
  const m = result.member
  return {
    kind: "one",
    verdict: result.verdict,
    person: { id: m.id, memberNo: formatMemberNo(m.memberNo, prefix), name: m.name, plan: m.planName, inside: m.insideSince !== null, idVerified: m.idVerified },
  }
}

export async function loadDoor(slug: string): Promise<Loaded> {
  return atDoor<Loaded>(slug, async (s) => {
    const [{ settings }, current] = await Promise.all([door.load(s), door.state(s)])
    if (!current.ok) return current
    const d = settings.door
    const t = current.state
    return {
      ok: true,
      rules: {
        scan: d.entryQr, search: d.entryPhone, walkIn: d.entryWalkin, allowOverride: d.allowOverride, refusalReasons: d.refusalReasons,
        checkInLabel: d.checkInLabel, refuseLabel: d.refuseLabel, minAge: settings.minAge, hasHouseRules: Boolean(settings.rulesText),
      },
      inside: {
        insideCount: t.insideCount, capacity: t.capacity, admittedToday: t.admittedToday, refusedToday: t.refusedToday,
        people: t.inside.map((p) => ({ checkinId: p.checkinId, name: p.name, guests: p.guests.filter((g) => g.checkedOutAt === null).length })),
      },
    }
  })
}

export async function findPerson(slug: string, query: string): Promise<Found> {
  return atDoor<Found>(slug, async (s) => {
    const res = await door.lookup(s, { query })
    return res.ok ? { ok: true, result: forPhone(res.result, s.prefix) } : res
  })
}

export async function pickPerson(slug: string, memberId: string): Promise<Found> {
  return atDoor<Found>(slug, async (s) => {
    const res = await door.pick(s, { memberId })
    return res.ok ? { ok: true, result: forPhone(res.result, s.prefix) } : res
  })
}

export async function checkIdAtDoor(slug: string, memberId: string, kind: IdKind, pin: string): Promise<Done> {
  return atDoor<Done>(slug, async (s) => {
    const bad = await pinProblem(s.supabase, s.tenantId, s.staffId, pin)
    if (bad) return { ok: false, error: bad }
    const res = await door.verifyId(s, { memberId, kind })
    // A staff id is not a profile id, so id_verified_by stays empty; who checked is recorded here.
    if (res.ok) await log(s, `checked ID (${kind}) of member ${memberId}`)
    return res
  })
}

export async function letIn(slug: string, memberId: string, method: Method, override?: { reason: string; pin: string }): Promise<Done> {
  return atDoor<Done>(slug, async (s) => {
    if (override) {
      const bad = await pinProblem(s.supabase, s.tenantId, s.staffId, override.pin)
      if (bad) return { ok: false, error: bad }
    }
    const res = await door.admit(s, { memberId, method, override: Boolean(override), overrideReason: override?.reason })
    if (res.ok) await log(s, `${override ? "override, let in" : "let in"} member ${memberId}`)
    return res
  })
}

export async function turnAway(slug: string, memberId: string, method: Method, reason: string): Promise<Done> {
  return atDoor<Done>(slug, async (s) => {
    const res = await door.refuse(s, { memberId, method, reason })
    if (res.ok) await log(s, `refused member ${memberId}`)
    return res
  })
}

export async function checkOutPerson(slug: string, checkinId: string): Promise<Done> {
  return atDoor<Done>(slug, async (s) => {
    const res = await door.checkOut(s, { checkinId })
    if (res.ok) await log(s, `checked out visit ${checkinId}`)
    return res
  })
}

export async function registerAtDoor(slug: string, input: { name: string; phone: string; rulesAgreed: boolean }, pin: string): Promise<{ ok: true; memberId: string } | Fail> {
  return atDoor<{ ok: true; memberId: string } | Fail>(slug, async (s) => {
    const bad = await pinProblem(s.supabase, s.tenantId, s.staffId, pin)
    if (bad) return { ok: false, error: bad }
    const res = await door.registerWalkIn(s, input)
    if (res.ok) await log(s, `registered walk-in member ${res.memberId}`)
    return res
  })
}
