"use server"

// app/admin/settings/sms-actions.ts
// Server Actions for Settings > SMS Settings. The tenant always comes from the signed-in user's membership,
// never from the browser, and the API secret is never sent back to the screen.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isProductEnabled } from "@/lib/services/plans"
import { sendSms } from "@/lib/sms/send"
import { checkSmsPortalCredentials } from "@/lib/sms/smsportal"
import { checkBulkSmsCredentials } from "@/lib/sms/bulksms"
import { isSmsProvider, smsProviderInfo, type SmsProvider } from "@/lib/sms/providers"
import { cleanRules, type SmsRules } from "@/lib/sms/events"

export type SmsActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string }

export interface SmsSettings {
  connected: { provider: SmsProvider; clientId: string; keyHint: string | null; lastError: string | null } | null
  enabled: boolean
  rules: SmsRules
  shopName: string
  products: { booking: boolean; queue: boolean }
  recent: Array<{ id: string; createdAt: string; event: string; recipientHint: string | null; status: string; detail: string | null }>
}

const GENERIC_ERROR = "Something went wrong. Please try again."
const MAX_TESTS_PER_HOUR = 10

async function scope() {
  const check = await requireTenantPermission("settings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const db = getSupabaseServerClient()
  const tenantId = check.member.tenantId
  const [booking, queue] = await Promise.all([isProductEnabled(db, tenantId, "booking"), isProductEnabled(db, tenantId, "queue")])
  if (!booking && !queue) return { ok: false as const, error: "SMS is available with Booking or Queue switched on." }
  return { ok: true as const, db, tenantId, products: { booking, queue } }
}

export async function loadSmsSettings(): Promise<SmsActionResult<SmsSettings>> {
  const s = await scope()
  if (!s.ok) return s

  const [integration, settings, log, branding, tenant] = await Promise.all([
    s.db.from("tenant_sms_integrations").select("provider, client_id, key_hint, last_error").eq("tenant_id", s.tenantId).maybeSingle(),
    s.db.from("tenant_sms_settings").select("enabled, rules").eq("tenant_id", s.tenantId).maybeSingle(),
    s.db
      .from("sms_send_log")
      .select("id, created_at, event, recipient_hint, status, detail")
      .eq("tenant_id", s.tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
    s.db.from("tenant_branding").select("display_name").eq("tenant_id", s.tenantId).maybeSingle(),
    s.db.from("tenants").select("name").eq("id", s.tenantId).maybeSingle(),
  ])
  if (integration.error || settings.error || log.error) {
    return { ok: false, error: "SMS settings couldn't load. Check that the SMS database file has been run, then refresh." }
  }

  return {
    ok: true,
    data: {
      connected: integration.data
        ? {
            provider: smsProviderInfo(integration.data.provider).value,
            clientId: integration.data.client_id as string,
            keyHint: (integration.data.key_hint as string | null) ?? null,
            lastError: (integration.data.last_error as string | null) ?? null,
          }
        : null,
      enabled: settings.data?.enabled === true,
      rules: cleanRules(settings.data?.rules),
      shopName: (branding.data?.display_name as string) || (tenant.data?.name as string) || "Your shop",
      products: s.products,
      recent: (log.data ?? []).map((r) => ({
        id: r.id as string,
        createdAt: r.created_at as string,
        event: r.event as string,
        recipientHint: (r.recipient_hint as string | null) ?? null,
        status: r.status as string,
        detail: (r.detail as string | null) ?? null,
      })),
    },
  }
}

export async function connectSms(provider: SmsProvider, rawClientId: string, rawSecret: string): Promise<SmsActionResult> {
  const s = await scope()
  if (!s.ok) return s
  if (!isSmsProvider(provider)) return { ok: false, error: "Choose your SMS provider." }
  const { name, idLabel, secretLabel } = smsProviderInfo(provider)
  const clientId = typeof rawClientId === "string" ? rawClientId.trim() : ""
  const apiSecret = typeof rawSecret === "string" ? rawSecret.trim() : ""
  if (!clientId || !apiSecret) return { ok: false, error: `Enter both the ${idLabel} and the ${secretLabel}.` }
  if (clientId.length > 200 || apiSecret.length > 200 || clientId.includes(":")) return { ok: false, error: "Those details don't look right." }

  const check = provider === "bulksms" ? checkBulkSmsCredentials : checkSmsPortalCredentials
  try {
    if (!(await check({ clientId, apiSecret }))) {
      return { ok: false, error: `${name} rejected those details. Copy them again from your ${name} account.` }
    }
  } catch {
    return { ok: false, error: `Couldn't reach ${name}. Please try again in a moment.` }
  }

  const { error } = await s.db.rpc("sms_connect_account", {
    p_tenant_id: s.tenantId,
    p_provider: provider,
    p_client_id: clientId,
    p_secret: apiSecret,
    p_key_hint: apiSecret.slice(-4),
  })
  return error ? { ok: false, error: GENERIC_ERROR } : { ok: true, data: undefined }
}

export async function disconnectSms(): Promise<SmsActionResult> {
  const s = await scope()
  if (!s.ok) return s
  const { error } = await s.db.rpc("sms_disconnect", { p_tenant_id: s.tenantId })
  if (error) return { ok: false, error: GENERIC_ERROR }
  await s.db.from("tenant_sms_settings").update({ enabled: false }).eq("tenant_id", s.tenantId)
  return { ok: true, data: undefined }
}

export async function saveSmsSettings(enabled: boolean, rules: SmsRules): Promise<SmsActionResult> {
  const s = await scope()
  if (!s.ok) return s
  const { error } = await s.db
    .from("tenant_sms_settings")
    .upsert(
      { tenant_id: s.tenantId, enabled: enabled === true, rules: cleanRules(rules), updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" },
    )
  return error ? { ok: false, error: GENERIC_ERROR } : { ok: true, data: undefined }
}

export async function sendTestSms(phone: string, checkOnly: boolean): Promise<SmsActionResult<{ segments: number }>> {
  const s = await scope()
  if (!s.ok) return s

  const { count, error } = await s.db
    .from("sms_send_log")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", s.tenantId)
    .eq("event", "test")
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString())
  if (error) return { ok: false, error: GENERIC_ERROR }
  if ((count ?? 0) >= MAX_TESTS_PER_HOUR) return { ok: false, error: "That's enough test messages for now. Try again in an hour." }

  const { data: branding } = await s.db.from("tenant_branding").select("display_name").eq("tenant_id", s.tenantId).maybeSingle()
  const shop = (branding?.display_name as string) || "Your shop"
  const result = await sendSms({
    tenantId: s.tenantId,
    to: typeof phone === "string" ? phone : "",
    text: `${shop}: this is a test SMS. Your SMS connection works.`,
    event: "test",
    testMode: checkOnly === true,
  })
  return result.ok ? { ok: true, data: { segments: result.segments } } : { ok: false, error: result.error }
}
