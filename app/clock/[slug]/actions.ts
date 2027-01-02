"use server"

// app/clock/[slug]/actions.ts
/**
 * Public Server Action backing the /clock/[slug] PIN pad.
 *
 * SECURITY: takes `slug` (from the URL the tablet is physically sitting at)
 * and re-resolves tenantId from (slug, status = 'active') itself on every
 * call. Nothing here accepts a tenantId from the client.
 *
 * PINs are stored only as bcrypt hashes (staff.clock_in_pin_hash). The check
 * runs inside the database function clock_in_lookup(), scoped to this
 * tenant's active staff, so the app never reads a PIN back.
 *
 * BRUTE-FORCE GUARD: failed attempts are counted per shop on the existing
 * rate_limits table. After MAX_FAILS wrong PINs inside the window the pad
 * pauses for that shop until the window passes.
 *
 * TOGGLE BEHAVIOR: entering a PIN toggles based on whether that staff member
 * already has an open (status = 'active') row in staff_shifts.
 *
 * REGISTERED TABLETS (anti buddy-punching): a manager can pair the shop's tablet(s) with a one-time
 * code; the tablet then carries a secret httpOnly cookie. When the shop switches on
 * timesheet_settings.require_registered_device, a PIN entered anywhere else (a phone at home, a
 * friend's browser) is refused BEFORE the PIN is even checked. Either way the device is recorded
 * on each punch so a manager can see where it came from.
 *
 * FORGOTTEN CLOCK-OUT: if the shop has switched on timesheet_settings.auto_close_enabled and
 * the open shift is older than its max_shift_hours, the person almost certainly forgot to
 * clock out. Treating this PIN entry as the clock-out would record a shift of a day or more
 * (and pay for it), so instead the old shift is closed for a manager to review
 * (staff_shifts_close_stale) and this entry clocks them in on a fresh shift.
 */

import { cookies } from "next/headers"

import {
  PAIRING_CODE_LENGTH,
  deviceCookieName,
  findDevice,
  hashPairingCode,
  hashToken,
  newDeviceToken,
  normalizePairingCode,
} from "@/lib/clock/device"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getEffectiveModules } from "@/lib/tenant/effective-modules"

export type ClockAction = "in" | "out"

export type ClockResult =
  | { ok: true; data: { staffName: string; action: ClockAction; time: string; hoursWorked?: number; notice?: string } }
  | { ok: false; error: string; code?: "invalid_pin" | "device_not_registered" }

const PIN_LENGTH = 6
const MAX_FAILS = 10
const FAIL_WINDOW_SECONDS = 300

export async function submitClockPin(slug: string, pin: string): Promise<ClockResult> {
  if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
    return { ok: false, error: `Enter your ${PIN_LENGTH}-digit PIN.` }
  }

  try {
    const supabase = getSupabaseServerClient()
    if (!supabase) return { ok: false, error: "This isn't set up yet. Please ask a manager." }

    const { data: tenant, error: tenantError } = await supabase
      .from("tenants")
      .select("id")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle()
    if (tenantError) throw new Error(tenantError.message)
    if (!tenant) return { ok: false, error: "This clock-in page isn't available." }
    if (!(await getEffectiveModules(tenant.id)).on("staff_clock_in")) {
      return { ok: false, error: "Clock-in isn't part of this shop's plan. Please ask a manager." }
    }

    const failKey = `clockfail:${tenant.id}`

    const { data: limited, error: limitError } = await supabase.rpc("is_rate_limited", {
      p_key: failKey,
      p_limit: MAX_FAILS,
      p_window_seconds: FAIL_WINDOW_SECONDS,
    })
    if (limitError) throw new Error(limitError.message)
    if (limited) {
      return { ok: false, error: "Too many wrong PINs. Please wait a few minutes or ask a manager." }
    }

    // Which tablet is this? (A browser without the cookie is simply "no device".)
    const cookieStore = await cookies()
    const device = await findDevice(supabase, tenant.id, cookieStore.get(deviceCookieName(tenant.id))?.value)
    if (!device) {
      const { data: deviceRule, error: deviceRuleError } = await supabase
        .from("timesheet_settings")
        .select("require_registered_device")
        .eq("tenant_id", tenant.id)
        .maybeSingle()
      if (deviceRuleError) throw new Error(deviceRuleError.message)
      if (deviceRule?.require_registered_device === true) {
        return {
          ok: false,
          code: "device_not_registered",
          error: "This device isn't set up for clocking in. Use the shop's tablet, or ask a manager to pair this one.",
        }
      }
    } else {
      // Keep "last used" roughly fresh without writing on every punch. Best effort.
      const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString()
      await supabase
        .from("clock_devices")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", device.id)
        .or(`last_seen_at.is.null,last_seen_at.lt.${staleBefore}`)
    }

    const { data: matches, error: staffError } = await supabase.rpc("clock_in_lookup", {
      p_tenant_id: tenant.id,
      p_pin: pin,
    })
    if (staffError) throw new Error(staffError.message)

    const member = Array.isArray(matches) ? matches[0] : null
    if (!member) {
      // Count the failure (best effort; never blocks the response).
      await supabase.rpc("check_rate_limit", {
        p_key: failKey,
        p_limit: MAX_FAILS,
        p_window_seconds: FAIL_WINDOW_SECONDS,
      })
      return { ok: false, error: "PIN not recognized. Please try again.", code: "invalid_pin" }
    }

    const { data: openShift, error: openShiftError } = await supabase
      .from("staff_shifts")
      .select("id, login_time")
      .eq("tenant_id", tenant.id)
      .eq("staff_id", member.id)
      .eq("status", "active")
      .maybeSingle()
    if (openShiftError) throw new Error(openShiftError.message)

    const now = new Date()

    let forgotLastShift = false
    if (openShift) {
      const { data: tsSettings, error: tsError } = await supabase
        .from("timesheet_settings")
        .select("auto_close_enabled, max_shift_hours")
        .eq("tenant_id", tenant.id)
        .maybeSingle()
      if (tsError) throw new Error(tsError.message)
      const openMs = now.getTime() - new Date(openShift.login_time).getTime()
      if (tsSettings?.auto_close_enabled === true && openMs > Number(tsSettings.max_shift_hours) * 3_600_000) {
        const { error: closeError } = await supabase.rpc("staff_shifts_close_stale", {
          p_tenant_id: tenant.id,
          p_staff_id: member.id,
        })
        if (closeError) throw new Error(closeError.message)
        // Make sure it really closed (another request may hold the row) before starting a new shift.
        const { data: stillOpen, error: recheckError } = await supabase
          .from("staff_shifts")
          .select("id")
          .eq("tenant_id", tenant.id)
          .eq("staff_id", member.id)
          .eq("status", "active")
          .maybeSingle()
        if (recheckError) throw new Error(recheckError.message)
        if (stillOpen) throw new Error("Couldn't close the earlier open shift")
        forgotLastShift = true
      }
    }

    // Already clocked in -> this PIN entry clocks them out.
    if (openShift && !forgotLastShift) {
      const hoursWorked = (now.getTime() - new Date(openShift.login_time).getTime()) / (1000 * 60 * 60)

      const { error: updateError } = await supabase
        .from("staff_shifts")
        .update({
          logout_time: now.toISOString(),
          status: "completed",
          hours_worked: Number(hoursWorked.toFixed(2)),
          logout_device_id: device?.id ?? null,
        })
        .eq("id", openShift.id)
      if (updateError) throw new Error(updateError.message)

      return {
        ok: true,
        data: { staffName: member.name, action: "out", time: now.toISOString(), hoursWorked: Number(hoursWorked.toFixed(2)) },
      }
    }

    // Not clocked in -> this PIN entry clocks them in.
    const { error: insertError } = await supabase.from("staff_shifts").insert([
      {
        tenant_id: tenant.id,
        staff_id: member.id,
        login_time: now.toISOString(),
        status: "active",
        login_device_id: device?.id ?? null,
      },
    ])
    if (insertError) throw new Error(insertError.message)

    return {
      ok: true,
      data: {
        staffName: member.name,
        action: "in",
        time: now.toISOString(),
        ...(forgotLastShift ? { notice: "Your last shift wasn't clocked out. A manager will check it." } : {}),
      },
    }
  } catch (error) {
    console.error("[clock] submitClockPin failed", { slug, error })
    return { ok: false, error: "Something went wrong. Please try again or ask a manager." }
  }
}

// ---------------------------------------------------------------------------
// Pairing a tablet
// ---------------------------------------------------------------------------
const PAIR_MAX_FAILS = 5
const PAIR_FAIL_WINDOW_SECONDS = 600

export type PairResult = { ok: true } | { ok: false; error: string }

/**
 * Public action: turns a one-time pairing code (made by a manager under Staff > Timesheets) into a
 * paired tablet. The tenant comes from the URL slug and is re-resolved here; the code is single-use,
 * expires after 10 minutes, and wrong guesses are rate-limited per shop.
 */
export async function pairClockDevice(slug: string, rawCode: string): Promise<PairResult> {
  const code = normalizePairingCode(rawCode ?? "")
  if (code.length !== PAIRING_CODE_LENGTH) return { ok: false, error: `The pairing code is ${PAIRING_CODE_LENGTH} characters.` }

  try {
    const supabase = getSupabaseServerClient()
    if (!supabase) return { ok: false, error: "This isn't set up yet. Please ask a manager." }
    const { data: tenant, error: tenantError } = await supabase
      .from("tenants")
      .select("id")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle()
    if (tenantError) throw new Error(tenantError.message)
    if (!tenant) return { ok: false, error: "This clock-in page isn't available." }
    if (!(await getEffectiveModules(tenant.id)).on("staff_clock_in")) {
      return { ok: false, error: "Clock-in isn't part of this shop's plan. Please ask a manager." }
    }

    const failKey = `clockpair:${tenant.id}`
    const { data: limited, error: limitError } = await supabase.rpc("is_rate_limited", {
      p_key: failKey,
      p_limit: PAIR_MAX_FAILS,
      p_window_seconds: PAIR_FAIL_WINDOW_SECONDS,
    })
    if (limitError) throw new Error(limitError.message)
    if (limited) return { ok: false, error: "Too many wrong codes. Please wait a few minutes." }

    // One statement: only an unused, unexpired code for THIS shop can be consumed, and only once.
    const { data: used, error: useError } = await supabase
      .from("clock_pairing_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("tenant_id", tenant.id)
      .eq("code_hash", hashPairingCode(tenant.id, code))
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id, device_name, created_by")
      .maybeSingle()
    if (useError) throw new Error(useError.message)
    if (!used) {
      await supabase.rpc("check_rate_limit", { p_key: failKey, p_limit: PAIR_MAX_FAILS, p_window_seconds: PAIR_FAIL_WINDOW_SECONDS })
      return { ok: false, error: "That code isn't valid or has expired. Ask a manager for a new one." }
    }

    const token = newDeviceToken()
    const { error: insertError } = await supabase.from("clock_devices").insert([
      {
        tenant_id: tenant.id,
        name: used.device_name,
        token_hash: hashToken(token),
        created_by: used.created_by ?? null,
        last_seen_at: new Date().toISOString(),
      },
    ])
    if (insertError) throw new Error(insertError.message)

    const jar = await cookies()
    jar.set(deviceCookieName(tenant.id), token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 400, // browsers cap cookies at about 400 days
    })
    return { ok: true }
  } catch (error) {
    console.error("[clock] pairClockDevice failed", { slug, error })
    return { ok: false, error: "Something went wrong. Please try again." }
  }
}
