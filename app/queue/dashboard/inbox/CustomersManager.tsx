// COPY of app/admin/CustomersManager.tsx for the public demo: same screen, stand-in actions.
// app/admin/CustomersManager.tsx
"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { deleteCustomer, loadCustomers, updateCustomerEmail, type AdminCustomer } from "./demoActions"
import { ConfirmDialog, NoticeModal, type Notice } from "../../../admin/AdminModals"

type SortKey = "name" | "bookings" | "latest"

const PAGE_SIZE = 50

function displayName(c: AdminCustomer): string {
  return c.name?.trim() || c.phone || "Unknown customer"
}

function initialOf(c: AdminCustomer): string {
  const name = c.name?.trim()
  return name ? name.charAt(0).toUpperCase() : "#"
}

export function CustomersManager({ timezone }: { timezone: string }) {
  const [customers, setCustomers] = useState<AdminCustomer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<SortKey>("name")
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [reloadKey, setReloadKey] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<AdminCustomer | null>(null)
  const [isDeleting, startDelete] = useTransition()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [editing, setEditing] = useState<{ id: string; email: string } | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    loadCustomers().then((result) => {
      if (cancelled) return
      if (result.ok) setCustomers(result.customers)
      else setError(result.error)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const filtered = useMemo(() => {
    if (!customers) return []
    const q = query.trim().toLowerCase()
    const qDigits = q.replace(/\D/g, "")

    const matches = q
      ? customers.filter((c) => {
          if ((c.name ?? "").toLowerCase().includes(q)) return true
          if ((c.email ?? "").toLowerCase().includes(q)) return true
          if (c.phone.toLowerCase().includes(q)) return true
          // "082 123" should still find "0821234567"
          return qDigits.length >= 3 && c.phone.replace(/\D/g, "").includes(qDigits)
        })
      : customers

    const sorted = [...matches]
    if (sort === "name") {
      sorted.sort((a, b) => displayName(a).localeCompare(displayName(b), undefined, { sensitivity: "base" }))
    } else if (sort === "bookings") {
      sorted.sort((a, b) => b.bookingCount + b.queueCount - (a.bookingCount + a.queueCount))
    } else {
      sorted.sort((a, b) => (b.latestBookingAt ?? "").localeCompare(a.latestBookingAt ?? ""))
    }
    return sorted
  }, [customers, query, sort])

  function confirmDelete() {
    if (!deleteTarget) return
    const target = deleteTarget
    startDelete(async () => {
      const result = await deleteCustomer(target.id)
      setDeleteTarget(null)
      if (result.ok) {
        setCustomers((prev) => (prev ? prev.filter((c) => c.id !== target.id) : prev))
      } else {
        setNotice({ title: "Couldn't delete", message: result.error })
      }
    })
  }

  function saveEmail() {
    if (!editing) return
    const { id, email } = editing
    startSave(async () => {
      const result = await updateCustomerEmail(id, email)
      if (!result.ok) {
        setNotice({ title: "Couldn't save", message: result.error })
        return
      }
      const saved = email.trim().toLowerCase() || null
      setCustomers((prev) => (prev ? prev.map((c) => (c.id === id ? { ...c, email: saved } : c)) : prev))
      setEditing(null)
    })
  }

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString("en-ZA", {
      timeZone: timezone,
      day: "numeric",
      month: "short",
      year: "numeric",
    })
  }

  if (loading && !customers) {
    return <p className="text-sm text-ink-muted">Loading your customers…</p>
  }

  if (error && !customers) {
    return (
      <div>
        <p className="text-sm text-accent">{error}</p>
        <button onClick={() => setReloadKey((k) => k + 1)} className="mt-3 text-sm text-ink underline underline-offset-4">
          Try again
        </button>
      </div>
    )
  }

  const total = customers?.length ?? 0

  if (total === 0) {
    return (
      <p className="text-ink-muted">
        No customers yet. They appear here automatically when someone books or joins your queue.
      </p>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-[12rem] flex-1">
          <label className="block text-sm text-ink-muted">Search</label>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setVisible(PAGE_SIZE)
            }}
            placeholder="Name, phone or email"
            className="mt-1 w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-sm text-ink-muted">Sort by</label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="mt-1 border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"
          >
            <option value="name">Name (A–Z)</option>
            <option value="bookings">Most visits</option>
            <option value="latest">Latest booking</option>
          </select>
        </div>
        <button
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={loading}
          className="pb-1 text-sm text-ink-muted disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <p className="mt-4 text-sm text-ink-muted">
        {query.trim()
          ? `${filtered.length} of ${total} customers`
          : `${total} ${total === 1 ? "customer" : "customers"}`}
      </p>

      {filtered.length === 0 ? (
        <p className="mt-6 text-ink-muted">No customers match &ldquo;{query.trim()}&rdquo;.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {filtered.slice(0, visible).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-line text-sm font-medium text-ink">
                  {initialOf(c)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[1.05rem] text-ink">{displayName(c)}</p>
                  <p className="truncate text-sm text-ink-muted">
                    {[c.name?.trim() ? c.phone : null, c.email].filter(Boolean).join(" · ") || "No contact details"}
                  </p>
                  {editing?.id === c.id ? (
                    <form
                      className="mt-1 flex flex-wrap items-center gap-3"
                      onSubmit={(e) => {
                        e.preventDefault()
                        saveEmail()
                      }}
                    >
                      <input
                        type="email"
                        autoFocus
                        maxLength={254}
                        aria-label="Email address"
                        placeholder="name@example.com"
                        value={editing.email}
                        onChange={(e) => setEditing({ id: c.id, email: e.target.value })}
                        className="min-w-0 border-b border-line-strong bg-transparent text-sm text-ink outline-none focus:border-accent"
                      />
                      <button type="submit" disabled={isSaving} className="text-xs text-ink underline underline-offset-4 disabled:opacity-50">
                        {isSaving ? "Saving…" : "Save"}
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="text-xs text-ink-muted">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button onClick={() => setEditing({ id: c.id, email: c.email ?? "" })} className="mt-0.5 text-xs text-ink-muted underline underline-offset-4">
                      {c.email ? "Edit email" : "Add email"}
                    </button>
                  )}
                </div>
              </div>
              <div className="shrink-0 text-right text-sm">
                <p className="text-ink">
                  {c.bookingCount} {c.bookingCount === 1 ? "booking" : "bookings"}
                  {c.queueCount > 0 && (
                    <span className="text-ink-muted">
                      {" "}
                      · {c.queueCount} walk-in{c.queueCount === 1 ? "" : "s"}
                    </span>
                  )}
                </p>
                {c.latestBookingAt && (
                  <p className="mt-0.5 text-xs text-ink-muted">Latest: {formatDate(c.latestBookingAt)}</p>
                )}
                <button onClick={() => setDeleteTarget(c)} className="mt-1 text-xs text-accent">
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {filtered.length > visible && (
        <button
          onClick={() => setVisible((v) => v + PAGE_SIZE)}
          className="mt-4 text-sm text-ink underline underline-offset-4"
        >
          Show more ({filtered.length - visible} left)
        </button>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this customer?"
        message={
          <>
            <span className="font-medium text-ink">{deleteTarget ? displayName(deleteTarget) : ""}</span> and
            their booking and queue history will be deleted for good. Your billing records are kept. This can&apos;t be
            undone.
          </>
        }
        confirmLabel="Delete customer"
        busyLabel="Deleting…"
        isBusy={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </div>
  )
}
