"use server"

// Public action for /staff/[slug]. The shop comes from the slug on the server.
import { PAIRING_CODE_LENGTH, normalizePairingCode } from "@/lib/clock/device"
import { redeemStaffCode } from "@/lib/staff-devices"
import { findStaffShop } from "./data"

export async function pairStaffPhone(slug: string, rawCode: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const shop = await findStaffShop(String(slug))
    if (!shop || !shop.open) return { ok: false, error: "Staff screens aren't available for this shop." }
    const code = normalizePairingCode(String(rawCode ?? ""))
    if (code.length !== PAIRING_CODE_LENGTH) return { ok: false, error: `The pairing code is ${PAIRING_CODE_LENGTH} characters.` }

    // 5 wrong codes per shop per 10 minutes.
    const limit = { p_key: `staffpair:${shop.tenantId}`, p_limit: 5, p_window_seconds: 600 }
    const limited = await shop.db.rpc("is_rate_limited", limit)
    if (limited.error) throw new Error(limited.error.message)
    if (limited.data) return { ok: false, error: "Too many wrong codes. Please wait a few minutes." }

    if (await redeemStaffCode(shop.db, shop.tenantId, code)) return { ok: true }
    await shop.db.rpc("check_rate_limit", limit)
    return { ok: false, error: "That code isn't valid or has expired. Ask a manager for a new one." }
  } catch (error) {
    console.error("[staff] pairing failed:", error)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
}
