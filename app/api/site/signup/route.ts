// app/api/site/signup/route.ts
//
// POST /api/site/signup: the "Join our list" form on a shop's landing page.
// All the rules live in lib/site/signup-core.ts (and are tested without a database); this file only supplies the real database,
// reads the request safely and sets the response headers. Read that file's header for what the route will and won't do.
//
//   - The body is a small JSON object (2 KB at most); anything else is a plain 400.
//   - The tenant is found from the slug and re-checked on every call; a tenant id is never accepted from the browser.
//   - Nothing about the visitor is kept except what the form asked for (number, optional first name, the consent record):
//     no IP address, no device details.
import { NextRequest, NextResponse } from "next/server"

import { SIGNUP_DAILY_CAP, handleSignup, makeLimiter, type SignupDb } from "@/lib/site/signup-core"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"

export const dynamic = "force-dynamic"

const MAX_BODY = 2_000
const allow = makeLimiter(8, 10 * 60_000) // 8 tries per visitor address per 10 minutes

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" } as const
const json = (status: number, body: unknown) => NextResponse.json(body, { status, headers: HEADERS })

function realDb(client: NonNullable<ReturnType<typeof getSupabaseServerClient>>): SignupDb {
  return {
    async tenantBySlug(slug) {
      const { data, error } = await client.from("tenants").select("id, name").eq("slug", slug).eq("status", "active").maybeSingle()
      if (error) throw new Error("tenant lookup failed")
      return data ? { id: data.id as string, name: data.name as string } : null
    },
    async siteFor(tenantId) {
      const { data, error } = await client.from("tenant_sites").select("published, is_published, template, published_template").eq("tenant_id", tenantId).maybeSingle()
      if (error) throw new Error("site lookup failed")
      return data ? { published: data.published, isPublished: data.is_published === true, template: String(data.published_template ?? data.template ?? "") } : null
    },
    webEnabled: (tenantId) => isModuleEnabled(tenantId, "web"),
    async signupsSince(tenantId, sinceIso) {
      const { count, error } = await client.from("site_signups").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("created_at", sinceIso)
      if (error) throw new Error("count failed")
      return count ?? SIGNUP_DAILY_CAP // unknown = treat as full rather than let a flood through
    },
    async findByKey(tenantId, phoneKey) {
      const { data, error } = await client.from("site_signups").select("id, status, name").eq("tenant_id", tenantId).eq("phone_key", phoneKey).maybeSingle()
      if (error) throw new Error("lookup failed")
      return data ? { id: data.id as string, status: data.status === "unsubscribed" ? "unsubscribed" : "subscribed", name: (data.name as string | null) ?? null } : null
    },
    async insert(row) {
      const { error } = await client.from("site_signups").insert({
        tenant_id: row.tenantId,
        phone: row.phone,
        phone_key: row.phoneKey,
        name: row.name,
        source: row.source,
        status: "subscribed",
        consent_text: row.consentText,
        consent_version: row.consentVersion,
        consented_at: row.consentedAt,
      })
      // 23505 = the same number was added a moment ago by another request: exactly what we wanted, so not an error.
      if (error && error.code !== "23505") throw new Error("insert failed")
    },
    async updateName(id, name) {
      const { error } = await client.from("site_signups").update({ name, updated_at: new Date().toISOString() }).eq("id", id)
      if (error) throw new Error("update failed")
    },
  }
}

export async function POST(request: NextRequest) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"

  let input: unknown = null
  try {
    const raw = await request.text()
    if (raw.length > MAX_BODY) return json(400, { ok: false, error: "invalid" })
    input = JSON.parse(raw)
  } catch {
    input = null // not JSON: handleSignup answers 400 (after counting the try against this visitor's limit)
  }

  // A missing or broken database configuration must never become an unhandled error: the form rules still run and the answer is a clean 503.
  let client: ReturnType<typeof getSupabaseServerClient> | null = null
  try {
    client = getSupabaseServerClient()
  } catch {
    client = null
  }
  if (!client) {
    // no database in this environment: the form rules still apply, nothing can be stored
    const result = await handleSignup({ db: unavailableDb, input, allow, ip })
    return json(result.status, result.body)
  }
  const result = await handleSignup({ db: realDb(client), input, allow, ip })
  return json(result.status, result.body)
}

const unavailableDb: SignupDb = {
  async tenantBySlug() { throw new Error("no database") },
  async siteFor() { throw new Error("no database") },
  async webEnabled() { throw new Error("no database") },
  async signupsSince() { throw new Error("no database") },
  async findByKey() { throw new Error("no database") },
  async insert() { throw new Error("no database") },
  async updateName() { throw new Error("no database") },
}
