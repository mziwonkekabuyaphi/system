// app/admin/staff/ClockDevicesPanel.tsx
"use client"

// Registered clock-in tablets (staff.manage). Pair the shop's tablet with a one-time code, see when
// each was last used, remove one, and choose whether ONLY paired tablets may clock in.

import { useCallback, useEffect, useRef, useState } from "react"

import {
  createPairingCode,
  getClockDevices,
  revokeClockDevice,
  setRequireRegisteredDevice,
  type AdminClockDevices,
} from "./demoActions"
import { dateKeyInTz, formatDateShort } from "../../../admin/tz"

const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
const btnSecondary =
  "rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink transition-colors hover:bg-tint-2 disabled:cursor-not-allowed disabled:opacity-50"
const field = "mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent"

export function ClockDevicesPanel({ timezone }: { timezone: string }) {
  const [data, setData] = useState<AdminClockDevices | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState("Front counter")
  const [code, setCode] = useState<{ value: string; expiresAt: string } | null>(null)
  const [open, setOpen] = useState(false)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    const res = await getClockDevices()
    if (id !== requestId.current) return
    if (!res.ok) return setError(res.error)
    setError(null)
    setData(res.data)
  }, [])

  useEffect(() => {
    if (open) void load()
  }, [open, load])

  async function makeCode() {
    setBusy(true)
    setError(null)
    const res = await createPairingCode(name)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setCode({ value: res.code, expiresAt: res.expiresAt })
    await load()
  }

  async function remove(id: string) {
    setBusy(true)
    setError(null)
    const res = await revokeClockDevice(id)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    await load()
  }

  async function toggle(enabled: boolean) {
    setBusy(true)
    setError(null)
    const res = await setRequireRegisteredDevice(enabled)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    await load()
  }

  const mins = code ? Math.max(0, Math.round((new Date(code.expiresAt).getTime() - Date.now()) / 60000)) : 0

  return (
    <details className="rounded-xl border border-line bg-dialog p-4" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-base font-semibold text-ink">Clock-in tablets (stop clocking in for someone else)</summary>
      <div className="mt-3 space-y-4">
        <p className="text-xs text-ink-muted">
          Anyone who knows a PIN can clock that person in from any phone or computer that opens your clock-in page. Pair the
          shop&apos;s tablet, then switch on &ldquo;only paired tablets&rdquo; and PINs only work on it. Every punch records which tablet it
          came from either way, and shifts from anywhere else are marked in the list above.
        </p>

        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}

        {data && (
          <>
            {data.devices.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line-strong px-4 py-4 text-center text-sm text-ink-muted">
                No tablets paired yet.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line px-3">
                {data.devices.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-ink">{d.name}</p>
                      <p className="text-xs text-ink-muted">
                        Paired {formatDateShort(dateKeyInTz(d.createdAt, timezone))}
                        {d.lastSeenAt ? ` · last used ${formatDateShort(dateKeyInTz(d.lastSeenAt, timezone))}` : ""}
                      </p>
                    </div>
                    <button type="button" onClick={() => remove(d.id)} disabled={busy} className={btnSecondary}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="rounded-lg border border-line p-3">
              <h4 className="text-sm font-semibold text-ink">Pair a tablet</h4>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <label className="min-w-[12rem] flex-1 text-xs text-ink-muted">
                  Name for the tablet
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={field} />
                </label>
                <button type="button" onClick={makeCode} disabled={busy || !name.trim()} className={btnPrimary}>
                  Get a pairing code
                </button>
              </div>
              {code && (
                <div className="mt-3 rounded-lg bg-tint-2 p-3 text-center">
                  <p className="font-mono text-3xl font-semibold tracking-[0.25em] text-ink">{code.value}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Works once, for about {mins} more minute{mins === 1 ? "" : "s"}. On the tablet, open your clock-in page, tap
                    &ldquo;Set up this tablet&rdquo; at the bottom and type this code in.
                  </p>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-1"
                checked={data.requireRegisteredDevice}
                disabled={busy}
                onChange={(e) => toggle(e.target.checked)}
              />
              <span>
                Only paired tablets can clock in
                <span className="block text-xs text-ink-muted">
                  PINs entered anywhere else are refused. If the tablet&apos;s browser data is cleared it needs pairing again, so keep a
                  manager able to make a code. Needs at least one paired tablet.
                </span>
              </span>
            </label>
          </>
        )}
      </div>
    </details>
  )
}
