"use server"

// app/admin/settings/email-actions.ts
// Server Actions for Settings > Email Settings. The tenant always comes from the signed-in user's membership,
// never from the browser.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isProductEnabled } from "@/lib/services/plans"
import { sendEmail } from "@/lib/email/send"
import { emailIsConfigured, emailIsInTestMode } from "@/lib/email/resend"
import { cleanEmailRules, type EmailRules } from "@/lib/email/events"

export type EmailActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string }

export interface EmailSettings {
  configured: boolean
  testMode: boolean
  contactEmail: string | null
  enabled: boolean
  rules: EmailRules
  products: { booking: boolean; queue: boolean }
  recent: Array<{ id: string; createdAt: string; event: string; recipientHint: string | null; status: string; detail: string | null }>
}

const GENERIC_ERROR = "Something went wrong. Please try again."
// Every shop shares the platform's sending limit, so tests are kept small.
const MAX_TESTS_PER_HOUR = 5

async function scope() {
  const check = await requireTenantPermission("settings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const db = getSupabaseServerClient()
  const tenantId = check.member.tenantId
  const [booking, queue] = await Promise.all([isProductEnabled(db, tenantId, "booking"), isProductEnabled(db, tenantId, "queue")])
  if (!booking && !queue) return { ok: false as const, error: "Email is available with Booking or Queue switched on." }
  return { ok: true as const, db, tenantId, products: { booking, queue } }
}

export async function loadEmailSettings(): Promise<EmailActionResult<EmailSettings>> {
  const s = await scope()
  if (!s.ok) return s

  const [settings, log, tenantSettings] = await Promise.all([
    s.db.from("tenant_email_settings").select("enabled, rules").eq("tenant_id", s.tenantId).maybeSingle(),
    s.db
      .from("email_send_log")
      .select("id, created_at, event, recipient_hint, status, detail")
      .eq("tenant_id", s.tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
    s.db.from("tenant_settings").select("contact_email").eq("tenant_id", s.tenantId).maybeSingle(),
  ])
  if (settings.error || log.error) {
    return { ok: false, error: "Email settings couldn't load. Check that the email database file has been run, then refresh." }
  }

  return {
    ok: true,
    data: {
      configured: emailIsConfigured(),
      testMode: emailIsInTestMode(),
      contactEmail: (tenantSettings.data?.contact_email as string | null) || null,
      enabled: settings.data?.enabled === true,
      rules: cleanEmailRules(settings.data?.rules),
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

export async function saveEmailSettings(enabled: boolean, rules: EmailRules): Promise<EmailActionResult> {
  const s = await scope()
  if (!s.ok) return s
  const { error } = await s.db
    .from("tenant_email_settings")
    .upsert(
      { tenant_id: s.tenantId, enabled: enabled === true, rules: cleanEmailRules(rules), updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" },
    )
  return error ? { ok: false, error: GENERIC_ERROR } : { ok: true, data: undefined }
}

export async function sendTestEmail(address: string): Promise<EmailActionResult> {
  const s = await scope()
  if (!s.ok) return s

  const { count, error } = await s.db
    .from("email_send_log")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", s.tenantId)
    .eq("event", "test")
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString())
  if (error) return { ok: false, error: GENERIC_ERROR }
  if ((count ?? 0) >= MAX_TESTS_PER_HOUR) return { ok: false, error: "That's enough test emails for now. Try again in an hour." }

  const result = await sendEmail({
    tenantId: s.tenantId,
    to: typeof address === "string" ? address : "",
    subject: "Test email",
    heading: "Your email notifications work",
    lines: ["This is a test email. Your customers will see your shop's name as the sender."],
    event: "test",
  })
  return result.ok ? { ok: true, data: undefined } : { ok: false, error: result.error }
}
