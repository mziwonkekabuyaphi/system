"use client"

import { useCallback, useEffect, useState } from "react"
import type { CheckInSettings, Wording } from "@/lib/booking-checkin/settings"
import { createCheckInCode, getCheckInAdmin, removeCheckInPhone, saveCheckInSettings, type CheckInAdmin } from "./checkin-settings-actions"

const INPUT = "mt-1 block w-full rounded-lg border border-line-strong bg-transparent px-3 py-2 text-sm text-ink"
const BTN = "rounded-lg border border-line-strong px-3 py-2 text-sm text-ink disabled:opacity-50"
const PRIMARY = "rounded-lg bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"

type Key<T> = { [K in keyof CheckInSettings]: CheckInSettings[K] extends T ? K : never }[keyof CheckInSettings]

const TOGGLES: [Key<boolean>, string][] = [
  ["allowManual", "Manual entry (reference, ticket or phone)"],
  ["allowAnyway", "“Check in anyway” for early or late guests"],
  ["sound", "Sound"],
  ["vibrate", "Vibration"],
  ["showCounts", "Live counts"],
  ["showFeed", "Today's arrivals"],
  ["showHolder", "Show guest name"],
  ["requirePaired", "Only paired phones can scan"],
]
const WORDS: [keyof Wording, string][] = [
  ["title", "Screen title"],
  ["scanButton", "Scan button (Classic)"],
  ["successHeading", "Success heading"],
  ["successMessage", "Message to guest ({staff} and {name} are filled in)"],
  ["alreadyHeading", "Already checked in heading"],
  ["unpaidAdvice", "Advice when unpaid"],
]
const CHOICES: [Key<number>, string, [number, string][]][] = [
  ["opensMinutes", "Check-in opens", [[15, "15 minutes before"], [30, "30 minutes before"], [60, "1 hour before"], [120, "2 hours before"], [1440, "Any time that day"]]],
  ["lateMinutes", "Late arrivals accepted", [[0, "Not at all"], [10, "10 minutes"], [15, "15 minutes"], [30, "30 minutes"], [1440, "Any time that day"]]],
  ["successMs", "Success stays (Express)", [[600, "0.6 seconds"], [1200, "1.2 seconds"], [2000, "2 seconds"], [3000, "3 seconds"]]],
  ["refusalMs", "Refusal stays", [[0, "Until tapped"], [3000, "3 seconds"], [5000, "5 seconds"], [8000, "8 seconds"]]],
]

export function CheckInScannerCard() {
  const [data, setData] = useState<CheckInAdmin | null>(null)
  const [form, setForm] = useState<CheckInSettings | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [phone, setPhone] = useState("Reception phone")
  const [code, setCode] = useState("")

  const load = useCallback(async (resetForm: boolean) => {
    const res = await getCheckInAdmin()
    if (!res.ok) return setMessage(res.error)
    setData(res.data)
    if (resetForm) setForm(res.data.settings)
  }, [])
  useEffect(() => { void load(true) }, [load])

  if (!data || !form) return <p className="text-sm text-ink-muted">{message || "Loading…"}</p>
  const set = (patch: Partial<CheckInSettings>) => { setForm({ ...form, ...patch }); setMessage("") }

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    setBusy(true)
    const res = await action()
    setMessage(res.ok ? done : res.error)
    await load(false)
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        Scanner link: <a className="underline" href={data.path} target="_blank" rel="noreferrer">{data.path}</a>
      </p>

      <label className="block text-xs text-ink-muted">Scanner style
        <select className={INPUT} value={form.style} onChange={(e) => set({ style: e.target.value === "express" ? "express" : "classic" })}>
          <option value="classic">Classic: numbers and arrivals, then scan</option>
          <option value="express">Express: camera always open</option>
        </select>
      </label>
      <label className="block text-xs text-ink-muted">Desk name
        <input className={INPUT} maxLength={40} value={form.deskName} onChange={(e) => set({ deskName: e.target.value })} />
      </label>
      {CHOICES.map(([key, label, options]) => (
        <label key={key} className="block text-xs text-ink-muted">{label}
          <select className={INPUT} value={form[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
            {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          </select>
        </label>
      ))}
      <label className="block text-xs text-ink-muted">Camera
        <select className={INPUT} value={form.camera} onChange={(e) => set({ camera: e.target.value === "front" ? "front" : "back" })}>
          <option value="back">Back camera</option>
          <option value="front">Front camera</option>
        </select>
      </label>
      {TOGGLES.map(([key, label]) => (
        <label key={key} className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={form[key]} onChange={(e) => set({ [key]: e.target.checked })} />
          {label}
        </label>
      ))}
      {!form.requirePaired && <p role="alert" className="text-sm text-accent">Anyone with the link will be able to see today's bookings and check guests in.</p>}

      <h3 className="text-sm font-semibold text-ink">Wording</h3>
      {WORDS.map(([key, label]) => (
        <label key={key} className="block text-xs text-ink-muted">{label}
          <input className={INPUT} maxLength={140} value={form.wording[key]} onChange={(e) => set({ wording: { ...form.wording, [key]: e.target.value } })} />
        </label>
      ))}
      <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run(() => saveCheckInSettings(form), "Saved. Refresh the scanner phones to see it.")}>Save scanner settings</button>
      {message && <p role="status" className="text-sm text-ink">{message}</p>}

      <h3 className="text-sm font-semibold text-ink">Paired phones</h3>
      {data.devices.length === 0 && <p className="text-sm text-ink-muted">No phones paired yet.</p>}
      {data.devices.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-2 text-sm text-ink">
          <span>{d.name}{d.lastSeenAt ? `, last used ${new Date(d.lastSeenAt).toLocaleDateString("en-ZA")}` : ""}</span>
          <button type="button" className={BTN} disabled={busy} onClick={() => void run(() => removeCheckInPhone(d.id), "Phone removed.")}>Remove</button>
        </div>
      ))}
      <label className="block text-xs text-ink-muted">Name for the phone
        <input className={INPUT} maxLength={60} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <button type="button" className={BTN} disabled={busy || !phone.trim()} onClick={() => void run(async () => {
        const res = await createCheckInCode(phone)
        if (res.ok) setCode(res.code)
        return res
      }, "Code ready.")}>Get a pairing code</button>
      {code && <p className="text-sm text-ink"><span className="font-mono text-2xl tracking-widest">{code}</span><br />Works once, for 10 minutes. Open {data.path}?pair=1 on the phone and type it in.</p>}
    </div>
  )
}
