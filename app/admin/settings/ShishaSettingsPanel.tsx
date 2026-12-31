// app/admin/settings/ShishaSettingsPanel.tsx
"use client"

import { useEffect, useState, useTransition } from "react"

import { refreshShisha, updateShishaSettings } from "../shisha/actions"
import { ShishaManager } from "../shisha/ShishaManager"
import { readAutoPrintRequests, writeAutoPrintRequests } from "../shisha/shisha-autoprint"
import type { ShishaSettings } from "../shisha/shisha-types"
import { ShishaDisplayPanel } from "./ShishaDisplayPanel"
import { SettingsCard, inputClass, primaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Settings > Customer Journey > Shisha settings. Session length, refill warning,
// whether a station is required and (with the Shisha monitor add-on) the lounge TV display. (These used to be the "Timing" tab on the
// Shisha page.) Loads its own values; saving needs shisha.manage, which the
// server action checks again.
// ---------------------------------------------------------------------------

const TABS = [
  { id: "operations", label: "Operations" },
  { id: "flavours", label: "Flavours" },
  { id: "stations", label: "Stations" },
  { id: "devices", label: "Hookahs" },
] as const
export type ShishaSettingsTab = (typeof TABS)[number]["id"]

type PanelProps = {
  canManage: boolean
  canOperate: boolean
  posEnabled: boolean
  timezone: string
  initialTab?: ShishaSettingsTab
  /** Shisha monitor add-on is on for this shop. Shows the TV display card (managers only). */
  displayEnabled?: boolean
}

export function ShishaSettingsPanel({ canManage, canOperate, posEnabled, timezone, initialTab = "operations", displayEnabled = false }: PanelProps) {
  const [tab, setTab] = useState<ShishaSettingsTab>(initialTab)
  return (
    <div className="space-y-6">
      <nav aria-label="Shisha settings sections" className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => setTab(t.id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm ${tab === t.id ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tab === "operations" ? (
        <OperationsTab canManage={canManage} displayEnabled={displayEnabled} />
      ) : (
        <ShishaManager
          embedded
          section={tab}
          timezone={timezone}
          canOperate={canOperate}
          canManage={canManage}
          posEnabled={posEnabled}
          onSectionChange={() => {}}
        />
      )}
    </div>
  )
}

function OperationsTab({
  canManage,
  displayEnabled,
}: {
  canManage: boolean
  displayEnabled: boolean
}) {
  const [settings, setSettings] = useState<ShishaSettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const result = await refreshShisha()
      if (cancelled) return
      if (result.ok) setSettings(result.snapshot.settings)
      else setLoadError(result.error)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (loadError) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>
  if (!settings) return <p className="text-sm text-stone-500">Loading…</p>
  return (
    <div className="space-y-6">
      <ShishaSettingsForm initial={settings} canManage={canManage} />
      <SlipPrintingCard />
      {canManage && displayEnabled && <ShishaDisplayPanel />}
    </div>
  )
}

// This PC only: stored in this browser, so it is not limited to managers and does not
// change anything for other devices. The Shisha page does the printing, so it must stay
// open on the PC with the receipt printer.
function SlipPrintingCard() {
  const [autoPrint, setAutoPrint] = useState(false)

  useEffect(() => {
    setAutoPrint(readAutoPrintRequests())
  }, [])

  function change(on: boolean) {
    setAutoPrint(on)
    writeAutoPrintRequests(on)
  }

  return (
    <SettingsCard
      title="Request slips (this PC)"
      description="A choice for this computer only. Other computers are not affected."
    >
      <div className="max-w-md space-y-1">
        <label className="flex items-center gap-2 text-sm text-stone-800">
          <input type="checkbox" checked={autoPrint} onChange={(e) => change(e.target.checked)} />
          Print a slip on this PC when a customer requests a session
        </label>
        <p className="text-xs text-stone-500">
          Turn this on only on the PC with the receipt printer, and keep the Shisha page open there. Requests that
          arrive while the page is closed are not printed.
        </p>
      </div>
    </SettingsCard>
  )
}

function ShishaSettingsForm({ initial, canManage }: { initial: ShishaSettings; canManage: boolean }) {
  const [duration, setDuration] = useState(String(initial.coalDurationMinutes))
  const [threshold, setThreshold] = useState(String(initial.refillThresholdMinutes))
  const [requireStation, setRequireStation] = useState(initial.requireStation)
  const [tipsEnabled, setTipsEnabled] = useState(initial.tipsEnabled)
  const [reminderEnabled, setReminderEnabled] = useState(initial.refillReminderEnabled)
  const [dayStart, setDayStart] = useState(String(initial.businessDayStartHour))
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [isPending, startTransition] = useTransition()

  const d = Number(duration)
  const t = Number(threshold)
  const h = Number(dayStart)
  const valid =
    Number.isInteger(d) && d >= 5 && d <= 480 && Number.isInteger(t) && t >= 1 && t <= 120 && t < d && Number.isInteger(h) && h >= 0 && h <= 23

  function save() {
    setMessage(null)
    startTransition(async () => {
      const result = await updateShishaSettings({
        coalDurationMinutes: d,
        refillThresholdMinutes: t,
        requireStation,
        tipsEnabled,
        refillReminderEnabled: reminderEnabled,
        businessDayStartHour: h,
      })
      setMessage(result.ok ? { text: "Saved.", ok: true } : { text: result.error, ok: false })
    })
  }

  return (
    <SettingsCard
      title="Timing and stations"
      description="Applies to new sessions and refills. Sessions already running keep the time they have."
    >
      <div className="max-w-md space-y-4">
        <label className="block space-y-1 text-sm">
          <span className="text-stone-600">Session length (minutes)</span>
          <input
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            inputMode="numeric"
            disabled={!canManage}
            className={inputClass}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-stone-600">Warn this many minutes before time runs out</span>
          <input
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            inputMode="numeric"
            disabled={!canManage}
            className={inputClass}
          />
        </label>
        <div className="space-y-1 border-t border-stone-200 pt-4">
          <label className="flex items-center gap-2 text-sm text-stone-800">
            <input
              type="checkbox"
              checked={requireStation}
              onChange={(e) => setRequireStation(e.target.checked)}
              disabled={!canManage}
            />
            Require a station for every session
          </label>
          <p className="text-xs text-stone-500">
            Link hookahs to a usual station in the Hookahs page to have it selected automatically.
          </p>
        </div>
        <div className="space-y-1 border-t border-stone-200 pt-4">
          <label className="flex items-center gap-2 text-sm text-stone-800">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
              disabled={!canManage}
            />
            Remind customers on WhatsApp when their coal is almost done
          </label>
          <p className="text-xs text-stone-500">
            Sent once per coal round, at the warning time above, with a Coal refill button. Only customers whose phone
            number is on the session get it, and WhatsApp only delivers it if they messaged you in the last 24 hours
            (customers who ordered on WhatsApp always qualify). Needs the reminder job running every minute.
          </p>
        </div>
        <div className="space-y-1 border-t border-stone-200 pt-4">
          <label className="flex items-center gap-2 text-sm text-stone-800">
            <input
              type="checkbox"
              checked={tipsEnabled}
              onChange={(e) => setTipsEnabled(e.target.checked)}
              disabled={!canManage}
            />
            Offer a tip when a session is closed
          </label>
          <p className="text-xs text-stone-500">
            Tips are recorded on the session, credited to the staff member who closed it, and shown in History and the
            end-of-day report. They are kept separate from the session price.
          </p>
        </div>
        <label className="block space-y-1 border-t border-stone-200 pt-4 text-sm">
          <span className="text-stone-600">Business day starts at (hour, 0–23)</span>
          <input
            value={dayStart}
            onChange={(e) => setDayStart(e.target.value)}
            inputMode="numeric"
            disabled={!canManage}
            className={inputClass}
          />
          <span className="block text-xs text-stone-500">
            Used by “Today” and the end-of-day report. With 6, a session at 1am still counts for the night before.
            Use 0 for a normal midnight-to-midnight day.
          </span>
        </label>
        {!valid && canManage && (
          <p className="text-xs text-red-700">
            Session length is 5–480 minutes, the warning is 1–120 minutes and must be shorter than the session. The
            business day starts at a whole hour from 0 to 23.
          </p>
        )}
        {canManage ? (
          <div className="flex items-center gap-3">
            <button type="button" className={primaryButtonClass} disabled={isPending || !valid} onClick={save}>
              {isPending ? "Saving…" : "Save"}
            </button>
            {message && <span className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span>}
          </div>
        ) : (
          <p className="text-xs text-stone-500">Only a manager can change these.</p>
        )}
      </div>
    </SettingsCard>
  )
}
