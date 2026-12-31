// Which websites may show /embed/<slug> in a frame. Anything unknown or failing means "nobody but us".
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { toOrigin } from "@/lib/widget"

export async function frameAncestors(slug: string): Promise<string> {
  try {
    const db = getSupabaseServerClient()
    const { data: tenant } = await db.from("tenants").select("id").eq("slug", slug).eq("status", "active").maybeSingle()
    if (!tenant) return "frame-ancestors 'self'"
    const { data } = await db.from("tenant_widget_settings").select("enabled, allowed_origins").eq("tenant_id", tenant.id).maybeSingle()
    const origins = data?.enabled ? ((data.allowed_origins ?? []) as string[]).map(toOrigin).filter(Boolean) : []
    return ["frame-ancestors 'self'", ...origins].join(" ")
  } catch {
    return "frame-ancestors 'self'"
  }
}
