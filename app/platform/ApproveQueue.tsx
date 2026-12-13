// app/platform/ApproveQueue.tsx — the "Approve new shops" list on the platform Overview.
// One tap approves a shop with exactly the modules it asked for (the same call the Shops page makes with its
// default ticks); "Review" opens the Shops page when you want to change the modules first.
"use client"

import Link from "next/link"
import { useState, useTransition } from "react"

import { approveShop, declineShop } from "./tenants/actions"

export type QueueItem = {
  id: string
  name: string
  slug: string
  when: string
  asked: Array<{ key: string; name: string }>
}

type Result = Awaited<ReturnType<typeof approveShop>>

export function ApproveQueue({ items }: { items: QueueItem[] }) {
  const [busy, start] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function run(id: string, call: () => Promise<Result>) {
    setError(null)
    setBusyId(id)
    start(async () => {
      const res = await call()
      if (!res.success) setError(res.error)
      setBusyId(null)
    })
  }

  if (items.length === 0) {
    return <p className="py-6 text-sm text-stone-500">No shops are waiting for approval.</p>
  }

  return (
    <div>
      {error && <p role="alert" className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="divide-y divide-stone-100">
        {items.map((s) => {
          const working = busy && busyId === s.id
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-4">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-800">
                {s.name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-sm font-bold text-stone-900">{s.name}</p>
                <p className="text-xs text-stone-500">/{s.slug} · signed up {s.when}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {s.asked.length === 0 && <span className="text-xs text-stone-500">Didn&apos;t ask for anything specific</span>}
                  {s.asked.map((m) => (
                    <span key={m.key} className="rounded-full bg-stone-100 px-2 py-0.5 text-[11.5px] text-stone-700">{m.name}</span>
                  ))}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link href="/platform/tenants" className="px-2 text-sm text-stone-600 underline-offset-2 hover:text-stone-900 hover:underline">
                  Review
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Reject ${s.name}? It is kept as inactive, so the owner sees a clear message.`)) return
                    run(s.id, () => declineShop({ tenantId: s.id }))
                  }}
                  className="h-9 rounded-lg border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(s.id, () => approveShop({ tenantId: s.id, modules: s.asked.map((m) => m.key) }))}
                  className="h-9 rounded-lg bg-emerald-700 px-3.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {working ? "Working…" : "Approve"}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
