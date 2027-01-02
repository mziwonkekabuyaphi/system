// app/platform/modules/page.tsx — per-shop module switches for the platform admin.
//
// Modules are grouped into FAMILIES: a product with the add-ons that belong to it, each with its own switch.
//   Product / Item Management   Stock take, Barcode / label printing
//   Staff Management            Shifts, Payroll, Staff clock-in, WhatsApp staff notifications
//   Event Management            Box office, Tables and Tabs
//   Booking & Queue             Kiosk, TV display
//   Shisha Lounge               Shisha monitor, Shisha mobile POS
//   Lounge                      (no add-ons yet)
// Customer Passport (wallet) and Custom domain are standalone.
// Everything else is decided by the shop's plan and is shown read-only at the bottom.
//
// An add-on is linked to its product in the database (public.module_requires). "On, hidden" = switched on but the
// product it needs is off; switching the product back on brings it back. See lib/tenant/effective-modules.ts.
//
// LAYOUT: a shop switcher in the header (a no-JS <details> dropdown), a summary strip for the selected shop, then the
// product families in two columns with a side column for adoption across shops and plan-only modules.
// The selected shop lives in the URL (?shop=<slug>) so a switch click keeps you on the same shop.
import type { ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { PageHeader, PLATFORM_CARD } from "@/components/platform/PageHeader"
import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

import { setProductPlanAction, setStaffLimitAction, setTenantModuleAction } from "./actions"

export const dynamic = "force-dynamic"

type Spec = {
  key: string
  label: string
  icon: string
  blurb: string
  hint?: string
  defaultOn: boolean
  planGated: boolean
  /** Registered and switchable, but the feature itself isn't built yet (a placeholder screen in the shop admin). */
  soon?: boolean
}

/** What "no tenant_modules row" means, mirroring lib/services/plans.ts and the modules table:
 *   booking, queue, shisha, orders, shifts, payroll, wallet, events, vvip, custom_domain, and the add-ons
 *   stock_take, barcode_labels, box_office, shisha_monitor, shisha_pos, pos
 *                  not plan-gated, default OFF (opt-in)
 *   kiosk          plan must include it, default ON
 *   display        not plan-gated, default ON
 *   staff_clock_in not plan-gated, default ON
 *
 * Keep the keys in sync with SWITCHABLE_KEYS in ./actions.ts and the migration that registers them. */
const SPECS: Spec[] = [
  // ── products ──
  { key: "orders", label: "Product / Item Management", icon: "📦", blurb: "Products, catalogue, vendors and WhatsApp ordering with a live order board", defaultOn: false, planGated: false },
  { key: "staff", label: "Staff Management", icon: "👷", blurb: "Staff profiles and team management", hint: "Per staff, on every module except Booking & Queue", defaultOn: false, planGated: false },
  { key: "events", label: "Event Management", icon: "🎟️", blurb: "Events, ticket sales and QR gate check-in", defaultOn: false, planGated: false },
  { key: "booking", label: "Booking", icon: "📅", blurb: "Customers book appointments by WhatsApp or online", defaultOn: false, planGated: false },
  { key: "queue", label: "Queue", icon: "🚶", blurb: "Walk-in tickets and a live queue", defaultOn: false, planGated: false },
  { key: "shisha", label: "Shisha Lounge", icon: "💨", blurb: "Sessions, coal refills and tracking", defaultOn: false, planGated: false },
  { key: "lounge", label: "Lounge", icon: "🛋️", blurb: "Needs Shisha on Plus or higher. Memberships, door check-in and pods", defaultOn: false, planGated: false },
  // ── add-ons ──
  { key: "stock_take", label: "Stock take", icon: "📋", blurb: "Count stock by hand and apply the differences", defaultOn: false, planGated: false },
  { key: "barcode_labels", label: "Barcode / label printing", icon: "🏷️", blurb: "Print barcodes and shelf labels for products", defaultOn: false, planGated: false, soon: true },
  { key: "shifts", label: "Shifts", icon: "🗓️", blurb: "Rosters, swaps and approvals", defaultOn: false, planGated: false },
  { key: "payroll", label: "Payroll", icon: "💵", blurb: "Staff pay runs", defaultOn: false, planGated: false },
  { key: "box_office", label: "Box office", icon: "🎫", blurb: "Sell tickets at the door or counter", defaultOn: false, planGated: false },
  { key: "vvip", label: "Tables and Tabs", icon: "🥂", blurb: "Reserved tables and customer tabs", defaultOn: false, planGated: false },
  { key: "kiosk", label: "Kiosk", icon: "🖥️", blurb: "Self-service kiosk", defaultOn: true, planGated: true },
  { key: "display", label: "TV display", icon: "📺", blurb: "Screen showing the queue to the room", defaultOn: true, planGated: false },
  { key: "shisha_monitor", label: "Shisha monitor", icon: "📡", blurb: "Shisha session board for a TV in the lounge", defaultOn: false, planGated: false },
  { key: "web", label: "ZozoWeb website", icon: "🌍", blurb: "Public landing page (Shisha, Events or Booking template) built from live data", defaultOn: false, planGated: false },
  { key: "shisha_pos", label: "Shisha mobile POS", icon: "📱", blurb: "Take shisha orders and payments from a phone", defaultOn: false, planGated: false },
  { key: "pos", label: "Point of sale", icon: "🧾", blurb: "Retail products and stock for Booking & Queue shops, without the online shop", defaultOn: false, planGated: false },
  // ── standalone ──
  { key: "wallet", label: "Customer Passport", icon: "🪪", blurb: "A balance customers top up and spend (Events needs it)", defaultOn: false, planGated: false },
  { key: "whatsapp", label: "WhatsApp staff notifications", icon: "💬", blurb: "Alerts to staff on WhatsApp", defaultOn: false, planGated: false },
  { key: "custom_domain", label: "Custom domain", icon: "🌐", blurb: "Shop serves its pages on its own domain", defaultOn: false, planGated: false },
  { key: "staff_clock_in", label: "Staff clock-in", icon: "⏱️", blurb: "Staff profiles and PIN clock-in", defaultOn: true, planGated: false },
]
const SPEC_BY_KEY = new Map(SPECS.map((s) => [s.key, s]))
const SWITCHABLE_KEYS = new Set(SPECS.map((m) => m.key))

type Family = { id: string; title: string; icon: string; blurb: string; products: string[]; addons: string[]; accent: string; bar: string }

/** `products` are the main switches of the family, `addons` build on them. Order here is the order on screen. */
const FAMILIES: Family[] = [
  { id: "items", title: "Product / Item Management", icon: "📦", blurb: "Products, catalogue and orders", products: ["orders"], addons: ["stock_take", "barcode_labels"], accent: "bg-amber-500", bar: "bg-amber-500" },
  { id: "staff", title: "Staff Management", icon: "👷", blurb: "Team, rosters, pay, clock-in and alerts", products: ["staff"], addons: ["shifts", "payroll", "staff_clock_in", "whatsapp"], accent: "bg-indigo-500", bar: "bg-indigo-500" },
  { id: "events", title: "Event Management", icon: "🎟️", blurb: "Tickets, door sales and tables", products: ["events"], addons: ["box_office", "vvip"], accent: "bg-rose-500", bar: "bg-rose-500" },
  { id: "bookqueue", title: "Booking & Queue", icon: "📅", blurb: "Appointments, walk-ins, kiosk and TV", products: ["booking", "queue"], addons: ["pos", "kiosk", "display"], accent: "bg-sky-500", bar: "bg-sky-500" },
  { id: "shisha", title: "Shisha Lounge", icon: "💨", blurb: "Sessions, monitor and POS", products: ["shisha"], addons: ["shisha_monitor", "shisha_pos"], accent: "bg-emerald-500", bar: "bg-emerald-500" },
  { id: "lounge", title: "Lounge", icon: "🛋️", blurb: "Memberships, ID checks and door check-in", products: ["lounge"], addons: [], accent: "bg-fuchsia-500", bar: "bg-fuchsia-500" },
]
const STANDALONE: string[] = ["wallet", "custom_domain", "web"]

type Tenant = { id: string; name: string; slug: string; status: string; plan: string; staff_limit: number | null }
type Mod = { id: string; key: string; name: string }
type State = "on" | "off" | "blocked" | "no_plan" | "missing"

const STATUS_STYLE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
}

export default async function PlatformModules({ searchParams }: { searchParams: Promise<{ error?: string; q?: string; shop?: string }> }) {
  await requirePlatformAdmin()
  const { error, q, shop } = await searchParams
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const [tenantsRes, modulesRes, planModulesRes, switchesRes, staffRes, matrixRes, requiresRes, plansRes, assignRes] = await Promise.all([
    supabase.from("tenants").select("id, name, slug, status, plan, staff_limit").order("name", { ascending: true }).limit(500),
    supabase.from("modules").select("id, key, name").order("key", { ascending: true }),
    supabase.from("plan_modules").select("plan_key, module_id"),
    supabase.from("tenant_modules").select("tenant_id, module_id, enabled"),
    supabase.from("staff").select("tenant_id").eq("active", true).limit(10000),
    // Effective state for every shop in one call (modules + module_requires). Switch on + parent missing = "blocked".
    supabase.rpc("platform_effective_matrix"),
    supabase.from("module_requires").select("module_key, requires_key"),
    supabase.from("product_plans").select("module_key, key, name").in("module_key", ["orders", "events"]).eq("is_active", true).order("sort_order", { ascending: true }),
    supabase.from("tenant_product_plans").select("tenant_id, module_key, plan_key").in("module_key", ["orders", "events"]),
  ])

  const loadError = tenantsRes.error ?? modulesRes.error ?? planModulesRes.error ?? switchesRes.error ?? staffRes.error ?? matrixRes.error ?? requiresRes.error ?? plansRes.error ?? assignRes.error
  const activeStaff = new Map<string, number>()
  for (const r of (staffRes.data ?? []) as Array<{ tenant_id: string }>) {
    activeStaff.set(r.tenant_id, (activeStaff.get(r.tenant_id) ?? 0) + 1)
  }
  const allTenants = (tenantsRes.data ?? []) as Tenant[]
  const needle = (q ?? "").trim().toLowerCase()
  const tenants = needle ? allTenants.filter((t) => `${t.name} ${t.slug}`.toLowerCase().includes(needle)) : allTenants
  const selected = tenants.find((t) => t.slug === shop) ?? tenants[0] ?? null
  const modules = (modulesRes.data ?? []) as Mod[]
  const moduleByKey = new Map(modules.map((m) => [m.key, m]))

  // Billing plan per shop and product (Order / Event Management). No row = Standard.
  const assignedPlan = new Map<string, string>(((assignRes.data ?? []) as Array<{ tenant_id: string; module_key: string; plan_key: string }>).map((r) => [`${r.tenant_id}:${r.module_key}`, r.plan_key]))
  const billingPlansFor = (moduleKey: string) => [{ key: "standard", name: "Standard" }, ...((plansRes.data ?? []) as Array<{ module_key: string; key: string; name: string }>).filter((p) => p.module_key === moduleKey)]
  const planHas = new Set(((planModulesRes.data ?? []) as any[]).map((r) => `${r.plan_key}:${r.module_id}`))
  const rowFor = new Map<string, boolean>(
    ((switchesRes.data ?? []) as any[]).map((r) => [`${r.tenant_id}:${r.module_id}`, r.enabled === true]),
  )

  // Which modules each module needs ("Booking or Queue"), and each shop's effective state, from the database.
  const labelOf = (key: string) => SPEC_BY_KEY.get(key)?.label ?? modules.find((m) => m.key === key)?.name ?? key
  const parentsOf = new Map<string, string[]>()
  for (const r of (requiresRes.data ?? []) as Array<{ module_key: string; requires_key: string }>) {
    parentsOf.set(r.module_key, [...(parentsOf.get(r.module_key) ?? []), r.requires_key])
  }
  const needsText = (key: string) => {
    const parents = parentsOf.get(key)
    return parents && parents.length > 0 ? `Needs ${parents.map(labelOf).join(" or ")}` : null
  }
  const blockedByParent = new Set<string>(
    ((matrixRes.data ?? []) as Array<{ tenant_id: string; module_key: string; requirements_met: boolean }>)
      .filter((r) => !r.requirements_met)
      .map((r) => `${r.tenant_id}:${r.module_key}`),
  )

  function stateOf(t: Tenant, spec: Spec): State {
    const mod = moduleByKey.get(spec.key)
    if (!mod) return "missing"
    if (spec.planGated && !planHas.has(`${t.plan}:${mod.id}`)) return "no_plan"
    const row = rowFor.get(`${t.id}:${mod.id}`)
    const switchedOn = row === undefined ? spec.defaultOn : row
    if (switchedOn && blockedByParent.has(`${t.id}:${spec.key}`)) return "blocked"
    return switchedOn ? "on" : "off"
  }

  // How many shops have each module effectively on (hidden ones don't count).
  const adoption = new Map<string, number>()
  for (const spec of SPECS) {
    adoption.set(spec.key, allTenants.filter((t) => stateOf(t, spec) === "on").length)
  }

  // Plan-only modules, with the plans that include them.
  const plansFor = (moduleId: string) =>
    [...new Set(((planModulesRes.data ?? []) as any[]).filter((r) => r.module_id === moduleId).map((r) => r.plan_key as string))].sort()
  const planOnly = modules.filter((m) => !SWITCHABLE_KEYS.has(m.key))

  const shopHref = (slug: string) => {
    const p = new URLSearchParams()
    if (q) p.set("q", q)
    p.set("shop", slug)
    return `/platform/modules?${p.toString()}`
  }
  const specsOf = (keys: string[]) => keys.map((k) => SPEC_BY_KEY.get(k)).filter((s): s is Spec => Boolean(s))
  const familyOn = (t: Tenant, f: Family) => f.products.some((k) => { const s = SPEC_BY_KEY.get(k); return s ? stateOf(t, s) === "on" : false })
  const onCount = (t: Tenant) => SPECS.filter((s) => stateOf(t, s) === "on").length

  const familyAdoption = (f: Family) => allTenants.filter((t) => familyOn(t, f)).length

  return (
    <main className="space-y-6">
      <PageHeader
        title="Modules & add-ons"
        count={allTenants.length}
        description="Choose which products each shop runs and the add-ons that build on them, plus how many staff it can have. The plan only sets the billing tier and the plan-only extras listed on the right."
        actions={<ShopSwitcher tenants={tenants} allCount={allTenants.length} selected={selected} q={q ?? ""} needle={needle} shopHref={shopHref} familyOn={familyOn} />}
      />

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {loadError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Couldn&apos;t load everything: {loadError.message}
        </p>
      )}

      {tenants.length === 0 && (
        <p className={`${PLATFORM_CARD} p-6 text-sm text-stone-500`}>{needle ? `No shops match “${q}”.` : "No shops yet."}</p>
      )}

      {selected && (
        <>
          {/* ── Selected shop: status, how much is on, staff cap ─────────────── */}
          <section aria-label={`Summary for ${selected.name}`} className={`${PLATFORM_CARD} flex flex-wrap items-center gap-x-8 gap-y-4 p-5 sm:p-6`}>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold tracking-tight text-stone-900">{selected.name}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STATUS_STYLE[selected.status] ?? "bg-stone-100 text-stone-600 ring-stone-200"}`}>
                  {selected.status}
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium capitalize text-stone-700">{selected.plan} plan</span>
                <span className="text-xs text-stone-500">/{selected.slug}</span>
              </div>
            </div>

            <div className="min-w-[16rem] flex-1">
              <p className="mb-2 text-sm text-stone-500">
                <span className="text-2xl font-bold tabular-nums tracking-tight text-stone-900">{onCount(selected)}</span> of {SPECS.length} modules on
              </p>
              <div className="flex gap-1" aria-hidden="true">
                {FAMILIES.map((f) => (
                  <span key={f.id} title={`${f.title}: ${familyOn(selected, f) ? "on" : "off"}`} className={`h-2 flex-1 rounded-full ${familyOn(selected, f) ? f.bar : "bg-stone-200"}`} />
                ))}
              </div>
            </div>

            <form action={setStaffLimitAction} className="flex items-center gap-2">
              <input type="hidden" name="tenantId" value={selected.id} />
              <label className="text-sm text-stone-700" htmlFor={`cap-${selected.id}`}>
                Staff cap
                <span className="ml-1 text-stone-500">({activeStaff.get(selected.id) ?? 0} active)</span>
              </label>
              <input
                id={`cap-${selected.id}`}
                type="number"
                name="staffLimit"
                min={1}
                defaultValue={selected.staff_limit ?? ""}
                placeholder="No cap"
                className="h-10 w-24 rounded-lg border border-stone-300 bg-white px-2 text-sm text-stone-900"
              />
              <button type="submit" className="h-10 rounded-lg bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-700">
                Save
              </button>
            </form>
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
            <div className="min-w-0 space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                {FAMILIES.map((f) => (
                  <FamilyCard
                    key={f.id}
                    family={f}
                    tenantId={selected.id}
                    specs={SPEC_BY_KEY}
                    stateOf={(s) => stateOf(selected, s)}
                    needsText={needsText}
                    extra={
                      f.id === "items" || f.id === "events" ? (
                        <PlanPicker
                          tenantId={selected.id}
                          moduleKey={f.id === "items" ? "orders" : "events"}
                          current={assignedPlan.get(`${selected.id}:${f.id === "items" ? "orders" : "events"}`) ?? "standard"}
                          plans={billingPlansFor(f.id === "items" ? "orders" : "events")}
                        />
                      ) : null
                    }
                  />
                ))}
              </div>

              <section className={`${PLATFORM_CARD} p-5`}>
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-stone-500" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-stone-900">Standalone</h3>
                  <span className="text-xs text-stone-500">Not tied to one product</span>
                </div>
                <ul className="mt-3 grid gap-3 md:grid-cols-3">
                  {specsOf(STANDALONE).map((spec) => (
                    <li key={spec.key}>
                      <ModuleRow tenantId={selected.id} spec={spec} state={stateOf(selected, spec)} needs={needsText(spec.key)} kind="product" />
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <aside className="min-w-0 space-y-5 xl:sticky xl:top-4">
              <section aria-label="Adoption across all shops" className={`${PLATFORM_CARD} p-5`}>
                <h3 className="text-sm font-semibold text-stone-900">In use across all shops</h3>
                <p className="mb-4 mt-0.5 text-xs text-stone-500">Shops with the product on and not hidden</p>
                <ul className="space-y-3">
                  {FAMILIES.map((f) => (
                    <BarRow key={f.id} label={f.title} n={familyAdoption(f)} total={allTenants.length} bar={f.bar} />
                  ))}
                </ul>
                <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Standalone</p>
                <ul className="space-y-3">
                  {specsOf(STANDALONE).map((s) => (
                    <BarRow key={s.key} label={s.label} n={adoption.get(s.key) ?? 0} total={allTenants.length} bar="bg-stone-500" />
                  ))}
                </ul>
              </section>

              <section className={`${PLATFORM_CARD} p-5`}>
                <h3 className="text-sm font-semibold text-stone-900">Set by plan</h3>
                <p className="mb-3 mt-0.5 text-xs text-stone-500">To give a shop one of these, change the shop&apos;s plan.</p>
                <ul className="divide-y divide-stone-100">
                  {planOnly.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 text-sm text-stone-800">
                        {m.name}
                        {needsText(m.key) && <span className="block text-xs text-stone-500">{needsText(m.key)}</span>}
                      </span>
                      <span className="flex shrink-0 flex-wrap justify-end gap-1">
                        {plansFor(m.id).length === 0 && <span className="text-xs text-stone-500">No plan</span>}
                        {plansFor(m.id).map((p) => (
                          <span key={p} className="rounded-full bg-stone-100 px-2 py-0.5 text-xs capitalize text-stone-700">{p}</span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  )
}

/** Header dropdown: search + list of shops. A <details>, so it works without client JS; picking a shop reloads the page. */
function ShopSwitcher({
  tenants,
  allCount,
  selected,
  q,
  needle,
  shopHref,
  familyOn,
}: {
  tenants: Tenant[]
  allCount: number
  selected: Tenant | null
  q: string
  needle: string
  shopHref: (slug: string) => string
  familyOn: (t: Tenant, f: Family) => boolean
}) {
  return (
    <details className="group relative">
      <summary className="flex min-h-11 min-w-[17rem] cursor-pointer list-none items-center gap-3 rounded-xl border border-stone-300 bg-white px-3.5 py-2 shadow-sm hover:border-stone-400 [&::-webkit-details-marker]:hidden">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-800" aria-hidden="true">
          {(selected?.name ?? "?").charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[11px] text-stone-500">Editing shop</span>
          <span className="block truncate text-sm font-semibold text-stone-900">{selected?.name ?? "No shop"}</span>
        </span>
        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs tabular-nums text-stone-600">{allCount}</span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-stone-500 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>

      <div className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
        <form method="get" className="flex items-center gap-2 border-b border-stone-100 p-3">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Find a shop…"
            aria-label="Find a shop"
            className="h-10 min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-sm placeholder:text-stone-500 focus:border-stone-500 focus:outline-none"
          />
          <button type="submit" className="h-10 rounded-lg bg-stone-900 px-3 text-sm font-medium text-white hover:bg-stone-700">
            Search
          </button>
        </form>
        {needle && (
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2 text-xs text-stone-500">
            <span>{tenants.length} of {allCount} shops</span>
            <Link href="/platform/modules" className="underline-offset-2 hover:underline">Clear</Link>
          </div>
        )}
        <nav aria-label="Shops" className="max-h-80 space-y-0.5 overflow-y-auto p-2">
          {tenants.map((t) => {
            const active = selected?.id === t.id
            return (
              <Link
                key={t.id}
                href={shopHref(t.slug)}
                aria-current={active ? "page" : undefined}
                className={`block rounded-xl px-3 py-2.5 transition-colors ${active ? "bg-stone-900 text-white" : "text-stone-800 hover:bg-stone-100"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{t.name}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${active ? "bg-white/15 text-white" : "bg-stone-100 text-stone-600"}`}>{t.plan}</span>
                </span>
                <span className="mt-1.5 flex items-center gap-1" aria-hidden="true">
                  {FAMILIES.map((f) => (
                    <span key={f.id} className={`h-1.5 w-4 rounded-full ${familyOn(t, f) ? "bg-emerald-500" : active ? "bg-white/25" : "bg-stone-200"}`} />
                  ))}
                </span>
              </Link>
            )
          })}
          {tenants.length === 0 && <p className="px-3 py-4 text-sm text-stone-500">No shops match.</p>}
        </nav>
      </div>
    </details>
  )
}

/** One adoption bar: label, "n / total" and a filled track. */
function BarRow({ label, n, total, bar }: { label: string; n: number; total: number; bar: string }) {
  const pct = total > 0 ? Math.round((n / total) * 100) : 0
  return (
    <li>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate text-stone-800">{label}</span>
        <span className="shrink-0 tabular-nums text-stone-500">
          <span className="font-semibold text-stone-900">{n}</span> / {total}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100" role="presentation">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  )
}

/** One product family for the selected shop: the product switch(es) on top, its add-ons nested underneath. */
function FamilyCard({
  family,
  tenantId,
  specs,
  stateOf,
  needsText,
  extra = null,
}: {
  family: Family
  tenantId: string
  specs: Map<string, Spec>
  stateOf: (s: Spec) => State
  needsText: (key: string) => string | null
  extra?: ReactNode
}) {
  const products = family.products.map((k) => specs.get(k)).filter((s): s is Spec => Boolean(s))
  const addons = family.addons.map((k) => specs.get(k)).filter((s): s is Spec => Boolean(s))
  const productOn = products.some((p) => stateOf(p) === "on")
  const addonsOn = addons.filter((a) => stateOf(a) === "on").length
  const hidden = addons.filter((a) => stateOf(a) === "blocked").length

  return (
    <section className={`${PLATFORM_CARD} p-5`}>
      <div className="flex items-center gap-2.5">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${family.accent}`} aria-hidden="true" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{family.title}</h3>
        <span className="shrink-0 text-xs text-stone-500">
          {addons.length === 0
            ? "No add-ons yet"
            : hidden > 0
              ? `${hidden} add-on${hidden === 1 ? "" : "s"} hidden`
              : `${addonsOn} of ${addons.length} add-ons`}
        </span>
      </div>

      <ul className="mt-3 space-y-2">
        {products.map((spec) => (
          <li key={spec.key}>
            <ModuleRow tenantId={tenantId} spec={spec} state={stateOf(spec)} needs={needsText(spec.key)} kind="product" />
          </li>
        ))}
      </ul>

      {extra}

      {addons.length > 0 && (
        <div className="ml-3.5 mt-2 border-l-2 border-stone-100 pl-3.5">
          {!productOn && hidden > 0 && (
            <p className="my-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">Switch the product on first. Some add-ons are waiting for it.</p>
          )}
          <ul className="divide-y divide-stone-100">
            {addons.map((spec) => (
              <li key={spec.key}>
                <ModuleRow tenantId={tenantId} spec={spec} state={stateOf(spec)} needs={needsText(spec.key)} kind="addon" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Which billing plan (Standard, Plus, Pro) the shop is on for Order or Event Management. Standard is the default. */
function PlanPicker({ tenantId, moduleKey, current, plans }: { tenantId: string; moduleKey: string; current: string; plans: Array<{ key: string; name: string }> }) {
  const id = `plan-${moduleKey}`
  return (
    <form action={setProductPlanAction} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 px-3 py-2">
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="moduleKey" value={moduleKey} />
      <label htmlFor={id} className="text-xs font-medium text-stone-600">Billing plan</label>
      <select id={id} name="planKey" defaultValue={current} className="h-8 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-900">
        {plans.map((p) => (
          <option key={p.key} value={p.key}>{p.name}</option>
        ))}
      </select>
      <button type="submit" className="h-8 rounded-md bg-stone-900 px-3 text-xs font-medium text-white hover:bg-stone-700">Save</button>
    </form>
  )
}

/** One module for the selected shop: name, what it is, its state and the switch.
 *  Products are a tinted tile; add-ons are a quiet row under their product. */
function ModuleRow({ tenantId, spec, state, needs, kind }: { tenantId: string; spec: Spec; state: State; needs: string | null; kind: "product" | "addon" }) {
  const pill =
    state === "blocked"
      ? { text: "On, hidden", cls: "bg-amber-100 text-amber-900" }
      : state === "no_plan"
        ? { text: "Not in plan", cls: "bg-stone-100 text-stone-600" }
        : state === "missing"
          ? { text: "Not registered", cls: "bg-stone-100 text-stone-600" }
          : null
  const note =
    state === "blocked" ? (needs ?? "A required module is off") : state === "no_plan" || state === "missing" ? null : (spec.hint ?? needs)
  const canSwitch = state !== "no_plan" && state !== "missing"
  const big = kind === "product"
  const tile = big
    ? `rounded-xl p-3.5 ${state === "on" ? "bg-emerald-50" : state === "blocked" ? "bg-amber-50" : "bg-stone-100"}`
    : "py-2.5"

  return (
    <div className={`flex items-center gap-3 ${tile}`}>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className={`${big ? "text-[15px] font-bold" : "text-sm font-medium"} text-stone-900`}>{spec.label}</span>
          {pill && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${pill.cls}`}>{pill.text}</span>}
          {spec.soon && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800">In development</span>}
        </p>
        <p className="text-xs text-stone-600">{spec.blurb}</p>
        {note && <p className={`mt-0.5 text-xs ${state === "blocked" ? "text-amber-800" : "text-stone-500"}`}>{state === "blocked" ? `Hidden · ${note}` : note}</p>}
      </div>
      {canSwitch && <Switch tenantId={tenantId} moduleKey={spec.key} label={spec.label} state={state} />}
    </div>
  )
}

/** One module switch. A form + submit button, so it works without client JS. */
function Switch({ tenantId, moduleKey, label, state }: { tenantId: string; moduleKey: string; label: string; state: State }) {
  const isOn = state === "on" || state === "blocked"
  const track = state === "on" ? "bg-emerald-700" : state === "blocked" ? "bg-amber-600" : "bg-stone-400"
  return (
    <form action={setTenantModuleAction} className="shrink-0">
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="moduleKey" value={moduleKey} />
      <input type="hidden" name="enable" value={isOn ? "false" : "true"} />
      <button
        type="submit"
        role="switch"
        aria-checked={isOn}
        aria-label={`${isOn ? "Switch off" : "Switch on"} ${label}`}
        title={isOn ? "Switch off" : "Switch on"}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2 ${track}`}
      >
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${isOn ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </form>
  )
}
