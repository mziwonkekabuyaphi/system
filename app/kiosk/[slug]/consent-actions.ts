"use server"

// app/kiosk/[slug]/consent-actions.ts
/**
 * Public Server Actions for the kiosk's "Send me WhatsApp updates" checkbox.
 *
 * Same trust model as ./actions.ts: the tenant is re-resolved from (slug, status = 'active') on every
 * call and a tenantId is never accepted from the client.
 *
 * WHY A SEPARATE TABLE: the queue insert fires the "joined" WhatsApp message immediately (DB trigger),
 * before the customer row's consent could be updated. So consent is recorded first in whatsapp_optins,
 * keyed by the last 9 digits of the phone, and the queue-notify edge function checks it.
 */

import { headers } from "next/headers"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

async function resolveTenantId(slug: string): Promise<string | null> {
  const supabase = getSupabaseServerClient()
  if (!supabase) return null
  const { data } = await supabase.from("tenants").select("id").eq("slug", slug).eq("status", "active").maybeSingle()
  return (data?.id as string | undefined) ?? null
}

/** Only offer the checkbox when this shop actually has WhatsApp connected. */
export async function isWhatsAppAvailable(slug: string): Promise<boolean> {
  try {
    const supabase = getSupabaseServerClient()
    const tenantId = await resolveTenantId(slug)
    if (!supabase || !tenantId) return false
    const { data } = await supabase
      .from("tenant_whatsapp_integrations")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .maybeSingle()
    return !!data
  } catch {
    return false
  }
}

export async function recordWhatsAppOptIn(slug: string, phone: string): Promise<{ ok: boolean }> {
  try {
    // Cheap input limits first: this is a public endpoint, so nothing oversized gets as far as the database.
    if (typeof slug !== "string" || slug.length === 0 || slug.length > 64) return { ok: false }
    if (typeof phone !== "string" || phone.length > 40) return { ok: false }
    const digits = phone.replace(/\D/g, "")
    if (digits.length < 9 || digits.length > 15) return { ok: false }

    const supabase = getSupabaseServerClient()
    const tenantId = await resolveTenantId(slug)
    if (!supabase || !tenantId) return { ok: false }

    // Anyone on the internet can call this, and it records a "yes, message me" for a number. Without a limit, a
    // script could opt thousands of strangers in and the shop would later message people who never agreed (which
    // also hurts the shop's WhatsApp quality rating). The limits are generous on purpose: one kiosk PC shares ONE
    // public address for every customer in the venue, so a busy night must never be blocked. If the limiter
    // itself errors, the kiosk carries on rather than failing a real customer.
    const h = await headers()
    const ip = (h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim() || "unknown"
    const [perAddress, perShop] = await Promise.all([
      supabase.rpc("check_rate_limit", { p_key: `kiosk-optin:${tenantId}:${ip}`, p_limit: 120, p_window_seconds: 3600 }),
      supabase.rpc("check_rate_limit", { p_key: `kiosk-optin:${tenantId}`, p_limit: 600, p_window_seconds: 3600 }),
    ])
    if (perAddress.data === false || perShop.data === false) {
      console.warn("[kiosk] recordWhatsAppOptIn rate limited", { slug })
      return { ok: false }
    }

    const { error } = await supabase
      .from("whatsapp_optins")
      .upsert({ tenant_id: tenantId, phone_key: digits.slice(-9), source: "kiosk" }, { onConflict: "tenant_id,phone_key", ignoreDuplicates: true })
    if (error) {
      console.error("[kiosk] recordWhatsAppOptIn failed", { slug, error: error.message })
      return { ok: false }
    }
    return { ok: true }
  } catch (error) {
    console.error("[kiosk] recordWhatsAppOptIn failed", { slug, error })
    return { ok: false }
  }
}
