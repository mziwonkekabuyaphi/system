// app/admin/lounge/lounge-guest-actions.ts
"use server"

/**
 * Guest passes: a member brings a guest in on their visit. The server decides everything:
 *   - the guest rules are on (door.guestsAllowed) and the host is inside right now with an active membership,
 *   - the host's plan allows another guest on this visit (plan.guests_allowed; no plan = NO_PLAN_GUEST_LIMIT),
 *   - the guest's age is confirmed (always) and their ID kind is recorded (door.guestNeedsId),
 *   - the house rules are agreed when the lounge requires it,
 *   - there is room (capacity counts guests; staff may override with a logged reason when overrides are on).
 * A visit's head-count (lounge_checkins.party_size) is kept = 1 + guests inside by a single SQL function, so
 * capacity, the Door's "inside now" and the closing count all include guests without extra code.
 * Needs lounge.operate and the owner's accepted terms; scoped by tenant_id (service-role client).
 */

import { fail, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"
import { ID_CHECK_KINDS, INSIDE_WINDOW_HOURS, NO_PLAN_GUEST_LIMIT, PHONE_RE, rowToLoungeSettings, type IdCheckKind } from "./lounge-types"

export interface AddGuestInput {
  checkinId: string
  name: string
  phone?: string
  idKind: IdCheckKind | null
  /** Staff confirm they have seen ID and the guest is old enough. */
  ageConfirmed: boolean
  rulesAgreed: boolean
  override?: boolean
  overrideReason?: string
}

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)

export async function addGuest(input: AddGuestInput): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.checkinId)) return fail("That visit wasn't found.")

  try {
    const { data: settingsRow } = await s.supabase.from("lounge_settings").select("*").eq("tenant_id", s.tenantId).maybeSingle()
    const settings = rowToLoungeSettings(settingsRow as Record<string, unknown> | null)
    const door = settings.door
    if (!door.guestsAllowed) return fail("Guests aren't allowed. You can switch them on in Door rules.")

    // The host's visit: admitted, not checked out, and recent (same window the Door uses for "inside").
    const since = new Date(Date.now() - INSIDE_WINDOW_HOURS * 3_600_000).toISOString()
    const { data: ci } = await s.supabase
      .from("lounge_checkins")
      .select("id, member_id")
      .eq("tenant_id", s.tenantId).eq("id", input.checkinId).eq("result", "admitted").is("checked_out_at", null).gte("checked_in_at", since)
      .maybeSingle()
    const visit = ci as { id: string; member_id: string | null } | null
    if (!visit || !visit.member_id) return fail("Their host isn't inside. Check the member in first.")

    const { data: mem } = await s.supabase
      .from("lounge_members")
      .select("id, status, lounge_membership_plans(guests_allowed)")
      .eq("tenant_id", s.tenantId).eq("id", visit.member_id)
      .maybeSingle()
    const host = mem as { id: string; status: string; lounge_membership_plans: { guests_allowed: number } | { guests_allowed: number }[] | null } | null
    if (!host || host.status !== "active") return fail("Only an active member can bring a guest.")
    const limit = one(host.lounge_membership_plans)?.guests_allowed ?? NO_PLAN_GUEST_LIMIT

    const { count: brought } = await s.supabase.from("lounge_guests").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("checkin_id", visit.id)
    if ((brought ?? 0) >= limit) {
      return fail(limit === 0 ? "Their plan doesn't include guests." : `They've already brought ${limit} ${limit === 1 ? "guest" : "guests"} this visit, the most their plan allows.`)
    }

    const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : ""
    if (name.length < 2 || name.length > 60 || !/\p{L}/u.test(name)) return fail("Enter the guest's full name.")
    let phone: string | null = null
    if (typeof input.phone === "string" && input.phone.trim()) {
      let digits = input.phone.replace(/\D/g, "")
      if (digits.startsWith("0")) digits = `27${digits.slice(1)}`
      if (!PHONE_RE.test(digits)) return fail("Enter a phone number with area code, like 072 123 4567, or leave it empty.")
      phone = digits
    }
    if (input.ageConfirmed !== true) return fail(`Confirm you've seen their ID and they are ${settings.minAge} or older.`)
    const idKind = input.idKind && (ID_CHECK_KINDS as readonly string[]).includes(input.idKind) ? input.idKind : null
    if (door.guestNeedsId && !idKind) return fail("Pick the kind of ID you checked.")
    if (settings.rulesText && door.rules === "required" && input.rulesAgreed !== true) return fail("They need to agree to the house rules.")

    // Capacity: guests count as people inside.
    let override = false
    let overrideReason: string | null = null
    if (settings.capacity !== null) {
      const { data: rows } = await s.supabase.from("lounge_checkins").select("party_size").eq("tenant_id", s.tenantId).eq("result", "admitted").is("checked_out_at", null).gte("checked_in_at", since).limit(1000)
      const insideNow = ((rows ?? []) as Array<{ party_size: number }>).reduce((n, r) => n + r.party_size, 0)
      if (insideNow + 1 > settings.capacity && settings.blockAtCapacity) {
        if (!door.allowOverride || !input.override) return fail(`Full (${insideNow} of ${settings.capacity} inside).`)
        overrideReason = typeof input.overrideReason === "string" ? input.overrideReason.trim().replace(/\s+/g, " ").slice(0, 200) : ""
        if (!overrideReason) return fail("Give a reason to let them in anyway.")
        override = true
      }
    }

    const now = new Date().toISOString()
    const { error } = await s.supabase.from("lounge_guests").insert([
      {
        tenant_id: s.tenantId, host_member_id: host.id, checkin_id: visit.id, name, phone, id_kind: idKind,
        id_verified_at: idKind ? now : null, id_verified_by: idKind ? s.actorId : null,
        age_confirmed: true, rules_agreed: input.rulesAgreed === true, override, override_reason: overrideReason, staff_id: s.actorId,
      },
    ])
    if (error) return fail(error.message)
    await s.supabase.rpc("lounge_sync_party_size", { p_tenant_id: s.tenantId, p_checkin_id: visit.id })
    return { ok: true }
  } catch (err) {
    console.error("[lounge] addGuest failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't add the guest. Please try again.")
  }
}

export async function checkOutGuest(input: { guestId: string }): Promise<LoungeActionResult> {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  if (!UUID_RE.test(input?.guestId)) return fail("That guest wasn't found.")
  const { data, error } = await s.supabase
    .from("lounge_guests")
    .update({ checked_out_at: new Date().toISOString() })
    .eq("id", input.guestId).eq("tenant_id", s.tenantId).is("checked_out_at", null)
    .select("checkin_id")
  if (error) return fail(error.message)
  const row = ((data ?? []) as Array<{ checkin_id: string }>)[0]
  if (!row) return fail("They're already checked out.")
  await s.supabase.rpc("lounge_sync_party_size", { p_tenant_id: s.tenantId, p_checkin_id: row.checkin_id })
  return { ok: true }
}
