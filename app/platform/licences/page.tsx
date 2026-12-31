// app/platform/licences/page.tsx — yearly ZozoEvents licences: who has one, when it ends, and the editions on sale.
import { redirect } from "next/navigation"

import { PageHeader, PLATFORM_CARD } from "@/components/platform/PageHeader"
import { requirePlatformAdmin } from "@/lib/sales/auth"
import { LICENCE_FEATURES, loadEditions, loadLicences } from "@/lib/services/event-licence"
import { currentLicence, sastToday } from "@/lib/services/licence-rules"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

import { cancelLicenceAction, issueLicenceAction, saveEditionAction, setAutoRenewAction } from "./actions"

export const dynamic = "force-dynamic"

const input = "w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
const label = "block text-xs font-medium text-stone-500"
const button = "rounded-lg bg-stone-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-stone-800"
const quiet = "rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"

const money = (cents: number) => `R${(cents / 100).toLocaleString("en-ZA", { maximumFractionDigits: 2 })}`

export default async function PlatformLicences({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requirePlatformAdmin()
  const { error, done } = await searchParams
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const [tenantsRes, editions, licences] = await Promise.all([
    supabase.from("tenants").select("id, name").order("name", { ascending: true }).limit(1000),
    loadEditions(supabase),
    loadLicences(supabase),
  ])
  const tenants = (tenantsRes.data ?? []) as Array<{ id: string; name: string }>
  const names = new Map(tenants.map((t) => [t.id, t.name]))
  const today = sastToday()
  const rows = [...licences.values()]
    .flatMap((all) => {
      const current = currentLicence(all, today)
      return all.map((l) => ({
        l,
        state: l.status === "cancelled" ? (l.cancelledFrom && l.cancelledFrom > today ? `ends ${l.cancelledFrom}` : "cancelled") : l.status === "pending" ? "awaiting payment" : current?.licence.id === l.id ? current.state : l.startsOn > today ? "upcoming" : "past",
      }))
    })
    .sort((a, b) => a.l.endsOn.localeCompare(b.l.endsOn))

  return (
    <div className="space-y-6">
      <PageHeader title="Licences" description="Yearly ZozoEvents licences. A shop with a licence is not billed per ticket, per table or per month for Events." />
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {done && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{done}</p>}
      {editions.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Run the migration 20261231000000_event_licences.sql in Supabase first.</p>
      ) : (
        <form action={issueLicenceAction} className={`${PLATFORM_CARD} grid gap-4 p-5 sm:grid-cols-4`}>
          <h2 className="text-sm font-semibold text-stone-900 sm:col-span-4">Issue a licence</h2>
          <label className={label}>Shop
            <select name="tenantId" required className={input} defaultValue="">
              <option value="" disabled>Choose a shop</option>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className={label}>Edition
            <select name="editionKey" required className={input}>
              {editions.filter((e) => e.isActive).map((e) => <option key={e.key} value={e.key}>{e.name} · {money(e.annualPriceCents)}</option>)}
            </select>
          </label>
          <label className={label}>Starts on the 1st of
            <input type="month" name="startMonth" required defaultValue={today.slice(0, 7)} className={input} />
          </label>
          <label className={label}>Agreed price in rands (blank = list)
            <input name="price" inputMode="decimal" className={input} />
          </label>
          <label className="flex items-start gap-2 text-xs text-stone-600 sm:col-span-3">
            <input type="checkbox" name="gatesAck" className="mt-0.5" />
            <span>If the shop has no paired gate phones: they know they must pair before their next scan. Issuing also switches Box office and Tables on or off to match the edition.</span>
          </label>
          <button className={button}>Issue licence</button>
        </form>
      )}

      <div className={`${PLATFORM_CARD} overflow-x-auto`}>
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
            <tr>{["Licence", "Shop", "Edition", "Price a year", "Term", "State", "Renewal", ""].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-stone-500">No licences yet.</td></tr>}
            {rows.map(({ l, state }) => (
              <tr key={l.id}>
                <td className="px-4 py-2 font-medium text-stone-900">{l.licenceNo}</td>
                <td className="px-4 py-2">{names.get(l.tenantId) ?? "Unknown"}</td>
                <td className="px-4 py-2">{l.editionName}</td>
                <td className="px-4 py-2 tabular-nums">{money(l.priceCents)}</td>
                <td className="px-4 py-2 whitespace-nowrap">{l.startsOn} to {l.endsOn}</td>
                <td className="px-4 py-2 capitalize">{state}</td>
                <td className="px-4 py-2">
                  {l.status === "active" && (
                    <form action={setAutoRenewAction}>
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="autoRenew" value={l.autoRenew ? "false" : "true"} />
                      <button className={quiet}>{l.autoRenew ? "Auto: on" : "Auto: off"}</button>
                    </form>
                  )}
                </td>
                <td className="px-4 py-2">
                  {l.status !== "cancelled" && (
                    <form action={cancelLicenceAction} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={l.id} />
                      <label className="flex items-center gap-1 text-xs text-stone-500"><input type="checkbox" name="confirm" /> confirm</label>
                      <button className={quiet}>Cancel</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">Mark a renewal invoice paid at Platform &gt; Invoices to activate it. Cancelling a running licence keeps it to the end of this month. To upgrade, cancel it, then issue the new edition from next month.</p>

      <div className="grid gap-4 lg:grid-cols-3">
        {editions.map((e) => (
          <form key={e.key} action={saveEditionAction} className={`${PLATFORM_CARD} space-y-3 p-5`}>
            <input type="hidden" name="key" value={e.key} />
            <label className={label}>Name<input name="name" defaultValue={e.name} className={input} /></label>
            <label className={label}>Price a year (rands)<input name="price" inputMode="decimal" defaultValue={e.annualPriceCents / 100} className={input} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>Gate devices<input name="maxGates" type="number" min={1} max={20} defaultValue={e.maxGateDevices} className={input} /></label>
              <label className={label}>Staff<input name="maxStaff" type="number" min={1} defaultValue={e.maxStaff} className={input} /></label>
            </div>
            {LICENCE_FEATURES.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" name={`feature_${f.key}`} defaultChecked={e.features.includes(f.key)} /> {f.label}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" name="isActive" defaultChecked={e.isActive} /> On sale</label>
            <button className={button}>Save edition</button>
          </form>
        ))}
      </div>
    </div>
  )
}
