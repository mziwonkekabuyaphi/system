// app/platform/tenants/Tenants.tsx
//
// LAYOUT: header with a "New shop" button (opens the create panel), then anything waiting for a decision
// (new shops, module requests), then search + status filter and the list of shops. Each row links to that shop's
// switches on /platform/modules and has the owner-invite button.
"use client"

import Link from "next/link"
import { useState, useTransition } from "react"

import { ModulePicker } from "@/components/platform/ModulePicker"
import { PageHeader } from "@/components/platform/PageHeader"
import { CREATABLE_MODULES, type NewShopModule } from "@/lib/services/new-shop-modules"
import { approveModuleRequests, approveShop, createOwnerInvite, createShop, declineModuleRequests, declineShop } from "./actions"

type Pending = { id: string; name: string; slug: string; createdAt: string | null; requested: string[]; industry: string | null; ownerName: string | null; ownerEmail: string | null }
type ModuleOption = { key: string; name: string }
type Row = { id: string; name: string; slug: string; status: string; plan: string | null; createdAt: string | null; members: number; referredBy: string | null }

const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-ZA") : "—")
const card = "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
const input = "h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-500"
const btn = "h-10 rounded-lg bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
const btn2 = "h-10 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)

const STATUS_CHIP: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  pending: "bg-amber-50 text-amber-900 ring-amber-200",
}
function StatusChip({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STATUS_CHIP[status] ?? "bg-stone-100 text-stone-700 ring-stone-200"}`}>
      {status}
    </span>
  )
}

export function Tenants({ rows, pending, requests, moduleOptions }: { rows: Row[]; pending: Pending[]; requests: Pending[]; moduleOptions: ModuleOption[] }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [invite, setInvite] = useState<{ shop: string; code: string } | null>(null)
  const [busy, start] = useTransition()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<string>("all")
  const [creating, setCreating] = useState(false)

  // Filter tabs come from the statuses that really exist (active, pending, inactive, ...), with counts.
  const statuses = Array.from(new Set(rows.map((r) => r.status))).sort((a, b) => (a === "active" ? -1 : b === "active" ? 1 : a.localeCompare(b)))
  const countOf = (s: string) => rows.filter((r) => r.status === s).length
  const needle = query.trim().toLowerCase()
  const shown = rows.filter((r) => (filter === "all" || r.status === filter) && `${r.name} ${r.slug}`.toLowerCase().includes(needle))

  return (
    <main className="space-y-6">
      <PageHeader
        title="Shops"
        count={rows.length}
        description="Approve new shops, create one, or invite an owner."
        actions={
          <button type="button" aria-expanded={creating} onClick={() => setCreating((v) => !v)} className="h-11 rounded-xl bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-700">
            {creating ? "Close" : "New shop"}
          </button>
        }
      />
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {invite && <InviteBox shop={invite.shop} code={invite.code} onClose={() => setInvite(null)} />}

      {pending.length > 0 && <WaitingForApproval pending={pending} moduleOptions={moduleOptions} busy={busy} start={start} setMsg={setMsg} />}
      {requests.length > 0 && <ModuleRequests requests={requests} moduleOptions={moduleOptions} busy={busy} start={start} setMsg={setMsg} />}

      {creating && (
        <NewShop
          busy={busy}
          start={start}
          setMsg={setMsg}
          setInvite={(i) => {
            setInvite(i)
            if (i) setCreating(false)
          }}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className={`${input} h-11 w-full rounded-xl sm:w-80`}
          placeholder="Search by name or web address"
          aria-label="Search shops"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-xl bg-stone-200/70 p-1">
          {[{ key: "all", label: "All", n: rows.length }, ...statuses.map((s) => ({ key: s, label: s.charAt(0).toUpperCase() + s.slice(1), n: countOf(s) }))].map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${filter === f.key ? "bg-white text-stone-900 shadow-sm" : "text-stone-700 hover:text-stone-900"}`}
            >
              {f.label} <span className="tabular-nums text-stone-500">{f.n}</span>
            </button>
          ))}
        </div>
      </div>

      <section aria-label="All shops" className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="hidden grid-cols-[minmax(0,2.2fr)_6.5rem_6.5rem_4.5rem_minmax(0,1fr)_7rem_13rem] items-center gap-4 bg-stone-50 px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-stone-600 lg:grid">
          <span>Shop</span>
          <span>Status</span>
          <span>Plan</span>
          <span className="text-right">People</span>
          <span>Referred by</span>
          <span>Created</span>
          <span />
        </div>
        <ul className="divide-y divide-stone-100">
          {shown.map((r) => (
            <li key={r.id} className="grid items-center gap-x-4 gap-y-2 px-5 py-3.5 lg:grid-cols-[minmax(0,2.2fr)_6.5rem_6.5rem_4.5rem_minmax(0,1fr)_7rem_13rem]">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-800">
                  {r.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-stone-900">{r.name}</p>
                  <p className="truncate text-xs text-stone-500">/{r.slug}</p>
                </div>
              </div>
              <div><StatusChip status={r.status} /></div>
              <p className="text-sm capitalize text-stone-800">{r.plan ?? "—"}</p>
              <p className="text-sm tabular-nums text-stone-800 lg:text-right">
                {r.members}<span className="text-stone-500 lg:hidden"> people</span>
              </p>
              <p className="truncate text-sm text-stone-600">{r.referredBy ?? "—"}</p>
              <p className="text-sm text-stone-600">{date(r.createdAt)}</p>
              <div className="flex items-center gap-2 lg:justify-end">
                <Link href={`/platform/modules?shop=${encodeURIComponent(r.slug)}`} className="inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50">
                  Modules
                </Link>
                <button
                  type="button"
                  className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => {
                    setMsg(null)
                    start(async () => {
                      const res = await createOwnerInvite({ tenantId: r.id, ownerEmail: "" })
                      if (res.success) setInvite({ shop: r.name, code: res.inviteCode })
                      else setMsg({ ok: false, text: res.error })
                    })
                  }}
                >
                  Owner invite
                </button>
              </div>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="px-5 py-6 text-sm text-stone-500">No shops found.</p>}
      </section>
    </main>
  )
}

type Msg = { ok: boolean; text: string } | null

/** Self-signed-up shops waiting for a decision. The ticks start at what the owner asked for; change them before approving. */
function WaitingForApproval({ pending, moduleOptions, busy, start, setMsg }: {
  pending: Pending[]
  moduleOptions: ModuleOption[]
  busy: boolean
  start: (fn: () => Promise<void>) => void
  setMsg: (m: Msg) => void
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const current = (p: Pending): string[] => picked[p.id] ?? p.requested.filter((k) => moduleOptions.some((m) => m.key === k))

  return (
    <section className="overflow-hidden rounded-2xl border border-amber-300 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-3">
        <h2 className="text-sm font-semibold text-stone-800">Waiting for approval</h2>
        <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-900">{pending.length}</span>
      </div>
      <div className="divide-y divide-stone-100">
        {pending.map((p) => {
          const chosen = current(p)
          return (
            <div key={p.id} className="space-y-4 p-5 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-stone-900">{p.name}</h3>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">Pending</span>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-stone-500">/{p.slug}{p.industry ? ` · ${p.industry}` : ""}</p>
                </div>
                <p className="text-xs text-stone-500">Signed up {date(p.createdAt)}</p>
              </div>
              <p className="text-xs text-stone-600">
                {p.ownerName ?? "Owner"} · {p.ownerEmail ?? "no email"}
                {p.requested.length === 0 && " · didn't ask for anything specific"}
              </p>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Switch on when approved</p>
                <ModuleChecklist
                  options={moduleOptions}
                  value={chosen}
                  requested={p.requested}
                  disabled={busy}
                  onChange={(next) => setPicked((cur) => ({ ...cur, [p.id]: next }))}
                />
              </div>
              <div className="flex gap-2">
                <button
                  className={btn}
                  disabled={busy || chosen.length === 0}
                  onClick={() => {
                    setMsg(null)
                    start(async () => {
                      const res = await approveShop({ tenantId: p.id, modules: chosen })
                      setMsg(res.success ? { ok: true, text: `${p.name} approved and switched on.` } : { ok: false, text: res.error })
                    })
                  }}
                >
                  Approve
                </button>
                <button
                  className={btn2}
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Decline ${p.name}? The owner will see that it wasn't approved.`)) return
                    setMsg(null)
                    start(async () => {
                      const res = await declineShop({ tenantId: p.id })
                      setMsg(res.success ? { ok: true, text: `${p.name} declined.` } : { ok: false, text: res.error })
                    })
                  }}
                >
                  Decline
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Plain checklist driven by the modules table, so new modules (Events, Orders, Wallet, ...) appear automatically. The database checks dependencies. */
function ModuleChecklist({ options, value, requested, disabled, onChange }: {
  options: ModuleOption[]
  value: string[]
  requested: string[]
  disabled: boolean
  onChange: (next: string[]) => void
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((m) => {
        const on = value.includes(m.key)
        return (
          <label key={m.key} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-stone-900 bg-stone-50" : "border-stone-200"}`}>
            <input
              type="checkbox"
              checked={on}
              disabled={disabled}
              onChange={() => onChange(on ? value.filter((k) => k !== m.key) : [...value, m.key])}
            />
            <span className="text-stone-800">{m.name}</span>
            {requested.includes(m.key) && <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">Asked for</span>}
          </label>
        )
      })}
    </div>
  )
}

/** Live shops (Booking/Queue are self-serve) that also asked for modules needing approval. */
function ModuleRequests({ requests, moduleOptions, busy, start, setMsg }: {
  requests: Pending[]
  moduleOptions: ModuleOption[]
  busy: boolean
  start: (fn: () => Promise<void>) => void
  setMsg: (m: Msg) => void
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const current = (r: Pending) => picked[r.id] ?? r.requested
  const nameOf = (k: string) => moduleOptions.find((m) => m.key === k)?.name ?? k
  const label = "mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500"

  return (
    <section className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-sky-100 bg-sky-50 px-5 py-3">
        <h2 className="text-sm font-semibold text-stone-800">Module requests</h2>
        <span className="rounded-full bg-sky-200 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-sky-900">{requests.length}</span>
      </div>
      <div className="divide-y divide-stone-100">
        {requests.map((r) => {
          const chosen = current(r)
          return (
            <div key={r.id} className="space-y-3 p-5 text-sm">
              <div>
                <h3 className="text-base font-semibold text-stone-900">{r.name}</h3>
                <p className="text-xs text-stone-500">
                  Live now{r.industry ? ` · ${r.industry}` : ""} · {r.ownerName ?? "Owner"} · {r.ownerEmail ?? "no email"}
                </p>
              </div>
              <div>
                <p className={label}>Asked for: {r.requested.map(nameOf).join(", ")}</p>
                <ModuleChecklist
                  options={moduleOptions.filter((m) => r.requested.includes(m.key))}
                  value={chosen}
                  requested={r.requested}
                  disabled={busy}
                  onChange={(next) => setPicked((cur) => ({ ...cur, [r.id]: next }))}
                />
              </div>
              <div className="flex gap-2">
                <button
                  className={btn}
                  disabled={busy || chosen.length === 0}
                  onClick={() => {
                    setMsg(null)
                    start(async () => {
                      const res = await approveModuleRequests({ tenantId: r.id, modules: chosen })
                      setMsg(res.success ? { ok: true, text: `${r.name}: ${chosen.map(nameOf).join(", ")} switched on.` } : { ok: false, text: res.error })
                    })
                  }}
                >
                  Switch on selected
                </button>
                <button
                  className={btn2}
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Decline ${r.requested.map(nameOf).join(", ")} for ${r.name}? The shop keeps everything already on.`)) return
                    setMsg(null)
                    start(async () => {
                      const res = await declineModuleRequests({ tenantId: r.id, modules: r.requested })
                      setMsg(res.success ? { ok: true, text: `Request declined for ${r.name}.` } : { ok: false, text: res.error })
                    })
                  }}
                >
                  Decline
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function NewShop({ busy, start, setMsg, setInvite }: {
  busy: boolean
  start: (fn: () => Promise<void>) => void
  setMsg: (m: Msg) => void
  setInvite: (i: { shop: string; code: string } | null) => void
}) {
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [slugEdited, setSlugEdited] = useState(false)
  const [email, setEmail] = useState("")
  const [modules, setModules] = useState<NewShopModule[]>(CREATABLE_MODULES.filter((m) => m.defaultOn).map((m) => m.key))

  return (
    <section className={`${card} space-y-4`}>
      <h2 className="text-sm font-semibold text-stone-800">Create a shop</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className={input} placeholder="Business name" value={name} onChange={(e) => { setName(e.target.value); if (!slugEdited) setSlug(slugify(e.target.value)) }} />
        <input className={input} placeholder="web-address" value={slug} onChange={(e) => { setSlug(e.target.value); setSlugEdited(true) }} />
        <input className={input} type="email" placeholder="Owner email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Switched on from day one</p>
        <ModulePicker value={modules} onChange={setModules} disabled={busy} />
      </div>
      <div>
        <button
          className={btn}
          disabled={busy}
          onClick={() => {
            setMsg(null)
            setInvite(null)
            start(async () => {
              const res = await createShop({ name, slug, ownerEmail: email, modules })
              if (res.success) {
                setMsg({ ok: true, text: `Shop created at /web/${res.slug}.` })
                setInvite({ shop: name, code: res.inviteCode })
                setName(""); setSlug(""); setSlugEdited(false); setEmail("")
              } else {
                setMsg({ ok: false, text: res.error })
              }
            })
          }}
        >
          Create shop
        </button>
        <p className="mt-2 text-xs text-stone-500">
          You get an owner invite code. If you enter the owner&apos;s email, only that email can use the code.
        </p>
      </div>
    </section>
  )
}

function InviteBox({ shop, code, onClose }: { shop: string; code: string; onClose: () => void }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-stone-800">
      <p className="font-medium">Owner invite for {shop}</p>
      <p className="mt-1 font-mono text-lg tracking-wider">{code}</p>
      <p className="mt-1 text-stone-600">
        Send the owner to <span className="font-mono">{typeof window !== "undefined" ? window.location.origin : ""}/signup</span> to make an account, then they choose
        &ldquo;Join with a code&rdquo; and enter this code. It can be used once and expires.
      </p>
      <button className="mt-2 text-xs underline" onClick={onClose}>Dismiss</button>
    </div>
  )
}
