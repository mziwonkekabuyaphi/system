"use server"

// Public actions for /checkin/[slug]. The shop comes from the slug on the server, every query is
// filtered by tenant_id, and every request re-checks that this phone is still paired.
import { cookies } from "next/headers"
import { PAIRING_CODE_LENGTH, hashPairingCode, hashToken, newDeviceToken, normalizePairingCode } from "@/lib/clock/device"
import { canOverride, judge, type Verdict } from "@/lib/booking-checkin/rules"
import { findStaffAccess } from "@/lib/staff-access"
import { findStaffDevice, logStaffAction, redeemStaffCode } from "@/lib/staff-devices"
import { checkInCookie, findShop, phoneName, type Found } from "./data"
import { NOT_PAIRED, type Day, type Outcome, type Reply } from "./types"

const GENERIC = "Something went wrong. Please try again."
const COLUMNS = `id, booking_reference, ticket_number, status, start_time, checked_in_at, staff_id,
  services!bookings_service_id_fkey ( name ), staff ( name ), tenant_customers ( full_name )`

const one = (v: any) => (Array.isArray(v) ? v[0] : v)

async function scope(slug: string) {
  const found = await findShop(String(slug))
  if (!found || !found.open) return { ok: false as const, error: "Check-in isn't available for this shop." }
  const device = await phoneName(found)
  if (!device) {
    const staff = await findStaffAccess(found.db, found.tenantId)
    return { ok: false as const, error: staff ? "Booking check-in isn't ticked for you. Ask a manager." : NOT_PAIRED }
  }
  return { ok: true as const, found, device }
}

const clock = (f: Found, iso: string) =>
  new Intl.DateTimeFormat("en-ZA", { timeZone: f.timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso))

const guest = (f: Found, b: any) => (f.shop.settings.showHolder ? one(b.tenant_customers)?.full_name || "Guest" : "Guest")

function verdictOf(f: Found, b: any): Verdict {
  return judge(
    { status: b.status, start: new Date(b.start_time), checkedInAt: b.checked_in_at },
    new Date(),
    { ...f.shop.settings, timeZone: f.timeZone },
  )
}

function describe(f: Found, b: any, verdict: Outcome["verdict"]): Outcome {
  const { wording, allowAnyway, opensMinutes } = f.shop.settings
  const staff = one(b.staff)?.name ?? ""
  const service = one(b.services)?.name ?? "Appointment"
  const at = clock(f, b.start_time)
  const what = `${service}${staff ? ` with ${staff}` : ""} at ${at}`
  const date = new Intl.DateTimeFormat("en-ZA", { timeZone: f.timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(b.start_time))
  const opens = clock(f, new Date(Date.parse(b.start_time) - opensMinutes * 60_000).toISOString())
  const table: Record<Outcome["verdict"], [string, string]> = {
    checked_in: [wording.successHeading, wording.successMessage.replaceAll("{staff}", staff || "We").replaceAll("{name}", guest(f, b))],
    ready: ["READY", ""],
    already: [wording.alreadyHeading, b.checked_in_at ? `Checked in at ${clock(f, b.checked_in_at)}.` : ""],
    cancelled: ["BOOKING CANCELLED", ""],
    unpaid: ["PAYMENT NOT RECEIVED", wording.unpaidAdvice],
    unapproved: ["NOT APPROVED YET", "The shop still has to approve this booking."],
    completed: ["ALREADY COMPLETED", ""],
    wrong_day: ["NOT TODAY", `This booking is for ${date}.`],
    early: ["TOO EARLY", `Check-in opens at ${opens}.`],
    late: ["RUNNING LATE", "The late allowance has passed."],
    blocked: ["CAN'T CHECK IN", "Ask a manager to look at this booking."],
    unknown: ["NOT FOUND", "No booking matches that code."],
  }
  const [heading, note] = table[verdict]
  return {
    verdict,
    heading,
    name: guest(f, b),
    lines: [what, `Ref ${b.booking_reference}`, note].filter(Boolean),
    reference: b.booking_reference,
    override: allowAnyway && verdict !== "checked_in" && verdict !== "unknown" && canOverride(verdict),
  }
}

const log = (f: Found, bookingId: string | null, result: string, device: string) =>
  f.db.from("booking_scans").insert([{ tenant_id: f.tenantId, booking_id: bookingId, result, device_name: device }])

/** The UTC range that covers the shop's today (and a little either side; filtered again by local date). */
function todayFilter(f: Found) {
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: f.timeZone }).format(d)
  const now = Date.now()
  return {
    from: new Date(now - 36 * 3_600_000).toISOString(),
    to: new Date(now + 36 * 3_600_000).toISOString(),
    isToday: (iso: string) => key(new Date(iso)) === key(new Date(now)),
  }
}

/** Reference first (what the QR carries), then ticket number (B0042), then phone number. */
async function search(f: Found, input: string): Promise<any[]> {
  const bookings = () => f.db.from("bookings").select(COLUMNS).eq("tenant_id", f.tenantId)
  const must = <T,>(r: { data: T; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  const phone = input.replace(/[\s\-().]/g, "")
  if (/^\+?\d{9,15}$/.test(phone)) {
    const people = must(await f.db.from("tenant_customers").select("id").eq("tenant_id", f.tenantId).like("phone", `%${phone.slice(-9)}`).limit(5))
    if (!people?.length) return []
    const t = todayFilter(f)
    const rows = must(await bookings().in("tenant_customer_id", people.map((p: any) => p.id)).neq("status", "cancelled").gte("start_time", t.from).lte("start_time", t.to).order("start_time"))
    return ((rows ?? []) as any[]).filter((b) => t.isToday(b.start_time))
  }
  if (!/^[A-Za-z0-9-]{3,40}$/.test(input)) return []
  const byRef = must(await bookings().eq("booking_reference", input.toUpperCase()).maybeSingle())
  if (byRef) return [byRef]
  const ticket = input.match(/^[A-Za-z]{0,4}0*(\d{1,9})$/)
  if (!ticket) return []
  const byTicket = must(await bookings().eq("ticket_number", Number(ticket[1])).limit(1))
  return (byTicket ?? []) as any[]
}

export async function scanBooking(slug: string, raw: string, manual: boolean, anyway: boolean): Promise<Reply> {
  try {
    const c = await scope(slug)
    if (!c.ok) return c
    const { found: f, device } = c
    if (manual && !f.shop.settings.allowManual) return { ok: false, error: "Manual entry is switched off." }
    const input = String(raw ?? "").trim().slice(0, 60)
    const rows = await search(f, input)
    if (!rows.length) {
      await log(f, null, "unknown", device)
      return { ok: true, outcome: { verdict: "unknown", heading: "NOT FOUND", name: "", lines: ["No booking matches that code."], reference: "", override: false } }
    }
    if (rows.length > 1) {
      return { ok: true, choices: rows.map((b) => ({ reference: b.booking_reference, label: `${clock(f, b.start_time)} ${one(b.services)?.name ?? "Appointment"}, ${guest(f, b)}` })) }
    }
    const b = rows[0]
    let verdict: Outcome["verdict"] = verdictOf(f, b)
    const forced = anyway && f.shop.settings.allowAnyway && canOverride(verdict as Verdict)
    if (verdict === "ready" || forced) {
      // "is null" means two phones scanning together can only check in once.
      const { data, error } = await f.db
        .from("bookings")
        .update({ checked_in_at: new Date().toISOString(), checked_in_device: device })
        .eq("tenant_id", f.tenantId)
        .eq("id", b.id)
        .eq("status", "confirmed")
        .is("checked_in_at", null)
        .select("id")
      if (error) throw new Error(error.message)
      if (!data?.length) {
        const fresh = (await search(f, b.booking_reference))[0] ?? b
        verdict = verdictOf(f, fresh)
        await log(f, b.id, verdict, device)
        return { ok: true, outcome: describe(f, fresh, verdict) }
      }
      verdict = "checked_in"
      const staff = await findStaffDevice(f.db, f.tenantId)
      if (staff) await logStaffAction(f.db, f.tenantId, staff.staffId, "checkin", String(b.booking_reference))
    }
    await log(f, b.id, verdict, device)
    return { ok: true, outcome: describe(f, b, verdict) }
  } catch (error) {
    console.error("[checkin] scan failed:", error)
    return { ok: false, error: GENERIC }
  }
}

export async function loadDay(slug: string, staffId: string): Promise<{ ok: true; day: Day } | { ok: false; error: string }> {
  try {
    const c = await scope(slug)
    if (!c.ok) return c
    const f = c.found
    const t = todayFilter(f)
    const [rows, staff, scans] = await Promise.all([
      f.db.from("bookings").select(COLUMNS).eq("tenant_id", f.tenantId).neq("status", "cancelled").gte("start_time", t.from).lte("start_time", t.to).order("start_time").limit(500),
      f.db.from("staff").select("id,name").eq("tenant_id", f.tenantId).eq("active", true).order("name"),
      f.db.from("booking_scans").select("result,scanned_at").eq("tenant_id", f.tenantId).gte("scanned_at", t.from).not("result", "in", "(checked_in,already)").limit(500),
    ])
    if (rows.error || staff.error || scans.error) throw new Error((rows.error || staff.error || scans.error)!.message)
    const today = ((rows.data ?? []) as any[]).filter((b) => t.isToday(b.start_time) && (!staffId || b.staff_id === staffId))
    return {
      ok: true,
      day: {
        checkedIn: today.filter((b) => b.checked_in_at).length,
        expected: today.filter((b) => !b.checked_in_at && b.status === "confirmed").length,
        refused: (scans.data ?? []).filter((s: any) => t.isToday(s.scanned_at)).length,
        staff: (staff.data ?? []) as Day["staff"],
        arrivals: today.map((b) => ({
          reference: b.booking_reference,
          time: clock(f, b.start_time),
          name: guest(f, b),
          detail: [one(b.services)?.name, one(b.staff)?.name].filter(Boolean).join(", "),
          state: b.checked_in_at ? "in" : b.status === "confirmed" ? "due" : b.status === "awaiting_payment" ? "unpaid" : "other",
        })),
      },
    }
  } catch (error) {
    console.error("[checkin] day failed:", error)
    return { ok: false, error: GENERIC }
  }
}

export async function pairPhone(slug: string, rawCode: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const f = await findShop(String(slug))
    if (!f || !f.open) return { ok: false, error: "Check-in isn't available for this shop." }
    const code = normalizePairingCode(String(rawCode ?? ""))
    if (code.length !== PAIRING_CODE_LENGTH) return { ok: false, error: `The pairing code is ${PAIRING_CODE_LENGTH} characters.` }
    const limit = { p_key: `checkinpair:${f.tenantId}`, p_limit: 5, p_window_seconds: 600 }
    const limited = await f.db.rpc("is_rate_limited", limit)
    if (limited.error) throw new Error(limited.error.message)
    if (limited.data) return { ok: false, error: "Too many wrong codes. Please wait a few minutes." }
    if (await redeemStaffCode(f.db, f.tenantId, code)) return { ok: true }
    const used = await f.db
      .from("booking_scanner_pairing_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("tenant_id", f.tenantId)
      .eq("code_hash", hashPairingCode(f.tenantId, code))
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("device_name,created_by")
      .maybeSingle()
    if (used.error) throw new Error(used.error.message)
    if (!used.data) {
      await f.db.rpc("check_rate_limit", limit)
      return { ok: false, error: "That code isn't valid or has expired." }
    }
    const token = newDeviceToken()
    const { error } = await f.db.from("booking_scanner_devices").insert([
      { tenant_id: f.tenantId, name: used.data.device_name, token_hash: hashToken(token), created_by: used.data.created_by },
    ])
    if (error) throw new Error(error.message)
    ;(await cookies()).set(checkInCookie(f.tenantId), token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 400,
    })
    return { ok: true }
  } catch (error) {
    console.error("[checkin] pairing failed:", error)
    return { ok: false, error: GENERIC }
  }
}
