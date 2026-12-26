// app/admin/lounge/lounge-door-actions.ts
"use server"

/**
 * The door: look a person up (QR, phone, member number or name), show the entry checks, then admit,
 * refuse, or check them out. The CLIENT NEVER DECIDES: admit/refuse re-load the member and re-run
 * evaluateEntry() on the server, so a stale or edited screen can't let anyone in.
 *
 * Needs lounge.operate and the owner's accepted terms. Everything is scoped by tenant_id (these run on the
 * service-role client). "Inside" = an admitted check-in with no check-out in the last INSIDE_WINDOW_HOURS,
 * so a forgotten check-out clears itself overnight.
 */

import { scopedAccepted, type LoungeActionResult } from "./lounge-scope"
import * as door from "./lounge-door-core"
import type { DoorLookup, DoorState } from "./lounge-types"

export async function doorLookup(input: { query: string }): Promise<{ ok: true; result: DoorLookup } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.lookup(s, input) : s
}

export async function doorPick(input: { memberId: string }): Promise<{ ok: true; result: DoorLookup } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.pick(s, input) : s
}

export async function doorState(): Promise<{ ok: true; state: DoorState } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.state(s) : s
}

export async function doorAdmit(input: {
  memberId: string
  method: "qr" | "phone" | "walkin"
  override?: boolean
  overrideReason?: string
}): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.admit(s, input) : s
}

export async function doorRefuse(input: { memberId: string | null; reason: string; method: "qr" | "phone" | "walkin" }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.refuse(s, input) : s
}

export async function doorCheckOut(input: { checkinId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.checkOut(s, input) : s
}

export async function doorRegisterWalkIn(input: { name: string; phone: string; rulesAgreed: boolean }): Promise<{ ok: true; memberId: string } | { ok: false; error: string }> {
  const s = await scopedAccepted("lounge.operate")
  return s.ok ? door.registerWalkIn(s, input) : s
}
