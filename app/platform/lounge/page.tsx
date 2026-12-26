// app/platform/lounge/page.tsx — choose each shop's Lounge plan, edit the plans, and see active members and what
// each Lounge shop would owe right now. Switching the Lounge module on or off is at Platform > Modules & add-ons.
import { redirect } from "next/navigation"

import { PageHeader } from "@/components/platform/PageHeader"
import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { LOUNGE_TV_ADDONS } from "@/lib/services/lounge-tv"
import { LOUNGE_PLAN_COLUMNS, calculateLoungeBilling, rowToLoungePlan, type LoungePlan } from "@/lib/services/product-billing"

import { addLoungePlanAction, saveLoungePlanAction, setLoungePlanAction } from "./actions"

export const dynamic = "force-dynamic"

const card = "rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
const input = "w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
const label = "block text-xs font-medium text-stone-500"

type Tenant = { id: string; name: string; slug: string; status: string; lounge_plan_key: string | null }

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(cents / 100)
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`
  }
}

const rands = (cents: number) => String(cents / 100)

export default async function PlatformLounge({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePlatformAdmin()
  const { error } = await searchParams
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const modRes = await supabase.from("modules").select("id").eq("key", "lounge").maybeSingle()
  const moduleId = (modRes.data as { id: string } | null)?.id ?? null

  const [tenantsRes, switchesRes, plansRes] = await Promise.all([
    supabase.from("tenants").select("id, name, slug, status, lounge_plan_key").order("name", { ascending: true }).limit(500),
    moduleId ? supabase.from("tenant_modules").select("tenant_id, enabled").eq("module_id", moduleId) : Promise.resolve({ data: [] as any[] }),
    supabase.from("lounge_billing_plans").select(LOUNGE_PLAN_COLUMNS).order("sort_order", { ascending: true }),
  ])

  const loadProblem = tenantsRes.error?.message ?? plansRes.error?.message ?? null
  const tenants = (tenantsRes.data ?? []) as Tenant[]
  const enabled = new Map<string, boolean>(((switchesRes.data ?? []) as any[]).map((r) => [r.tenant_id, r.enabled === true]))
  const plans: LoungePlan[] = ((plansRes.data ?? []) as any[]).map(rowToLoungePlan)
  const planByKey = new Map(plans.map((p) => [p.key, p]))

  // Active members right now, only for shops that have Lounge on (one cheap count each).
  const onTenants = tenants.filter((t) => enabled.get(t.id) === true)
  const nowIso = new Date().toISOString()
  const counts = new Map<string, number>()
  await Promise.all(
    onTenants.map(async (t) => {
      const { count } = await supabase
        .from("lounge_members")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", t.id)
        .eq("status", "active")
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      counts.set(t.id, count ?? 0)
    }),
  )

  const rows = tenants
    .map((t) => ({ t, on: enabled.get(t.id) === true }))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.t.name.localeCompare(b.t.name))

  return (
    <main className="space-y-6">
      <PageHeader
        title="Lounge"
        description="Each Lounge shop pays for its Lounge plan: a monthly fee with staff and active members included, then a small fee for every extra member. Members are counted on the last day of the month. Switch the Lounge module on or off under Modules & add-ons."
      />

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {loadProblem && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Couldn't load Lounge plans: {loadProblem}. Has the lounge_billing_plans migration been run?
        </p>
      )}

      <section className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-stone-400">
              <th className="py-2 pr-4 font-medium">Shop</th>
              <th className="py-2 pr-4 font-medium">Lounge</th>
              <th className="py-2 pr-4 font-medium">Plan</th>
              <th className="py-2 pr-4 font-medium">Active members</th>
              <th className="py-2 pr-4 font-medium">Bill now (excl. staff)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-3 text-stone-500">No shops yet.</td>
              </tr>
            )}
            {rows.map(({ t, on }) => {
              const key = t.lounge_plan_key ?? "starter"
              const plan = planByKey.get(key)
              const members = counts.get(t.id)
              const bill = on && plan && members !== undefined ? calculateLoungeBilling(plan, members, null) : null
              return (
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
                    <form action={setLoungePlanAction} className="flex items-center gap-2">
                      <input type="hidden" name="tenantId" value={t.id} />
                      <select name="planKey" defaultValue={key} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm text-stone-800">
                        {plans
                          .filter((p) => p.isActive || p.key === key)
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
                  <td className="py-2 pr-4 tabular-nums text-stone-700">
                    {members === undefined ? "—" : `${members}${plan ? ` of ${plan.includedMembers} included` : ""}`}
                  </td>
                  <td className="py-2 pr-4 tabular-nums text-stone-700">{bill ? money(bill.totalCents, bill.currency) : "—"}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-stone-500">
          Staff are billed on the Lounge invoice too, unless the shop also runs Booking or Queue (their plan carries the staff). A Lounge shop whose bill is R0 gets no invoice.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">Lounge plans</h2>
        <p className="text-sm text-stone-500">
          Changing a price applies to every shop on that plan from the next invoice run. A plan that is switched off can't be chosen for a shop.
        </p>

        {plans.map((p) => (
          <form key={p.key} action={saveLoungePlanAction} className={`${card} space-y-3`}>
            <input type="hidden" name="key" value={p.key} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-stone-500">code: {p.key}</p>
              <label className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" name="isActive" defaultChecked={p.isActive} /> Switched on
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label}>Name</label><input name="name" defaultValue={p.name} className={input} maxLength={40} /></div>
              <div><label className={label}>Description</label><input name="description" defaultValue={p.description} className={input} maxLength={300} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div><label className={label}>Monthly fee (R)</label><input name="price" inputMode="decimal" defaultValue={rands(p.priceCents)} className={input} /></div>
              <div><label className={label}>Staff included</label><input name="includedStaff" inputMode="numeric" defaultValue={p.includedStaff} className={input} /></div>
              <div><label className={label}>Extra staff (R each)</label><input name="extraStaffPrice" inputMode="decimal" defaultValue={rands(p.extraStaffPriceCents)} className={input} /></div>
              <div><label className={label}>Active members included</label><input name="includedMembers" inputMode="numeric" defaultValue={p.includedMembers} className={input} /></div>
              <div><label className={label}>Extra member (R each)</label><input name="memberOverage" inputMode="decimal" defaultValue={rands(p.memberOverageCents)} className={input} /></div>
            </div>
            <fieldset className="space-y-1">
              <legend className={label}>TV display included in this plan</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                {LOUNGE_TV_ADDONS.map((a) => (
                  <label key={a.key} className="flex items-center gap-2 text-sm text-stone-700">
                    <input type="checkbox" name="includedAddons" value={a.key} defaultChecked={p.includedAddons.includes(a.key)} /> {a.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className="rounded-full bg-stone-900 px-4 py-1.5 text-sm text-white hover:bg-stone-700">Save plan</button>
          </form>
        ))}

        <form action={addLoungePlanAction} className={`${card} flex flex-wrap items-end gap-3`}>
          <div><label className={label}>New plan code (a-z, 0-9, _)</label><input name="key" className={input} placeholder="e.g. vip" maxLength={31} /></div>
          <div><label className={label}>Name</label><input name="name" className={input} placeholder="e.g. VIP" maxLength={40} /></div>
          <button type="submit" className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-700 hover:bg-stone-100">Add plan (starts switched off)</button>
        </form>
      </section>
    </main>
  )
}
