// app/platform/page.tsx — platform overview: what needs attention, then how the platform is doing.
//
// LAYOUT: four "needs attention" counts across the top (the shops-to-approve card is the dark one when anything is
// waiting), then two columns: left, the shops waiting for approval with one-tap Approve / Reject (ApproveQueue);
// right, platform stats and the newest shops.
import Link from "next/link"
import { redirect } from "next/navigation"

import { PageHeader, PLATFORM_CARD } from "@/components/platform/PageHeader"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requirePlatformAdmin } from "@/lib/sales/auth"

import { ApproveQueue, type QueueItem } from "./ApproveQueue"

export const dynamic = "force-dynamic"

const STATUS_STYLE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
}

/** "2 hours ago", "yesterday", "5 days ago" — good enough for a dashboard. */
function timeAgo(iso?: string | null): string {
  if (!iso) return "recently"
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} minutes ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`
  const days = Math.round(hours / 24)
  if (days === 1) return "yesterday"
  if (days < 30) return `${days} days ago`
  const months = Math.round(days / 30)
  return `${months} month${months === 1 ? "" : "s"} ago`
}

export default async function PlatformHome() {
  await requirePlatformAdmin()
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const [all, active, people, pending, recent, upgrades, enquiries, awaiting, waitingRows, moduleRows] = await Promise.all([
    supabase.from("tenants").select("id", { count: "exact", head: true }),
    supabase.from("tenants").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("salespeople").select("id", { count: "exact", head: true }).neq("status", "terminated"),
    supabase.from("referral_signups").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("tenants").select("*").limit(200),
    supabase.from("plan_upgrade_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("contact_requests").select("id", { count: "exact", head: true }).eq("status", "new"),
    supabase.from("tenants").select("id", { count: "exact", head: true }).eq("status", "pending"),
    // The shops waiting for approval, oldest first (same fields the Shops page uses for its cards).
    supabase
      .from("tenants")
      .select("id, name, slug, created_at, pending_modules, requested_modules")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(5),
    // Same module list the Shops page offers when approving.
    supabase.from("modules").select("key, name").in("kind", ["product", "addon"]).neq("key", "custom_domain"),
  ])

  const newest = ((recent.data ?? []) as Array<{ id: string; name: string; slug: string; status: string; plan?: string; created_at?: string }>)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, 8)

  const moduleName = new Map(((moduleRows.data ?? []) as Array<{ key: string; name: string }>).map((m) => [m.key, m.name]))
  const queue: QueueItem[] = ((waitingRows.data ?? []) as Array<{
    id: string
    name: string
    slug: string
    created_at?: string | null
    pending_modules?: string[] | null
    requested_modules?: string[] | null
  }>).map((t) => {
    // New signups hold what they asked for in pending_modules; older ones only have requested_modules.
    const asked = t.pending_modules?.length ? t.pending_modules : t.requested_modules ?? []
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      when: timeAgo(t.created_at),
      asked: asked.filter((k) => moduleName.has(k)).map((k) => ({ key: k, name: moduleName.get(k) as string })),
    }
  })

  const attention: Array<{ label: string; hint: string; value: number; href: string }> = [
    { label: "Shops to approve", hint: "New shops waiting", value: awaiting.count ?? 0, href: "/platform/tenants" },
    { label: "Upgrade requests", hint: "Plan changes to review", value: upgrades.count ?? 0, href: "/platform/upgrades" },
    { label: "Sign-up requests", hint: "Referred by your salespeople", value: pending.count ?? 0, href: "/platform/sales" },
    { label: "New enquiries", hint: "From the website", value: enquiries.count ?? 0, href: "/platform/leads" },
  ]
  const totalWaiting = attention.reduce((n, a) => n + a.value, 0)

  const stats: Array<{ label: string; value: number; href: string }> = [
    { label: "Shops", value: all.count ?? 0, href: "/platform/tenants" },
    { label: "Active", value: active.count ?? 0, href: "/platform/tenants" },
    { label: "Salespeople", value: people.count ?? 0, href: "/platform/sales" },
  ]

  return (
    <main className="space-y-6">
      <PageHeader
        title="Overview"
        description={totalWaiting > 0 ? `${totalWaiting} item${totalWaiting === 1 ? "" : "s"} ${totalWaiting === 1 ? "is" : "are"} waiting for you.` : "Nothing is waiting for you right now."}
        actions={
          <Link href="/platform/modules" className="inline-flex h-11 items-center rounded-xl bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-700">
            Manage modules
          </Link>
        }
      />

      <section aria-label="Needs attention" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {attention.map((a, i) => {
          const hot = i === 0 && a.value > 0
          return (
            <Link
              key={a.label}
              href={a.href}
              className={`group rounded-2xl border p-5 transition ${hot ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white shadow-sm hover:border-stone-300 hover:shadow"}`}
            >
              <p className={`text-4xl font-bold tabular-nums tracking-tight ${hot || a.value > 0 ? "" : "text-stone-300"}`}>{a.value}</p>
              <p className="mt-1.5 text-sm font-bold">{a.label}</p>
              <p className={`mt-0.5 text-xs ${hot ? "text-stone-300" : "text-stone-500 group-hover:text-stone-700"}`}>{a.hint} →</p>
            </Link>
          )
        })}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <section aria-label="Approve new shops" className={`${PLATFORM_CARD} p-5`}>
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-stone-900">Approve new shops</h2>
              <p className="text-xs text-stone-500">Check what they asked for, then approve in one tap.</p>
            </div>
            {(awaiting.count ?? 0) > queue.length && (
              <Link href="/platform/tenants" className="shrink-0 text-sm text-stone-600 hover:text-stone-900 hover:underline">
                See all {awaiting.count}
              </Link>
            )}
          </div>
          <div className="mt-2">
            <ApproveQueue items={queue} />
          </div>
        </section>

        <div className="space-y-5">
          <section aria-label="Platform" className={`${PLATFORM_CARD} p-5`}>
            <h2 className="text-base font-semibold text-stone-900">Platform</h2>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {stats.map((s) => (
                <Link key={s.label} href={s.href} className="rounded-xl bg-stone-50 px-3.5 py-3 transition hover:bg-stone-100">
                  <p className="text-2xl font-bold tabular-nums tracking-tight text-stone-900">{s.value}</p>
                  <p className="text-xs text-stone-600">{s.label}</p>
                </Link>
              ))}
            </div>
          </section>

          <section aria-label="Newest shops" className={`${PLATFORM_CARD} p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-stone-900">Newest shops</h2>
              <Link href="/platform/tenants" className="text-sm text-stone-600 hover:text-stone-900 hover:underline">
                All shops / create one
              </Link>
            </div>
            {newest.length === 0 ? (
              <p className="py-6 text-sm text-stone-500">No shops yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-stone-100">
                {newest.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-800">
                      {t.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-stone-900">{t.name}</p>
                      <p className="truncate text-xs text-stone-500">
                        {t.plan ? <span className="capitalize">{t.plan} plan · </span> : null}
                        {timeAgo(t.created_at)}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STATUS_STYLE[t.status] ?? "bg-stone-100 text-stone-600 ring-stone-200"}`}>
                      {t.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
