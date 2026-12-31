import type { Metadata } from "next"
import { platformOrigin } from "@/lib/domains/custom-domain-routing"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { WidgetForm } from "./WidgetForm"

export const metadata: Metadata = { title: "Website booking widget" }

export default async function WidgetPage() {
  const check = await requireTenantPermission("bookings.manage")
  if (!check.ok) return <p className="p-4 text-ink">{check.error}</p>
  const db = getSupabaseServerClient()
  const [tenant, widget] = await Promise.all([
    db.from("tenants").select("slug").eq("id", check.member.tenantId).maybeSingle(),
    db.from("tenant_widget_settings").select("enabled, allowed_origins").eq("tenant_id", check.member.tenantId).maybeSingle(),
  ])
  const snippet = `<script src="${platformOrigin() ?? ""}/widget.js" data-shop="${tenant.data?.slug ?? ""}"></script>`
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <a href="/admin" className="text-sm text-ink-muted">Back to admin</a>
      <h1 className="text-xl text-ink">Booking widget for your own website</h1>
      <p className="text-sm text-ink-muted">Customers book without leaving your site. It doesn’t take payment yet: it stays closed while “Customers pay when they book” is on.</p>
      <WidgetForm enabled={widget.data?.enabled === true} websites={(widget.data?.allowed_origins ?? []).join("\n")} snippet={snippet} />
    </div>
  )
}
