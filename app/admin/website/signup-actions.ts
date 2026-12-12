// app/admin/website/signup-actions.ts
"use server"

/**
 * Server Actions for the owner's "Sign-ups" list (Settings > Landing Page). The list is personal data, so every call:
 *   1. requireTenantPermission("settings.manage"): tenantId comes from the membership, never the browser;
 *   2. isModuleEnabled(tenantId, "web");
 *   3. runs on the service-role client and is filtered by tenant_id AND the row's id, so one shop can never touch another's list.
 * The owner can see the list, download the people who are currently subscribed, mark someone as having opted out (they are then left
 * out of downloads and the website form will NOT subscribe them again) or put them back, and delete a person for good.
 */

import { signupsCsv, type SignupRow } from "@/lib/site/signup"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"

type Fail = { ok: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>
type Scope = { ok: true; db: ServerClient; tenantId: string } | Fail
const GENERIC = "Something went wrong. Please try again."
const fail = (error: string): Fail => ({ ok: false, error })
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LIST_LIMIT = 200
const EXPORT_LIMIT = 10_000

async function scoped(): Promise<Scope> {
  const check = await requireTenantPermission("settings.manage")
  if (!check.ok) return fail(check.error)
  const tenantId = check.member.tenantId
  if (!(await isModuleEnabled(tenantId, "web"))) return fail("The landing page isn't switched on for your business.")
  const db = getSupabaseServerClient()
  if (!db) return fail("Supabase isn't configured.")
  return { ok: true, db, tenantId }
}

const toRow = (r: Record<string, unknown>): SignupRow => ({
  id: String(r.id),
  name: (r.name as string | null) ?? null,
  phone: String(r.phone),
  status: r.status === "unsubscribed" ? "unsubscribed" : "subscribed",
  source: String(r.source ?? "website"),
  consentedAt: String(r.consented_at),
  createdAt: String(r.created_at),
})

export interface SignupList { rows: SignupRow[]; subscribed: number; unsubscribed: number; truncated: boolean }

/** The newest sign-ups (up to 200) and the totals. */
export async function listSignups(): Promise<{ ok: true; list: SignupList } | Fail> {
  try {
    const s = await scoped()
    if (!s.ok) return s
    const [rows, sub, unsub] = await Promise.all([
      s.db.from("site_signups").select("id, name, phone, status, source, consented_at, created_at").eq("tenant_id", s.tenantId).order("created_at", { ascending: false }).limit(LIST_LIMIT),
      s.db.from("site_signups").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "subscribed"),
      s.db.from("site_signups").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId).eq("status", "unsubscribed"),
    ])
    if (rows.error) return fail(GENERIC)
    const subscribed = sub.count ?? 0
    const unsubscribed = unsub.count ?? 0
    return { ok: true, list: { rows: ((rows.data ?? []) as Record<string, unknown>[]).map(toRow), subscribed, unsubscribed, truncated: subscribed + unsubscribed > LIST_LIMIT } }
  } catch {
    return fail(GENERIC)
  }
}

/** The people currently subscribed, as a spreadsheet-safe CSV (see lib/site/signup.ts). */
export async function exportSignups(): Promise<{ ok: true; csv: string; count: number } | Fail> {
  try {
    const s = await scoped()
    if (!s.ok) return s
    const { data, error } = await s.db
      .from("site_signups")
      .select("id, name, phone, status, source, consented_at, created_at")
      .eq("tenant_id", s.tenantId)
      .eq("status", "subscribed")
      .order("created_at", { ascending: true })
      .limit(EXPORT_LIMIT)
    if (error) return fail(GENERIC)
    const rows = ((data ?? []) as Record<string, unknown>[]).map(toRow)
    return { ok: true, csv: signupsCsv(rows), count: rows.length }
  } catch {
    return fail(GENERIC)
  }
}

/** Mark a person as opted out (or put them back when they ask to be). */
export async function setSignupStatus(id: string, status: "subscribed" | "unsubscribed"): Promise<{ ok: true } | Fail> {
  try {
    if (!ID.test(id) || (status !== "subscribed" && status !== "unsubscribed")) return fail("That person could not be found.")
    const s = await scoped()
    if (!s.ok) return s
    const now = new Date().toISOString()
    const { data, error } = await s.db
      .from("site_signups")
      .update({ status, unsubscribed_at: status === "unsubscribed" ? now : null, updated_at: now })
      .eq("tenant_id", s.tenantId)
      .eq("id", id)
      .select("id")
    if (error) return fail(GENERIC)
    return (data ?? []).length > 0 ? { ok: true } : fail("That person could not be found.")
  } catch {
    return fail(GENERIC)
  }
}

/** Delete a person and their consent record for good (for example when they ask for their number to be removed). */
export async function deleteSignup(id: string): Promise<{ ok: true } | Fail> {
  try {
    if (!ID.test(id)) return fail("That person could not be found.")
    const s = await scoped()
    if (!s.ok) return s
    const { data, error } = await s.db.from("site_signups").delete().eq("tenant_id", s.tenantId).eq("id", id).select("id")
    if (error) return fail(GENERIC)
    return (data ?? []).length > 0 ? { ok: true } : fail("That person could not be found.")
  } catch {
    return fail(GENERIC)
  }
}
