// The booking form shown inside the widget on a shop's own website.
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { getBookableServices } from "@/lib/services/shared/services-catalog"
import { buildDateOptions } from "@/lib/services/booking"
import { isProductEnabled } from "@/lib/services/plans"
import { sendsCustomerBookingEmails } from "@/lib/email/customer-email"
import { buildBrandVars } from "../../scan/[slug]/branding"
import { EmbedBooking } from "./EmbedBooking"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Book a time", robots: { index: false, follow: false } }

export default async function EmbedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const db = getSupabaseServerClient()
  const { data: tenant } = await db.from("tenants").select("id, name").eq("slug", slug).eq("status", "active").maybeSingle()
  if (!tenant) notFound()
  const id = String(tenant.id)
  const [widget, rules, brand, enabled] = await Promise.all([
    db.from("tenant_widget_settings").select("enabled").eq("tenant_id", id).maybeSingle(),
    db.from("booking_settings").select("require_payment").eq("tenant_id", id).maybeSingle(),
    db.from("tenant_branding").select("display_name, primary_color, secondary_color").eq("tenant_id", id).maybeSingle(),
    isProductEnabled(db, id, "booking"),
  ])
  const open = widget.data?.enabled && enabled && !rules.error && rules.data?.require_payment !== true
  const [services, dates] = open ? await Promise.all([getBookableServices(id), buildDateOptions(id)]) : [[], []]

  const askEmail = open ? await sendsCustomerBookingEmails(id) : false

  return (
    <main style={{ ...(buildBrandVars(brand.data?.primary_color, brand.data?.secondary_color) as CSSProperties), minHeight: "100dvh", boxSizing: "border-box", padding: 20, background: "#fff", color: "#0f172a", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 22, marginTop: 0 }}>{brand.data?.display_name || tenant.name}</h1>
      {open ? (
        <EmbedBooking slug={slug} services={services.map((s) => ({ id: s.id, name: s.name }))} dates={dates} askEmail={askEmail} />
      ) : (
        <p>Online booking isn’t available here. Please contact the shop.</p>
      )}
    </main>
  )
}
