import { cookies } from "next/headers"
import { AdminThemeShell } from "./ThemeShell"
import { THEME_COOKIE } from "./theme-cookie"
// app/admin/layout.tsx
import type { ReactNode } from "react"
import { Inter, Space_Grotesk } from "next/font/google"
import { redirect } from "next/navigation"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"

/**
 * Fonts scoped to /admin only, not added to the root layout. Space Grotesk carries
 * the headings in both the light and dark themes (set via --font-admin-serif in
 * app/theme-admin.css); Inter stays quiet underneath for the actual operational
 * data (times, prices, lists) where legibility matters more than personality.
 */
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
})

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
})

// Access protection: every /admin page and Server Action now requires a
// signed-in user with an active tenant_members row (see
// lib/tenant/current-tenant-member.ts). requireTenantMember() redirects
// to /login when either condition fails — nothing under /admin renders
// for a signed-out or tenant-less visitor.
//
// This only covers /admin's own React tree. If middleware.ts exists at
// the repo root, add "/admin/:path*" to its matcher too, so a signed-out
// request never even reaches this layout — see the auth module's README.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { tenantId } = await requireTenantMember()

  // A shop that signed itself up waits for a platform admin to approve it (status 'pending'),
  // and a declined one is 'inactive'. Neither gets the admin; both see the status page instead.
  const supabase = getSupabaseServerClient()
  let dark = false
  if (supabase) {
    const { data: tenant } = await supabase.from("tenants").select("status").eq("id", tenantId).maybeSingle()
    if (tenant && (tenant.status === "pending" || tenant.status === "inactive")) redirect("/onboarding/pending")

    // Per-shop dark look (Settings > Branding). Read here so the first paint is already dark, with no flash.
    const { data: look } = await supabase.from("tenant_branding").select("admin_theme").eq("tenant_id", tenantId).maybeSingle()
    dark = look?.admin_theme === "dark"
  }

  const choice = (await cookies()).get(THEME_COOKIE)?.value

  return (
    <AdminThemeShell
      shopTheme={dark ? "dark" : "cream"}
      personal={choice === "dark" || choice === "cream" ? choice : null}
      className={`${inter.variable} ${spaceGrotesk.variable} min-h-screen bg-admin-body [font-family:var(--font-inter)] antialiased`}
    >
      {/* Font Awesome, for the WhatsApp icon on the Inbox tab (same CDN + version the Rands dashboard uses). */}
      <link
        rel="stylesheet"
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
        precedence="default"
      />
      {children}
    </AdminThemeShell>
  )
}
