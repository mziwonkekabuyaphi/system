"use client"

// Paired gate-scanner phones (events.manage): pair with a one-time code, remove, and choose whether
// ONLY paired phones may scan.

import { useCallback, useEffect, useState } from "react"
import {
  createScannerPairingCode,
  getScannerDevices,
  removeScannerDevice,
  setRequirePairedScanner,
  type ScannerDevices,
} from "../events/scanner-device-actions"

const day = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short" })

export function ScannerDevicesPanel() {
  const [data, setData] = useState<ScannerDevices | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState("Main gate")
  const [code, setCode] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await getScannerDevices()
    if (res.ok) setData(res.data)
    else setError(res.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setBusy(true)
    setError(null)
    const res = await action()
    if (!res.ok) setError(res.error)
    await load()
    setBusy(false)
  }

  return (
    <details className="rounded-xl border border-line bg-dialog p-4" onToggle={(e) => e.currentTarget.open && void load()}>
      <summary className="cursor-pointer text-base font-semibold text-ink">Scanner phones (stop strangers scanning tickets)</summary>
      <div className="mt-3 space-y-4">
        {error && (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        )}
        {data && (
          <>
            {data.devices.length === 0 ? (
              <p className="text-sm text-ink-muted">No phones paired yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line px-3">
                {data.devices.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-ink">{d.name}</p>
                      <p className="text-xs text-ink-muted">
                        Paired {day(d.createdAt)}
                        {d.lastSeenAt ? ` · last used ${day(d.lastSeenAt)}` : ""}
                      </p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => void run(() => removeScannerDevice(d.id))} className="rounded-lg border border-line-strong px-3 py-1.5 text-sm text-ink hover:bg-tint-2 disabled:opacity-50">
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[12rem] flex-1 text-xs text-ink-muted">
                Name for the phone
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="mt-1 block w-full border-b border-line-strong bg-transparent pb-1 text-ink outline-none focus:border-accent" />
              </label>
              <button
                type="button"
                disabled={busy || !name.trim()}
                onClick={() =>
                  void run(async () => {
                    const res = await createScannerPairingCode(name)
                    if (res.ok) setCode(res.code)
                    return res
                  })
                }
                className="rounded-lg bg-primary px-4 py-2 text-sm text-on-primary hover:bg-primary-hover disabled:opacity-50"
              >
                Get a pairing code
              </button>
            </div>

            {code && (
              <div className="rounded-lg bg-tint-2 p-3 text-center">
                <p className="font-mono text-3xl font-semibold tracking-[0.25em] text-ink">{code}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Works once, for 10 minutes. On the phone, open your scanner link with <span className="font-mono">?pair=1</span> added
                  to the end, then type this code in.
                </p>
              </div>
            )}

            <label className="flex items-start gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-1"
                checked={data.requirePaired}
                disabled={busy || (!data.requirePaired && data.devices.length === 0)}
                onChange={(e) => {
                  const on = e.target.checked
                  void run(() => setRequirePairedScanner(on))
                }}
              />
              <span>
                Only paired phones can scan
                <span className="block text-xs text-ink-muted">
                  Pair every gate phone before event day. A phone whose browser data is cleared needs pairing again.
                </span>
              </span>
            </label>
          </>
        )}
      </div>
    </details>
  )
}
