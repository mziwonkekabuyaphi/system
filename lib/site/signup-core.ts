// lib/site/signup-core.ts
//
// What happens when someone submits the "Join our list" form, written against a tiny database interface so every rule can be
// tested without a database (tools/site-render-check/test-signup.ts). The route (app/api/site/signup/route.ts) supplies the real one.
//
// The rules, in order:
//   1. A bot that fills the hidden field gets the same "you're in" answer and nothing is stored.
//   2. The visitor must have agreed (the box is never pre-ticked) and the number must be a real one.
//   3. Only for a shop whose site is PUBLISHED with the Website module on AND the owner switched "Newsletter sign-up" on (read from
//      the published content, never from the request). Every other case is the same "not found".
//   4. A shop can't be flooded: one visitor address is limited, and a shop takes at most SIGNUP_DAILY_CAP new sign-ups a day.
//   5. The same number is never listed twice. Someone who already said STOP is NOT re-subscribed by the form (otherwise anyone could
//      switch a stranger's messages back on by typing their number); the shop can re-add them if the person asks.
//   6. The answer is the same whether the number was new or already on the list, so the form can't be used to find out who is on it.

import { CONSENT_VERSION, cleanSignupName, consentText, normalizePhone } from "./signup"
import { sanitizeContent, isTemplate } from "./types"

export const SIGNUP_DAILY_CAP = 300
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/i

export interface NewSignup {
  tenantId: string
  phone: string
  phoneKey: string
  name: string | null
  source: string
  consentText: string
  consentVersion: number
  consentedAt: string
}

export interface SignupDb {
  tenantBySlug(slug: string): Promise<{ id: string; name: string } | null>
  siteFor(tenantId: string): Promise<{ published: unknown; isPublished: boolean; template: string } | null>
  webEnabled(tenantId: string): Promise<boolean>
  signupsSince(tenantId: string, sinceIso: string): Promise<number>
  findByKey(tenantId: string, phoneKey: string): Promise<{ id: string; status: "subscribed" | "unsubscribed"; name: string | null } | null>
  insert(row: NewSignup): Promise<void>
  updateName(id: string, name: string): Promise<void>
}

export type SignupError = "invalid" | "consent" | "phone" | "not_found" | "busy" | "unavailable"
export type SignupResult = { status: 200; body: { ok: true } } | { status: 400 | 404 | 429 | 503; body: { ok: false; error: SignupError } }

const ok = (): SignupResult => ({ status: 200, body: { ok: true } })
const fail = (status: 400 | 404 | 429 | 503, error: SignupError): SignupResult => ({ status, body: { ok: false, error } })

export async function handleSignup(args: { db: SignupDb; input: unknown; allow: (key: string) => boolean; ip: string; now?: Date }): Promise<SignupResult> {
  const { db, input, ip } = args
  const now = args.now ?? new Date()

  if (!args.allow(ip)) return fail(429, "busy")
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail(400, "invalid")
  const r = input as Record<string, unknown>

  // 1. the hidden "website" field: people never see it, bots fill every field they find
  if (typeof r.website === "string" && r.website.trim() !== "") return ok()

  const slug = typeof r.slug === "string" ? r.slug.trim() : ""
  if (!SLUG.test(slug)) return fail(400, "invalid")
  // 2. agreement and a real number
  if (r.consent !== true) return fail(400, "consent")
  const phone = normalizePhone(r.phone)
  if (!phone) return fail(400, "phone")
  const name = cleanSignupName(r.name)

  try {
    // 3. the shop, its published page and the owner's switch
    const tenant = await db.tenantBySlug(slug)
    if (!tenant) return fail(404, "not_found")
    const [site, web] = await Promise.all([db.siteFor(tenant.id), db.webEnabled(tenant.id)])
    if (!web || !site?.isPublished || !site.published || !isTemplate(site.template)) return fail(404, "not_found")
    if (!sanitizeContent(site.published, tenant.name, site.template).show.newsletter) return fail(404, "not_found")

    // 4. a shop can't be flooded
    const since = new Date(now.getTime() - 24 * 3_600_000).toISOString()
    if ((await db.signupsSince(tenant.id, since)) >= SIGNUP_DAILY_CAP) return fail(429, "busy")

    // 5. never twice; never re-subscribe someone who opted out
    const existing = await db.findByKey(tenant.id, phone.key)
    if (existing) {
      if (existing.status === "subscribed" && name && !existing.name) await db.updateName(existing.id, name)
      return ok() // 6. same answer either way
    }
    await db.insert({
      tenantId: tenant.id,
      phone: phone.phone,
      phoneKey: phone.key,
      name: name || null,
      source: "website",
      consentText: consentText(tenant.name),
      consentVersion: CONSENT_VERSION,
      consentedAt: now.toISOString(),
    })
    return ok()
  } catch {
    return fail(503, "unavailable") // never leak why
  }
}

/** A small in-memory limiter: at most `max` tries per key in `windowMs`. Shared by the route; a restart resets it, which is fine for abuse control. */
export function makeLimiter(max: number, windowMs: number): (key: string) => boolean {
  const hits = new Map<string, { count: number; resetAt: number }>()
  return (key) => {
    const now = Date.now()
    if (hits.size > 5_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k)
    const h = hits.get(key)
    if (!h || h.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs })
      return true
    }
    h.count += 1
    return h.count <= max
  }
}
