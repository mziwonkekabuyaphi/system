// lib/services/event-licence.ts
/**
 * Yearly Events licences: reading them, enforcing their limits, issuing and renewing them.
 * The date rules live in licence-rules.ts. Server only (service-role client).
 *
 * If the licence tables don't exist yet (migration not run), every read says "no licence", so the old
 * per-ticket billing carries on unchanged. Any other database error is thrown, never read as "no licence".
 */
import type { SupabaseClient } from "@supabase/supabase-js"

import { invalidateEffectiveCache } from "@/lib/tenant/effective-modules"
import { invalidateModuleCache } from "@/lib/tenant/modules"

import { RENEWAL_LEAD_DAYS, GRACE_DAYS, addDays, currentLicence, isFirstOfMonth, onLicenceBilling, sastToday, termEnd, type LicenceState } from "./licence-rules"

export const LICENCE_FEATURES = [
  { key: "box_office", label: "Box office", module: "box_office" },
  { key: "vvip", label: "Tables and tabs", module: "vvip" },
  { key: "reserved_seating", label: "Reserved seating", module: null },
  { key: "multi_day", label: "Multi-day events", module: null },
] as const
export type LicenceFeature = (typeof LICENCE_FEATURES)[number]["key"]

export interface LicenceEdition {
  key: string
  name: string
  annualPriceCents: number
  currency: string
  maxGateDevices: number
  maxStaff: number
  features: string[]
  sortOrder: number
  isActive: boolean
}

export interface EventLicence {
  id: string
  licenceNo: string
  tenantId: string
  editionKey: string
  editionName: string
  priceCents: number
  currency: string
  maxGateDevices: number
  maxStaff: number
  features: string[]
  startsOn: string
  endsOn: string
  status: "active" | "pending" | "cancelled"
  autoRenew: boolean
  invoiceId: string | null
  modulesAppliedAt: string | null
  cancelledFrom: string | null
  createdAt: string
}

export type CurrentLicence = { licence: EventLicence; state: LicenceState; daysLeft: number }

const LICENCE_COLUMNS =
  "id, licence_no, tenant_id, edition_key, edition_name, price_cents, currency, max_gate_devices, max_staff, features, starts_on, ends_on, status, auto_renew, invoice_id, modules_applied_at, cancelled_from, created_at"

const notMigrated = (code?: string) => ["42P01", "PGRST205"].includes(code ?? "")

const toLicence = (r: any): EventLicence => ({
  id: r.id,
  licenceNo: r.licence_no,
  tenantId: r.tenant_id,
  editionKey: r.edition_key,
  editionName: r.edition_name,
  priceCents: Number(r.price_cents),
  currency: r.currency,
  maxGateDevices: Number(r.max_gate_devices),
  maxStaff: Number(r.max_staff),
  features: r.features ?? [],
  startsOn: r.starts_on,
  endsOn: r.ends_on,
  status: r.status,
  autoRenew: r.auto_renew === true,
  invoiceId: r.invoice_id ?? null,
  modulesAppliedAt: r.modules_applied_at ?? null,
  cancelledFrom: r.cancelled_from ?? null,
  createdAt: r.created_at,
})

export async function loadEditions(db: SupabaseClient, opts: { activeOnly?: boolean } = {}): Promise<LicenceEdition[]> {
  let q = db.from("event_licence_editions").select("*").order("sort_order", { ascending: true })
  if (opts.activeOnly) q = q.eq("is_active", true)
  const { data, error } = await q
  if (error) {
    if (notMigrated(error.code)) return []
    throw new Error(`Failed to load licence editions: ${error.message}`)
  }
  return (data ?? []).map((r: any) => ({
    key: r.key,
    name: r.name,
    annualPriceCents: Number(r.annual_price_cents),
    currency: r.currency,
    maxGateDevices: Number(r.max_gate_devices),
    maxStaff: Number(r.max_staff),
    features: r.features ?? [],
    sortOrder: Number(r.sort_order),
    isActive: r.is_active === true,
  }))
}

/** All licences (any status) per shop, newest first. `tenantIds` omitted = every shop. */
export async function loadLicences(db: SupabaseClient, tenantIds?: string[]): Promise<Map<string, EventLicence[]>> {
  const out = new Map<string, EventLicence[]>()
  if (tenantIds && tenantIds.length === 0) return out
  for (let from = 0; ; from += 1000) {
    let q = db.from("event_licences").select(LICENCE_COLUMNS).order("starts_on", { ascending: false }).order("id").range(from, from + 999)
    if (tenantIds) q = q.in("tenant_id", tenantIds)
    const { data, error } = await q
    if (error) {
      if (notMigrated(error.code)) return out
      throw new Error(`Failed to load licences: ${error.message}`)
    }
    for (const r of data ?? []) {
      const l = toLicence(r)
      out.set(l.tenantId, [...(out.get(l.tenantId) ?? []), l])
    }
    if ((data ?? []).length < 1000) return out
  }
}

export async function getCurrentLicence(db: SupabaseClient, tenantId: string): Promise<CurrentLicence | null> {
  const all = (await loadLicences(db, [tenantId])).get(tenantId) ?? []
  return currentLicence(all, sastToday())
}

/** Shops whose usage for the period starting `periodStart` is covered by a licence, with that licence. */
export async function licensedForPeriod(db: SupabaseClient, tenantIds: string[], periodStart: string): Promise<Map<string, EventLicence>> {
  const out = new Map<string, EventLicence>()
  for (const [tenantId, all] of await loadLicences(db, tenantIds)) {
    if (!onLicenceBilling(all, periodStart)) continue
    const at = currentLicence(all, periodStart)
    if (at) out.set(tenantId, at.licence)
  }
  return out
}

// ---- limits ------------------------------------------------------------------------------------------

/** Why this shop can't create or publish a NEW event, or null. Never used to stop sales or the gate. */
export async function newEventBlockedReason(db: SupabaseClient, tenantId: string): Promise<string | null> {
  const current = await getCurrentLicence(db, tenantId)
  if (current?.state !== "lapsed") return null
  return `Your licence ${current.licence.licenceNo} expired on ${current.licence.endsOn}. Renew it to create new events. Events already on sale are not affected.`
}

/** Why the shop's edition doesn't allow this feature, or null. Unlicensed shops are not limited. */
export async function featureBlockedReason(db: SupabaseClient, tenantId: string, feature: LicenceFeature): Promise<string | null> {
  const current = await getCurrentLicence(db, tenantId)
  if (!current || current.licence.features.includes(feature)) return null
  const label = LICENCE_FEATURES.find((f) => f.key === feature)!.label
  return `${label} isn't part of the ${current.licence.editionName} edition. Ask us about upgrading.`
}

/** Paired gate phones: scanner phones plus staff members who have the gate screen ticked. */
export async function countGateDevices(db: SupabaseClient, tenantId: string): Promise<number> {
  const [phones, staff] = await Promise.all([
    db.from("scanner_devices").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).is("revoked_at", null),
    db.from("staff_screen_access").select("staff_id, staff!inner(active)", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("screen", "gate").eq("staff.active", true),
  ])
  if (phones.error && !notMigrated(phones.error.code)) throw new Error(phones.error.message)
  if (staff.error && !notMigrated(staff.error.code)) throw new Error(staff.error.message)
  return (phones.count ?? 0) + (staff.count ?? 0)
}

/** Why one more gate device can't be added, or null. */
export async function gateLimitReason(db: SupabaseClient, tenantId: string): Promise<string | null> {
  const current = await getCurrentLicence(db, tenantId)
  if (!current) return null
  const { maxGateDevices, editionName } = current.licence
  if ((await countGateDevices(db, tenantId)) < maxGateDevices) return null
  return `Your ${editionName} edition covers ${maxGateDevices} gate devices. Remove one, or ask us about upgrading.`
}

// ---- issuing and renewing ----------------------------------------------------------------------------

/** Switches the edition's add-ons on and the others off. Runs once per licence, on or after its start. */
export async function applyLicenceModules(db: SupabaseClient, licence: Pick<EventLicence, "id" | "tenantId" | "features">): Promise<void> {
  const keys: string[] = LICENCE_FEATURES.flatMap((f) => (f.module ? [f.module] : []))
  const { data: mods, error } = await db.from("modules").select("id, key").in("key", keys)
  if (error) throw new Error(error.message)
  const rows = (mods ?? []).map((m: any) => ({ tenant_id: licence.tenantId, module_id: m.id, enabled: licence.features.includes(m.key) }))
  if (rows.length) {
    const { error: upsertError } = await db.from("tenant_modules").upsert(rows, { onConflict: "tenant_id,module_id" })
    if (upsertError) throw new Error(upsertError.message)
  }
  for (const key of keys) invalidateModuleCache(licence.tenantId, key)
  invalidateEffectiveCache(licence.tenantId)
  const { error: markError } = await db.from("event_licences").update({ modules_applied_at: new Date().toISOString() }).eq("id", licence.id)
  if (markError) throw new Error(markError.message)
}

/** The invoice for one licence year. Reuses a voided invoice for the same period (one row per shop and period). */
async function raiseLicenceInvoice(db: SupabaseClient, l: EventLicence): Promise<string> {
  const row = {
    tenant_id: l.tenantId,
    product: "events",
    plan_key: "events",
    period_start: l.startsOn,
    period_end: l.endsOn,
    visit_count: 0,
    rate_cents: 0,
    amount_cents: l.priceCents,
    currency: l.currency,
    base_fee_cents: l.priceCents,
    status: "issued",
    paid_at: null,
    detail: { licence: { number: l.licenceNo, edition: l.editionName } },
  }
  const { data: existing } = await db
    .from("tenant_invoices")
    .select("id, status")
    .eq("tenant_id", l.tenantId)
    .eq("product", "events")
    .eq("period_start", l.startsOn)
    .eq("period_end", l.endsOn)
    .maybeSingle()
  if (existing && existing.status !== "void") throw new Error("There is already an invoice for this shop and licence year.")
  const { data, error } = existing
    ? await db.from("tenant_invoices").update(row).eq("id", existing.id).select("id").single()
    : await db.from("tenant_invoices").insert([row]).select("id").single()
  if (error || !data) throw new Error(`Couldn't raise the licence invoice: ${error?.message ?? "no row"}`)
  return data.id as string
}

async function createLicence(
  db: SupabaseClient,
  input: { tenantId: string; edition: LicenceEdition; startsOn: string; priceCents: number; status: "active" | "pending" },
): Promise<EventLicence> {
  const { data, error } = await db
    .from("event_licences")
    .insert([
      {
        tenant_id: input.tenantId,
        edition_key: input.edition.key,
        edition_name: input.edition.name,
        price_cents: input.priceCents,
        currency: input.edition.currency,
        max_gate_devices: input.edition.maxGateDevices,
        max_staff: input.edition.maxStaff,
        features: input.edition.features,
        starts_on: input.startsOn,
        ends_on: termEnd(input.startsOn),
        status: input.status,
      },
    ])
    .select(LICENCE_COLUMNS)
    .single()
  if (error || !data) {
    throw new Error(error?.code === "23P01" ? "This shop already has a licence covering those dates." : `Couldn't create the licence: ${error?.message}`)
  }
  const licence = toLicence(data)
  if (licence.priceCents > 0) {
    try {
      licence.invoiceId = await raiseLicenceInvoice(db, licence)
      const { error: linkError } = await db.from("event_licences").update({ invoice_id: licence.invoiceId }).eq("id", licence.id)
      if (linkError) throw new Error(linkError.message)
    } catch (e) {
      await db.from("event_licences").delete().eq("id", licence.id)
      throw e
    }
  }
  return licence
}

export async function issueLicence(
  db: SupabaseClient,
  input: { tenantId: string; editionKey: string; startsOn: string; priceCents: number | null },
): Promise<EventLicence> {
  if (!isFirstOfMonth(input.startsOn)) throw new Error("A licence starts on the 1st of a month.")
  const edition = (await loadEditions(db, { activeOnly: true })).find((e) => e.key === input.editionKey)
  if (!edition) throw new Error("That edition doesn't exist or is switched off.")

  // Backdating over months already billed per ticket would charge those months twice.
  const { data: billed, error } = await db
    .from("tenant_invoices")
    .select("id")
    .eq("tenant_id", input.tenantId)
    .eq("product", "events")
    .neq("status", "void")
    .gte("period_start", input.startsOn)
    .limit(1)
  if (error) throw new Error(error.message)
  if (billed?.length) throw new Error("Events has already been invoiced from that date. Start later, or void that invoice first.")

  const licence = await createLicence(db, { tenantId: input.tenantId, edition, startsOn: input.startsOn, priceCents: input.priceCents ?? edition.annualPriceCents, status: "active" })
  if (licence.startsOn <= sastToday()) await applyLicenceModules(db, licence)
  return licence
}

/**
 * Daily job. (1) Switches on add-ons for licences that have now started. (2) For licences ending within
 * RENEWAL_LEAD_DAYS with auto-renew on, raises next year's invoice at the same price and terms. The new licence is
 * "pending" until that invoice is marked paid. A cancelled renewal is never raised again.
 */
export async function runLicenceJob(db: SupabaseClient): Promise<{ applied: number; renewals: number; errors: number }> {
  const today = sastToday()
  const summary = { applied: 0, renewals: 0, errors: 0 }
  // A renewal whose invoice was marked paid or void but didn't update then is caught up here.
  const { data: stuck, error: stuckError } = await db.from("event_licences").select("invoice_id, tenant_invoices!inner(status)").eq("status", "pending").in("tenant_invoices.status", ["paid", "void"])
  if (stuckError && !notMigrated(stuckError.code)) throw new Error(stuckError.message)
  for (const row of (stuck ?? []) as any[]) await onInvoiceStatus(db, row.invoice_id, row.tenant_invoices.status)
  for (const [tenantId, all] of await loadLicences(db)) {
    try {
      const current = currentLicence(all, today)?.licence
      if (!current) continue
      if (!current.modulesAppliedAt) {
        await applyLicenceModules(db, current)
        summary.applied++
      }
      const due = current.status === "active" && current.autoRenew && current.endsOn <= addDays(today, RENEWAL_LEAD_DAYS) && current.endsOn >= addDays(today, -GRACE_DAYS)
      if (!due || all.some((l) => l.startsOn > current.endsOn)) continue
      const next = await createLicence(db, {
        tenantId,
        edition: {
          key: current.editionKey,
          name: current.editionName,
          annualPriceCents: current.priceCents,
          currency: current.currency,
          maxGateDevices: current.maxGateDevices,
          maxStaff: current.maxStaff,
          features: current.features,
          sortOrder: 0,
          isActive: true,
        },
        startsOn: addDays(current.endsOn, 1),
        priceCents: current.priceCents,
        // Nothing to pay means nothing to wait for.
        status: current.priceCents > 0 ? "pending" : "active",
      })
      if (next) summary.renewals++
    } catch (e) {
      summary.errors++
      console.error("[licences] job failed for shop", { tenantId, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return summary
}

/** Call after an invoice is marked paid or void. Paid: a pending renewal activates. Void: the licence that invoice
 *  was for is cancelled and never counts (to give a licence away, issue it at R0 instead). */
export async function onInvoiceStatus(db: SupabaseClient, invoiceId: string, status: "paid" | "void"): Promise<void> {
  const q =
    status === "paid"
      ? db.from("event_licences").update({ status: "active" }).eq("invoice_id", invoiceId).eq("status", "pending")
      : db.from("event_licences").update({ status: "cancelled" }).eq("invoice_id", invoiceId).neq("status", "cancelled")
  const { error } = await q
  if (error && !notMigrated(error.code)) throw new Error(error.message)
}

/**
 * A licence that hasn't started (or is an unpaid renewal) is cancelled outright and its invoice voided. A running
 * one stays in force to the end of this month, then the shop is billed the old way unless a new licence starts on
 * the 1st (that is how an upgrade works). Its invoice is left alone.
 */
export async function cancelLicence(db: SupabaseClient, licenceId: string): Promise<void> {
  const { data: row, error: readError } = await db.from("event_licences").select("status, starts_on, invoice_id").eq("id", licenceId).maybeSingle()
  if (readError) throw new Error(readError.message)
  if (!row || row.status === "cancelled") return
  const today = sastToday()
  const running = row.status === "active" && row.starts_on <= today
  const nextMonth = `${addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7)}-01`
  const { error } = await db.from("event_licences").update({ status: "cancelled", cancelled_from: running ? nextMonth : null }).eq("id", licenceId)
  if (error) throw new Error(error.message)
  if (!running && row.invoice_id) {
    const { error: voidError } = await db.from("tenant_invoices").update({ status: "void" }).eq("id", row.invoice_id).in("status", ["issued", "overdue"])
    if (voidError) throw new Error(voidError.message)
  }
}

/**
 * Whether this shop's gate phones must be paired because it holds a licence (which counts gate devices). The one
 * exception protects a running gate: an event already under way when the licence took effect finishes as before.
 */
export async function licenceRequiresPairing(db: SupabaseClient, tenantId: string): Promise<boolean> {
  const current = await getCurrentLicence(db, tenantId)
  if (!current) return false
  const { startsOn, createdAt } = current.licence
  const effective = Math.max(Date.parse(`${startsOn}T00:00:00+02:00`), Date.parse(createdAt))
  const HOUR = 3_600_000
  if (Date.now() - effective > 72 * HOUR) return true
  const { data, error } = await db
    .from("events")
    .select("start_time, end_time")
    .eq("tenant_id", tenantId)
    .eq("status", "active")
    // Doors can open a few hours before the start time.
    .lte("start_time", new Date(effective + 6 * HOUR).toISOString())
  if (error) throw new Error(error.message)
  const running = (data ?? []).some((e: any) => Date.now() < (e.end_time ? Date.parse(e.end_time) : Date.parse(e.start_time) + 24 * HOUR) + 3 * HOUR)
  return !running
}
