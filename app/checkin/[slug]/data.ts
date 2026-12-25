// Server-only: find the shop from the slug, and which paired phone is asking.
import { cache } from "react"
import { cookies } from "next/headers"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isProductEnabled } from "@/lib/services/plans"
import { hashToken } from "@/lib/clock/device"
import { findStaffAccess } from "@/lib/staff-access"
import { cleanCheckIn } from "@/lib/booking-checkin/settings"
import { buildBrandVars } from "../../scan/[slug]/branding"
import type { Shop } from "./types"

export const checkInCookie = (tenantId: string) => `checkindev_${tenantId}`

export const findShop = cache(async (slug: string) => {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return null
  const db = getSupabaseServerClient()
  if (!db) return null
  const { data: row } = await db.from("tenants").select("id,name,status").eq("slug", slug).maybeSingle()
  if (!row) return null
  const tenantId = String(row.id)
  const [branding, general, own, enabled] = await Promise.all([
    db.from("tenant_branding").select("display_name,logo_url,primary_color,secondary_color").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_settings").select("timezone,brand_name").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_booking_scanner_settings").select("settings").eq("tenant_id", tenantId).maybeSingle(),
    isProductEnabled(db, tenantId, "booking"),
  ])
  // A failed settings read must not fall back to looser rules than the shop saved.
  if (own.error) throw new Error(own.error.message)
  const b = branding.data as any
  const logo: string | null = b?.logo_url ?? null
  const shop: Shop = {
    slug,
    name: b?.display_name || (general.data as any)?.brand_name || String(row.name),
    logoUrl: logo && /^https:\/\//i.test(logo) ? logo : null,
    brandVars: buildBrandVars(b?.primary_color, b?.secondary_color),
    settings: cleanCheckIn(own.data?.settings),
  }
  return {
    db,
    tenantId,
    shop,
    timeZone: (general.data as any)?.timezone || "Africa/Johannesburg",
    open: row.status === "active" && enabled,
  }
})

export type Found = NonNullable<Awaited<ReturnType<typeof findShop>>>

/** The phone's name, or null when this browser may not use the scanner. */
export async function phoneName(found: Found): Promise<string | null> {
  const staff = await findStaffAccess(found.db, found.tenantId)
  // A staff phone only gets what was ticked for that person, even if the shop lets any phone check in.
  if (staff) return staff.screens.includes("checkin") ? staff.name : null
  const token = (await cookies()).get(checkInCookie(found.tenantId))?.value
  if (token && token.length <= 100) {
    const { data, error } = await found.db
      .from("booking_scanner_devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("tenant_id", found.tenantId)
      .eq("token_hash", hashToken(token))
      .is("revoked_at", null)
      .select("name")
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (data) return String(data.name)
  }
  return found.shop.settings.requirePaired ? null : "Unpaired phone"
}
