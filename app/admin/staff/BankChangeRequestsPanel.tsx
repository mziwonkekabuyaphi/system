// app/admin/staff/BankChangeRequestsPanel.tsx
"use client"

// Pending bank-detail changes requested by staff (payroll.manage). Shows only the
// last 4 digits of each account number. Renders nothing when there is nothing to review.

import { useCallback, useEffect, useRef, useState } from "react"

import { getBankChangeRequests, reviewBankChange, type AdminBankChange } from "../bank-change-actions"
import { dateKeyInTz, formatDateShort } from "../tz"

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"

export function BankChangeRequestsPanel({ canManage, timezone }: { canManage: boolean; timezone: string }) {
  const [items, setItems] = useState<AdminBankChange[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [declining, setDeclining] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    const res = await getBankChangeRequests()
    if (id !== requestId.current) return
    if (!res.ok) return setError(res.error)
    setError(null)
    setItems(res.requests)
  }, [])

  useEffect(() => {
    if (canManage) void load()
  }, [canManage, load])

  async function decide(r: AdminBankChange, approve: boolean) {
    setBusyId(r.id)
    setNotice(null)
    const res = await reviewBankChange(r.id, approve, approve ? undefined : note)
    setBusyId(null)
    if (!res.ok) return setError(res.error)
    setError(null)
    setDeclining(null)
    setNote("")
    setNotice(approve ? "Approved. The new bank details are now on file." : "Declined. The old details stay on file.")
    await load()
  }

  if (!canManage || (items.length === 0 && !error && !notice)) return null

  return (
    <section className="rounded-xl border border-warn-line bg-warn-soft p-4">
      <h3 className="text-base font-semibold text-ink">
        Bank detail changes waiting <span className="ml-1 font-normal text-ink-muted">{items.length}</span>
      </h3>
      <p className="mt-1 text-xs text-ink-muted">
        Changed bank details are the usual way pay gets redirected. Before approving, check with the person face to face or on a
        number you already had for them, not one given in the request. You can&apos;t approve a change to your own details.
      </p>
      {notice && (
        <p role="status" className="mt-3 rounded-lg border border-line-strong bg-tint-2 p-3 text-sm text-ink">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-accent">
          {error}
        </p>
      )}
      <ul className="mt-2 divide-y divide-line">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-ink">{r.staffName}</p>
              <p className="text-ink-muted">
                New: {r.bankName}, {r.accountType} account ending {r.accountLast4}
                {r.branchCode ? `, branch ${r.branchCode}` : ""}
              </p>
              <p className="text-xs text-ink-muted">
                {r.currentLast4 ? `Now on file: ${r.currentBankName ?? "bank"} ending ${r.currentLast4}` : "Nothing on file yet"} · asked{" "}
                {formatDateShort(dateKeyInTz(r.createdAt, timezone))}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {declining === r.id ? (
                <>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={300}
                    placeholder="Reason (optional)"
                    aria-label="Reason for declining"
                    className="w-44 border-b border-line-strong bg-transparent pb-1 text-sm text-ink outline-none focus:border-accent"
                  />
                  <button type="button" onClick={() => decide(r, false)} disabled={busyId === r.id} className={btnSecondary}>
                    Decline
                  </button>
                  <button type="button" onClick={() => setDeclining(null)} className={btnSecondary}>
                    Back
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => decide(r, true)} disabled={busyId === r.id} className={btnPrimary}>
                    {busyId === r.id ? "Saving…" : "Approve"}
                  </button>
                  <button type="button" onClick={() => setDeclining(r.id)} disabled={busyId === r.id} className={btnSecondary}>
                    Decline
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
