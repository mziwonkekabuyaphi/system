"use server"

import { platformOrigin } from "@/lib/domains/custom-domain-routing"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { toOrigin } from "@/lib/widget"

export async function saveWidget(enabled: boolean, websites: string) {
  const check = await requireTenantPermission("bookings.manage")
  if (!check.ok) return { ok: false as const, message: check.error }
  const lines = String(websites).split(/[\s,]+/).filter(Boolean).slice(0, 5)
  const origins = lines.map(toOrigin)
  if (origins.some((o) => !o)) return { ok: false as const, message: "Use full website addresses, like https://www.myshop.co.za" }
  const { error } = await getSupabaseServerClient()
    .from("tenant_widget_settings")
    .upsert({ tenant_id: check.member.tenantId, enabled: enabled === true, allowed_origins: origins, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
  return error ? { ok: false as const, message: "Couldn’t save. Has the widget migration been run?" } : { ok: true as const, message: "Saved." }
}

/** What the Settings > Booking widget screen shows. */
export async function getWidget() {
  const check = await requireTenantPermission("bookings.manage")
  if (!check.ok) return { ok: false as const, error: check.error }
  const db = getSupabaseServerClient()
  const [tenant, widget] = await Promise.all([
    db.from("tenants").select("slug").eq("id", check.member.tenantId).maybeSingle(),
    db.from("tenant_widget_settings").select("enabled, allowed_origins").eq("tenant_id", check.member.tenantId).maybeSingle(),
  ])
  if (widget.error) return { ok: false as const, error: "Couldn’t load the widget. Has the widget migration been run?" }
  return {
    ok: true as const,
    enabled: widget.data?.enabled === true,
    websites: ((widget.data?.allowed_origins ?? []) as string[]).join("\n"),
    snippet: `<script src="${platformOrigin() ?? ""}/widget.js" data-shop="${tenant.data?.slug ?? ""}"></script>`,
  }
}
