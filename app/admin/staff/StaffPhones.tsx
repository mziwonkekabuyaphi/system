"use client"

// Workforce: link one phone to each staff member.
import { useCallback, useEffect, useState } from "react"
import { STAFF_SCREENS, type StaffScreen } from "@/lib/staff-screen-list"
import { createStaffPairingCode, getStaffPhones, setStaffAppointmentsScope, setStaffScreen, unpairStaffPhone, type StaffPhone } from "./staff-device-actions"

const BTN = "rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50"

export function StaffPhones({ slug }: { slug: string }) {
  const [staff, setStaff] = useState<StaffPhone[] | null>(null)
  const [available, setAvailable] = useState<StaffScreen[]>([])
  const [shopSlug, setShopSlug] = useState(slug)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState<{ staffId: string; code: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await getStaffPhones()
    if (!res.ok) return setError(res.error)
    setStaff(res.staff)
    setAvailable(res.available)
    setShopSlug(res.slug)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function pair(staffId: string) {
    setBusy(true)
    setError(null)
    const res = await createStaffPairingCode(staffId)
    if (res.ok) setCode({ staffId, code: res.code })
    else setError(res.error)
    setBusy(false)
  }

  async function unpair(staffId: string) {
    setBusy(true)
    setError(null)
    const res = await unpairStaffPhone(staffId)
    if (!res.ok) setError(res.error)
    setCode(null)
    await load()
    setBusy(false)
  }

  async function tick(staffId: string, screen: StaffScreen, on: boolean) {
    setBusy(true)
    setError(null)
    const res = await setStaffScreen(staffId, screen, on)
    if (!res.ok) setError(res.error)
    await load()
    setBusy(false)
  }

  async function showBookings(staffId: string, everyone: boolean) {
    setBusy(true)
    setError(null)
    const res = await setStaffAppointmentsScope(staffId, everyone)
    if (!res.ok) setError(res.error)
    await load()
    setBusy(false)
  }

  return (
    <details className="mt-6 rounded-xl border border-line bg-dialog p-4" onToggle={(e) => e.currentTarget.open && void load()}>
      <summary className="cursor-pointer text-base font-semibold text-ink">Staff phones</summary>
      <p className="mt-2 text-sm text-ink-muted">
        One phone per person. Open /staff/{shopSlug} on their phone and enter the code. A new phone signs out the old one. They only see the screens you tick.
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
      <ul className="mt-3 divide-y divide-line">
        {staff?.map((s) => (
          <li key={s.staffId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <div>
              <div className="font-semibold text-ink">{s.name}</div>
              <div className="text-ink-muted">
                {s.paired ? `Paired${s.lastSeenAt ? `, last used ${new Date(s.lastSeenAt).toLocaleDateString("en-ZA")}` : ""}` : "No phone"}
              </div>
              {code?.staffId === s.staffId && (
                <div className="mt-1 text-ink">Code <strong className="text-lg tracking-widest">{code.code}</strong> (works once, for 10 minutes)</div>
              )}
              <fieldset className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <legend className="sr-only">Screens for {s.name}</legend>
                {STAFF_SCREENS.filter((screen) => available.includes(screen.key)).map((screen) => (
                  <label key={screen.key} className="flex min-h-9 items-center gap-2 text-ink">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={s.screens.includes(screen.key)}
                      disabled={busy}
                      onChange={(e) => void tick(s.staffId, screen.key, e.target.checked)}
                    />
                    {screen.label}
                  </label>
                ))}
              </fieldset>
              {available.includes("appointments") && s.screens.includes("appointments") && (
                <label className="mt-1 flex flex-wrap items-center gap-2 text-ink">
                  Appointments shows
                  <select
                    className="rounded-lg border border-line bg-dialog px-2 py-1.5 text-ink"
                    value={s.allAppointments ? "all" : "own"}
                    disabled={busy}
                    onChange={(e) => void showBookings(s.staffId, e.target.value === "all")}
                  >
                    <option value="own">Only their own bookings</option>
                    <option value="all">Everyone&apos;s bookings</option>
                  </select>
                </label>
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" className={BTN} disabled={busy} onClick={() => void pair(s.staffId)}>{s.paired ? "Replace phone" : "Pair phone"}</button>
              {s.paired && <button type="button" className={BTN} disabled={busy} onClick={() => void unpair(s.staffId)}>Unpair</button>}
            </div>
          </li>
        ))}
      </ul>
    </details>
  )
}
