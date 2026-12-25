// app/track/[token]/data.ts
//
// Server-only loader for the public tracking page. The token IS the credential: it is matched exactly
// (32 hex chars, 122 random bits), and the service-role client is used only to read this ONE order plus
// the shop's display settings. Everything is trimmed through buildTrackingModel before it reaches the page,
// so no phone number or street address ever leaves the server.

import { cache } from "react"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { TRACKING_TOKEN_RE } from "@/lib/services/orders/orders.tracking"
import { buildTrackingModel, type TrackingModel, type TrackingOrderRow } from "@/lib/services/orders/orders.tracking-model"

export interface TrackingShop {
  name: string
  logoUrl: string | null
  accent: string | null
  /** Readable text colour on top of the accent (hero card, buttons). */
  onAccent: string
  showPoweredBy: boolean
  timezone: string
  /** Digits only, with country code, for a wa.me link. Null when the shop has no number on file. */
  contactPhone: string | null
}

export type TrackingLookup =
  | { status: "ok"; model: TrackingModel; shop: TrackingShop; serverNow: string }
  | { status: "not_found" }
  | { status: "error" }

const ORDER_SELECT = `tenant_id, order_number, status, fulfilment, scheduled_for, created_at, updated_at, picked_up_at,
  delivery_area_name, delivery_address, delivery_fee, delivered_at, table_label, total_amount, payment_status, customer_name,
  order_drivers ( name, phone ),
  order_items ( product_name, quantity, unit_price, subtotal )`

const DEFAULT_TIMEZONE = "Africa/Johannesburg"
/** WCAG relative luminance: dark text on light brand colours, white on dark ones. */
export function readableOn(hex: string | null): string {
  if (!hex) return "#ffffff"
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return lum > 0.4 ? "#111827" : "#ffffff"
}
/** Digits only, international. A local 0-prefixed 10-digit number is read as South African (+27). */
export function waDigits(v: unknown): string | null {
  const raw = typeof v === "string" ? v.replace(/\D/g, "") : ""
  const d = raw.length === 10 && raw.startsWith("0") ? `27${raw.slice(1)}` : raw
  return d.length >= 9 && d.length <= 15 ? d : null
}
export const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)

export function safeTimezone(tz: unknown): string {
  const t = text(tz)
  if (!t) return DEFAULT_TIMEZONE
  try {
    new Intl.DateTimeFormat("en-ZA", { timeZone: t })
    return t
  } catch {
    return DEFAULT_TIMEZONE
  }
}

/** One lookup per request (page + metadata share it). */
export const loadTracking = cache(async (token: string): Promise<TrackingLookup> => {
  if (!TRACKING_TOKEN_RE.test(token)) return { status: "not_found" }
  const db = getSupabaseServerClient()
  if (!db) return { status: "error" }

  const { data: order, error } = await db.from("orders").select(ORDER_SELECT).eq("tracking_token", token).maybeSingle()
  if (error) {
    console.error("[track] order lookup failed:", error.message)
    return { status: "error" }
  }
  if (!order) return { status: "not_found" }

  const tenantId = String((order as { tenant_id: string }).tenant_id)
  const [tenant, branding, settings, orderSettings, addressSetting, integrations] = await Promise.all([
    db.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    db.from("tenant_branding").select("display_name,logo_url,primary_color,remove_powered_by").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_settings").select("timezone,brand_name,currency,contact_phone").eq("tenant_id", tenantId).maybeSingle(),
    db.from("order_settings").select("prep_time_minutes,delivery_time_minutes").eq("tenant_id", tenantId).maybeSingle(),
    // Separate, error-tolerant read: if the migration hasn't run yet the address simply stays visible (default on).
    db.from("order_settings").select("tracking_show_address").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenant_whatsapp_integrations").select("display_phone_number,status").eq("tenant_id", tenantId).limit(5),
  ])

  const b = (branding.data ?? {}) as Record<string, unknown>
  const s = (settings.data ?? {}) as Record<string, unknown>
  const o = (orderSettings.data ?? {}) as Record<string, unknown>
  const logo = text(b.logo_url)
  const accent = text(b.primary_color)
  const timezone = safeTimezone(s.timezone)
  const now = new Date()
  const showAddress = (addressSetting.data as { tracking_show_address?: boolean } | null)?.tracking_show_address !== false
  // The number customers already chat to on WhatsApp first; the shop's contact phone as a fallback.
  const integ = ((integrations.data ?? []) as Array<{ display_phone_number: string | null; status: unknown }>).find((r) => String(r.status) === "active")
  const contactPhone = waDigits(integ?.display_phone_number) ?? waDigits(s.contact_phone)

  const model = buildTrackingModel(
    order as unknown as TrackingOrderRow,
    {
      prepMinutes: Number(o.prep_time_minutes ?? 0),
      deliveryMinutes: Number(o.delivery_time_minutes ?? 0),
      currency: text(s.currency) ?? "ZAR",
      timezone,
    },
    now,
  )

  return {
    status: "ok",
    model: showAddress ? model : { ...model, address: null },
    serverNow: now.toISOString(),
    shop: {
      name: text(b.display_name) ?? text(s.brand_name) ?? text((tenant.data as { name?: string } | null)?.name) ?? "Your order",
      // Rendered in an <img>: https only. Colour goes into a style attribute: strict #rrggbb only.
      logoUrl: logo && /^https:\/\//i.test(logo) ? logo : null,
      accent: accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : null,
      onAccent: readableOn(accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : null),
      showPoweredBy: b.remove_powered_by !== true,
      timezone,
      contactPhone,
    },
  }
})
