// lib/whatsapp/lounge-ticket-image.ts
/**
 * Member ID image for the Lounge module: loads the member, draws the card, uploads it to the public
 * `ticket-images` bucket (same bucket as the other tickets) and sends it on WhatsApp.
 *
 * Look: the Lounge settings (Member pass drawer) decide layout, header, colour, heading, footer and what
 * the card shows. Brand name, logo, colours and the powered-by line come from tenant_branding like every
 * other ticket. Best-effort: nothing here throws into the conversation. If the image fails the member
 * gets the plain QR code instead, so they can always get in.
 *
 * QR value: "LNG:" + the member's qr_token. The door looks the token up live, so a suspended, banned or
 * expired member stops working at once, and the QR itself holds no personal data.
 */

import { after } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { sendWhatsAppImageMessage, sendWhatsAppTextMessage } from "@/lib/whatsapp/send-message"
import { cleanHex, type ResolvedTicketStyle } from "@/lib/whatsapp/booking-ticket-render"
import { renderMemberIdPng, type RenderableMemberId } from "@/lib/whatsapp/lounge-ticket-render"
import { generateTicketQrCode } from "@/lib/whatsapp/qr-generator"
import { formatMemberNo, rowToLoungeSettings, type LoungeSettings } from "@/app/admin/lounge/lounge-types"

const IMAGE_BUCKET = "ticket-images"
const DEFAULT_TZ = "Africa/Johannesburg"
const DEFAULT_HEADER = "#1f2937"
const DEFAULT_ACCENT = "#2f7d4f"

/** What goes in the QR code. The door accepts this and the bare token. */
export const MEMBER_QR_PREFIX = "LNG:"

// ---- logo (fetched once, cached; satori can't draw WebP) --------------------------

const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/svg+xml"])
const logoCache = new Map<string, { uri: string | null; expiresAt: number }>()

async function loadLogoDataUri(url: string | null | undefined): Promise<string | null> {
  if (!url) return null
  const cached = logoCache.get(url)
  if (cached && Date.now() < cached.expiresAt) return cached.uri
  let uri: string | null = null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    const response = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer))
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
    if (response.ok && LOGO_TYPES.has(type)) {
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length <= 2 * 1024 * 1024) uri = `data:${type};base64,${bytes.toString("base64")}`
    }
  } catch {
    // no logo is fine
  }
  logoCache.set(url, { uri, expiresAt: Date.now() + 10 * 60 * 1000 })
  return uri
}

// ---- data ---------------------------------------------------------------------

interface MemberCard {
  tenantName: string
  settings: LoungeSettings
  branding: { display_name?: string | null; logo_url?: string | null; primary_color?: string | null; secondary_color?: string | null; remove_powered_by?: boolean | null } | null
  timeZone: string
  member: {
    id: string
    member_no: number
    status: string
    qr_token: string
    joined_at: string
    expires_at: string | null
    name: string | null
    planName: string | null
  }
  visits: number
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")

async function loadMemberCard(supabase: SupabaseClient, tenantId: string, memberId: string): Promise<MemberCard> {
  const [memberRes, tenantRes, brandingRes, tzRes, settingsRes] = await Promise.all([
    supabase
      .from("lounge_members")
      .select("id, member_no, status, qr_token, joined_at, expires_at, tenant_customers(full_name), lounge_membership_plans(name)")
      .eq("tenant_id", tenantId)
      .eq("id", memberId)
      .maybeSingle(),
    supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    supabase.from("tenant_branding").select("display_name, logo_url, primary_color, secondary_color, remove_powered_by").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("tenant_settings").select("timezone, brand_name").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("lounge_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
  ])
  const m = memberRes.data as unknown as {
    id: string; member_no: number; status: string; qr_token: string; joined_at: string; expires_at: string | null
    tenant_customers: { full_name: string | null } | { full_name: string | null }[] | null
    lounge_membership_plans: { name: string } | { name: string }[] | null
  } | null
  if (memberRes.error || !m) throw memberRes.error ?? new Error("member not found")
  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)

  const { count } = await supabase
    .from("lounge_checkins")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("member_id", memberId)
    .eq("result", "admitted")

  const tz = tzRes.data as { timezone?: string | null; brand_name?: string | null } | null
  return {
    tenantName: str(tenantRes.data && (tenantRes.data as { name?: string }).name),
    settings: rowToLoungeSettings(settingsRes.data as Record<string, unknown> | null),
    branding: brandingRes.data as MemberCard["branding"],
    timeZone: str(tz?.timezone) || DEFAULT_TZ,
    member: {
      id: m.id,
      member_no: m.member_no,
      status: m.status,
      qr_token: m.qr_token,
      joined_at: m.joined_at,
      expires_at: m.expires_at,
      name: one(m.tenant_customers)?.full_name?.trim() || null,
      planName: one(m.lounge_membership_plans)?.name ?? null,
    },
    visits: count ?? 0,
  }
}

function formatDate(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso))
  } catch {
    return ""
  }
}

async function buildLook(card: MemberCard): Promise<{ style: ResolvedTicketStyle; renderable: RenderableMemberId }> {
  const p = card.settings.pass
  const b = card.branding
  const shop = str(b?.display_name) || card.tenantName || "Member ID"
  const header = cleanHex(p.brandColour ?? undefined, cleanHex(str(b?.primary_color), DEFAULT_HEADER))
  const accent = cleanHex(p.brandColour ?? undefined, cleanHex(str(b?.secondary_color), DEFAULT_ACCENT))
  const style: ResolvedTicketStyle = {
    shopName: shop,
    eyebrow: p.eyebrow,
    footerText: p.footer.trim() || null,
    layout: p.layout,
    headerStyle: p.headerStyle,
    headerColor: header,
    accentColor: accent,
    logoDataUri: await loadLogoDataUri(str(b?.logo_url) || null),
    showLogo: true,
    showPrice: false,
    showDuration: false,
    showReference: true,
    showPhone: false,
    showAddress: false,
    showQr: true,
    showPoweredBy: !(b?.remove_powered_by ?? false),
  }
  const active = card.member.status === "active"
  const m = card.member
  return {
    style,
    renderable: {
      memberNo: formatMemberNo(m.member_no, card.settings.idPrefix),
      name: m.name ?? "Member",
      planName: m.planName,
      statusLabel: active ? "Active" : m.status === "pending" ? "ID to be checked" : m.status === "expired" ? "Expired" : "Not active",
      active,
      memberSince: formatDate(m.joined_at, card.timeZone) || null,
      validUntil: m.expires_at ? formatDate(m.expires_at, card.timeZone) || null : null,
      visitsLabel: p.showVisits ? String(card.visits) : null,
      qrValue: `${MEMBER_QR_PREFIX}${m.qr_token}`,
      showTier: p.showTier,
      showMemberSince: p.showMemberSince,
    },
  }
}

async function uploadCard(supabase: SupabaseClient, tenantId: string, memberId: string, png: Buffer): Promise<string> {
  const path = `${tenantId}/member-${memberId}.png`
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, png, { contentType: "image/png", upsert: true, cacheControl: "60" })
  if (error) throw error
  return `${supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
}

/** Plain QR only (used when the Member ID ticket is switched off, or as the fallback if the image fails). */
async function sendPlainQr(tenantId: string, memberId: string, qrToken: string, phone: string, caption: string): Promise<void> {
  const url = await generateTicketQrCode(tenantId, `member-${memberId}`, `${MEMBER_QR_PREFIX}${qrToken}`)
  await sendWhatsAppImageMessage(tenantId, phone, url, caption)
}

/**
 * Draws and sends the Member ID AFTER the current request has finished. Never throws.
 * `caption` is the short line under the image (e.g. "Your Member ID").
 */
export function scheduleMemberIdImage(tenantId: string, memberId: string, phone: string, caption = "Your Member ID"): void {
  try {
    after(async () => {
      const supabase = getSupabaseServerClient()
      let qrToken = ""
      try {
        if (!supabase) throw new Error("Supabase client unavailable")
        const card = await loadMemberCard(supabase, tenantId, memberId)
        qrToken = card.member.qr_token
        if (!card.settings.pass.memberIdTicket) {
          await sendPlainQr(tenantId, memberId, qrToken, phone, caption)
          return
        }
        const { style, renderable } = await buildLook(card)
        const url = await uploadCard(supabase, tenantId, memberId, await renderMemberIdPng(style, renderable))
        await sendWhatsAppImageMessage(tenantId, phone, url, caption)
      } catch (err) {
        console.error("[lounge-ticket] member id failed", { tenantId, memberId, error: err instanceof Error ? err.message : String(err) })
        try {
          if (supabase && qrToken) {
            await sendWhatsAppTextMessage(tenantId, phone, "Sorry, we couldn't draw your Member ID card. Here is your QR code instead. Show it at the door.").catch(() => {})
            await sendPlainQr(tenantId, memberId, qrToken, phone, caption)
          }
        } catch {
          // the member can ask again with "my id"
        }
      }
    })
  } catch (err) {
    console.error("[lounge-ticket] could not schedule member id", { tenantId, memberId, error: err instanceof Error ? err.message : String(err) })
  }
}
