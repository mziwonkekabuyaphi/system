// app/platform/shisha/page.tsx — switch Shisha on/off per shop, choose each shop's Shisha plan, edit the plans,
// and see what each shop owes for this and last month.
import { redirect } from "next/navigation"

import { PageHeader } from "@/components/platform/PageHeader"
import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { SHISHA_PLAN_COLUMNS, calculateShishaPlanBilling, rowToShishaPlan, type ShishaPlan } from "@/lib/services/product-billing"

import { addShishaPlanAction, saveShishaPlanAction, setShishaEnabledAction, setShishaPlanAction } from "./actions"

export const dynamic = "force-dynamic"

const card = "rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
const input = "w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
const label = "block text-xs font-medium text-stone-500"
// Same zone as shisha_usage_monthly and the in-app usage card.
const BILLING_TZ = "Africa/Johannesburg"
// Literal on purpose: this page must not depend on MODULE_KEYS.shisha existing
// (if plans.ts isn't updated it would be undefined and match no row).
const SHISHA_MODULE_KEY = "shisha"

type Tenant = { id: string; name: string; slug: string; status: string; shisha_plan_key: string | null }
type Usage = { tenant_id: string; month: string; sessions: number; refills: number; amount: number | string; currency: string }

function monthKeys(): { thisMonth: string; lastMonth: string } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: BILLING_TZ }).format(new Date()) // YYYY-MM-DD
  const [y, m] = today.split("-").map(Number)
  const key = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`
  return { thisMonth: key(y, m), lastMonth: m === 1 ? key(y - 1, 12) : key(y, m - 1) }
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

const rands = (cents: number) => String(cents / 100)

export default async function PlatformShisha({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePlatformAdmin()
  const { error } = await searchParams
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const { thisMonth, lastMonth } = monthKeys()

  const modRes = await supabase.from("modules").select("id").eq("key", SHISHA_MODULE_KEY).maybeSingle()
  const moduleId = (modRes.data as { id: string } | null)?.id ?? null
  // Say WHY it is missing: a failed query and a missing row are different problems.
  const moduleProblem = modRes.error
    ? `Couldn't read the modules table: ${modRes.error.message}`
    : !moduleId
      ? "No row with key 'shisha' in the modules table of the database this app is connected to. The migration either didn't commit or was run on a different Supabase project."
      : null

  const [tenantsRes, switchesRes, usageRes, plansRes, invoicesRes] = await Promise.all([
    supabase.from("tenants").select("id, name, slug, status, shisha_plan_key").order("name", { ascending: true }).limit(500),
    moduleId
      ? supabase.from("tenant_modules").select("tenant_id, enabled").eq("module_id", moduleId)
      : Promise.resolve({ data: [] as any[] }),
    supabase
      .from("shisha_usage_monthly")
      .select("tenant_id, month, sessions, refills, amount, currency")
      .in("month", [thisMonth, lastMonth]),
    supabase.from("shisha_plans").select(SHISHA_PLAN_COLUMNS).order("sort_order", { ascending: true }),
    supabase.from("tenant_invoices").select("tenant_id, amount_cents").eq("product", "shisha").eq("period_start", lastMonth),
  ])

  const tenants = (tenantsRes.data ?? []) as Tenant[]
  const loungeRes = await supabase.from("shisha_plans").select("key").eq("includes_lounge", true)
  const withLounge = new Set(((loungeRes.data ?? []) as Array<{ key: string }>).map((r) => r.key))
  const enabled = new Map<string, boolean>(((switchesRes.data ?? []) as any[]).map((r) => [r.tenant_id, r.enabled === true]))
  const usage = (usageRes.data ?? []) as Usage[]
  const usageFor = (tenantId: string, month: string) => usage.find((u) => u.tenant_id === tenantId && u.month === month)
  const plans: ShishaPlan[] = ((plansRes.data ?? []) as any[]).map(rowToShishaPlan)
  const planByKey = new Map(plans.map((p) => [p.key, p]))
  const lastInvoice = new Map(((invoicesRes.data ?? []) as Array<{ tenant_id: string; amount_cents: number }>).map((r) => [r.tenant_id, Number(r.amount_cents)]))

  // What a shop owes for a month. Pay as you go: the fees recorded on each event. Paid plan: the plan's base fee + overage
  // (last month: the real invoice once it exists). Staff are not included in the plan preview here.
  function owed(t: Tenant, month: string): { text: string; cents: number } {
    const u = usageFor(t.id, month)
    const plan = planByKey.get(t.shisha_plan_key ?? "payg")
    if (plan && !plan.isPayAsYouGo) {
      const invoiced = month === lastMonth ? lastInvoice.get(t.id) : undefined
      const cents = invoiced ?? calculateShishaPlanBilling(plan, { sessions: u?.sessions ?? 0, refills: u?.refills ?? 0 }, null).totalCents
      return { cents, text: `${money(cents / 100, plan.currency)} · ${u?.sessions ?? 0} sess + ${u?.refills ?? 0} refills` }
    }
    if (!u) return { cents: 0, text: "—" }
    const cents = Math.round(Number(u.amount) * 100)
    return { cents, text: `${money(Number(u.amount), u.currency)} · ${u.sessions} sess + ${u.refills} refills` }
  }

  const rows = tenants
    .map((t) => ({ t, on: enabled.get(t.id) === true }))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.t.name.localeCompare(b.t.name))

  // Shops that have Shisha on, or used it last month.
  const totalLastCents = tenants.reduce((sum, t) => {
    const hasUsage = Boolean(usageFor(t.id, lastMonth)) || lastInvoice.has(t.id)
    return sum + (enabled.get(t.id) === true || hasUsage ? owed(t, lastMonth).cents : 0)
  }, 0)

  return (
    <main className="space-y-6">
      <PageHeader
        title="Shisha"
        description="Shisha isn't part of the Booking & Queue plans. A shop only gets it when you switch it on here. Each shop is on a Shisha plan: pay as you go (a fee per session and refill) or a monthly plan with sessions, refills and staff included."
      />

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {moduleProblem && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">{moduleProblem}</p>
      )}

      <section className={card}>
        <p className="text-xs uppercase text-stone-400">Owed for last month (all shops)</p>
        <p className="mt-1 text-3xl text-stone-900 tabular-nums">{money(totalLastCents / 100, "ZAR")}</p>
      </section>

      <section className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-stone-400">
              <th className="py-2 pr-4 font-medium">Shop</th>
              <th className="py-2 pr-4 font-medium">Shisha</th>
              <th className="py-2 pr-4 font-medium">Plan</th>
              <th className="py-2 pr-4 font-medium">This month</th>
              <th className="py-2 pr-4 font-medium">Last month</th>
              <th className="py-2 text-right font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-3 text-stone-500">No shops yet.</td>
              </tr>
            )}
            {rows.map(({ t, on }) => (
              <tr key={t.id}>
                <td className="py-2 pr-4">
                  <span className="text-stone-900">{t.name}</span>
                  <span className="ml-2 text-stone-500">/{t.slug} · {t.status}</span>
                </td>
                <td className="py-2 pr-4">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${on ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>
                    {on ? "On" : "Off"}
                  </span>
                </td>
                <td className="py-2 pr-4">
                  <form action={setShishaPlanAction} className="flex items-center gap-2">
                    <input type="hidden" name="tenantId" value={t.id} />
                    <select key={t.shisha_plan_key ?? "payg"} name="planKey" defaultValue={t.shisha_plan_key ?? "payg"} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm text-stone-800">
                      {plans
                        .filter((p) => p.isActive || p.key === (t.shisha_plan_key ?? "payg"))
                        .map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.name}
                            {p.isActive ? "" : " (off)"}
                          </option>
                        ))}
                    </select>
                    <button type="submit" className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-700 hover:bg-stone-100">
                      Save
                    </button>
                  </form>
                </td>
                <td className="py-2 pr-4 tabular-nums text-stone-700">{owed(t, thisMonth).text}</td>
                <td className="py-2 pr-4 tabular-nums text-stone-700">{owed(t, lastMonth).text}</td>
                <td className="py-2 text-right">
                  <form action={setShishaEnabledAction}>
                    <input type="hidden" name="tenantId" value={t.id} />
                    <input type="hidden" name="enable" value={on ? "false" : "true"} />
                    <button
                      type="submit"
                      disabled={!moduleId}
                      className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                    >
                      {on ? "Switch off" : "Switch on"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-stone-500">
          Plan previews here don't include staff. A shop on a paid plan that also runs Booking or Queue has its staff billed on that product instead.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">Shisha plans</h2>
        <p className="text-sm text-stone-500">
          Changing a price applies to every shop on that plan from the next invoice run. Sessions and refills share one allowance (sessions use it first). A plan that is switched off can't be chosen for a shop.
        </p>

        {plans.map((p) =>
          p.isPayAsYouGo ? (
            <div key={p.key} className={card}>
              <p className="text-sm font-medium text-stone-900">{p.name} <span className="ml-2 text-xs font-normal text-stone-500">code: {p.key}</span></p>
              <p className="mt-1 text-sm text-stone-500">No monthly fee. Its rates (per session, per refill and per staff member) are set at Platform &gt; Pricing.</p>
            </div>
          ) : (
            <form key={p.key} action={saveShishaPlanAction} className={`${card} space-y-3`}>
              <input type="hidden" name="key" value={p.key} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-stone-500">
                  code: {p.key} · billed per {p.billingPeriod}
                  {p.billingPeriod === "year" ? " · unlimited sessions and refills" : ""}
                  {p.hookahLimit ? ` · up to ${p.hookahLimit} hookahs` : " · unlimited hookahs"}
                  {p.unlimitedStaff ? " · unlimited staff" : ""}
                  {withLounge.has(p.key) ? " · includes Lounge" : ""}
                </p>
                <label className="flex items-center gap-2 text-sm text-stone-700">
                  <input type="checkbox" name="isActive" defaultChecked={p.isActive} /> Switched on
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className={label}>Name</label><input name="name" defaultValue={p.name} className={input} maxLength={40} /></div>
                <div><label className={label}>Description</label><input name="description" defaultValue={p.description} className={input} maxLength={300} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div><label className={label}>{p.billingPeriod === "year" ? "Yearly fee (R)" : "Monthly fee (R)"}</label><input name="price" inputMode="decimal" defaultValue={rands(p.priceCents)} className={input} /></div>
                <div><label className={label}>Staff included</label><input name="includedStaff" inputMode="numeric" defaultValue={p.includedStaff} className={input} /></div>
                <div><label className={label}>Extra staff (R each)</label><input name="extraStaffPrice" inputMode="decimal" defaultValue={rands(p.extraStaffPriceCents)} className={input} /></div>
                {p.billingPeriod === "year" ? (
                  <>
                    <input type="hidden" name="includedUses" value={p.includedUses} />
                    <input type="hidden" name="sessionOverage" value={rands(p.sessionOverageCents)} />
                    <input type="hidden" name="refillOverage" value={rands(p.refillOverageCents)} />
                  </>
                ) : (
                  <>
                    <div><label className={label}>Sessions + refills included</label><input name="includedUses" inputMode="numeric" defaultValue={p.includedUses} className={input} /></div>
                    <div><label className={label}>Extra session (R)</label><input name="sessionOverage" inputMode="decimal" defaultValue={rands(p.sessionOverageCents)} className={input} /></div>
                    <div><label className={label}>Extra refill (R)</label><input name="refillOverage" inputMode="decimal" defaultValue={rands(p.refillOverageCents)} className={input} /></div>
                  </>
                )}
              </div>
              <button type="submit" className="rounded-full bg-stone-900 px-4 py-1.5 text-sm text-white hover:bg-stone-700">Save plan</button>
            </form>
          ),
        )}

        <form action={addShishaPlanAction} className={`${card} flex flex-wrap items-end gap-3`}>
          <div><label className={label}>New plan code (a-z, 0-9, _)</label><input name="key" className={input} placeholder="e.g. club" maxLength={31} /></div>
          <div><label className={label}>Name</label><input name="name" className={input} placeholder="e.g. Club" maxLength={40} /></div>
          <button type="submit" className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-700 hover:bg-stone-100">Add plan (starts switched off)</button>
        </form>
      </section>
    </main>
  )
}
