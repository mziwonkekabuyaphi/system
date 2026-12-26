// app/admin/lounge/LoungeDisplayDrawer.tsx
//
// "TV display" settings for the Lounge, opened from the Floor. Shows what the shop's PLAN includes (screens
// the plan doesn't have are locked with an upgrade note), the TV address, which screens take turns, and what
// appears on the Floor board. The server re-checks everything (saveLoungeDisplaySettings), so this panel only
// shows and asks. Changes reach the TV on its next 10-second poll.
"use client"

import { useCallback, useEffect, useState } from "react"

import { SettingsSwitch } from "@/components/admin/SettingsSwitch"
import type { LoungeTvScreen } from "@/lib/services/lounge-tv"
import { loadLoungeDisplaySettings, saveLoungeDisplaySettings, type LoungeDisplayAdminState } from "./lounge-display-actions"
import {
  DEFAULT_LOUNGE_DISPLAY,
  LOUNGE_TV_NAME_MODES,
  SECONDS_MAX,
  SECONDS_MIN,
  TICKER_DEFAULT,
  TICKER_MAX,
  validateLoungeDisplay,
  type LoungeDisplaySettings,
} from "./lounge-display-types"
import { BTN, BTN_PRIMARY, FIELD, Field, Group, SidePanel, ToggleRow, ToggleRows } from "./lounge-ui"

const SCREENS: Array<{ key: LoungeTvScreen; title: string; description: string; need: string; on: "showFloorScreen" | "showDoorScreen"; secs: "floorSeconds" | "doorSeconds" }> = [
  { key: "floor", title: "Floor board", description: "Every pod with a countdown ring, by zone.", need: "Standard", on: "showFloorScreen", secs: "floorSeconds" },
  { key: "door", title: "Door welcome", description: "How full the lounge is, opening hours and house rules.", need: "Club", on: "showDoorScreen", secs: "doorSeconds" },
]

const numOrNaN = (raw: string): number => (raw.trim() === "" ? Number.NaN : Number(raw))

export function LoungeDisplayDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<LoungeDisplayAdminState | null>(null)
  const [saved, setSaved] = useState<LoungeDisplaySettings>(DEFAULT_LOUNGE_DISPLAY)
  const [draft, setDraft] = useState<LoungeDisplaySettings>(DEFAULT_LOUNGE_DISPLAY)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null)

  // A fresh copy every time the panel opens.
  useEffect(() => {
    if (!open) return
    let alive = true
    setState(null)
    setLoadError(null)
    setMessage(null)
    ;(async () => {
      try {
        const res = await loadLoungeDisplaySettings()
        if (!alive) return
        if (res.ok) {
          setState(res)
          setSaved(res.settings)
          setDraft(structuredClone(res.settings))
        } else setLoadError(res.error)
      } catch {
        if (alive) setLoadError("Couldn't reach the server.")
      }
    })()
    return () => {
      alive = false
    }
  }, [open])

  const allowed = state?.screens ?? []
  const planHasTv = allowed.length > 0
  const problem = planHasTv ? validateLoungeDisplay(draft, allowed) : null
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  const requestClose = useCallback(() => {
    if (saving) return
    if (dirty && !window.confirm("Discard your unsaved changes?")) return
    onClose()
  }, [dirty, saving, onClose])

  const set = <K extends keyof LoungeDisplaySettings>(key: K, value: LoungeDisplaySettings[K]) => setDraft((d) => ({ ...d, [key]: value }))

  async function save() {
    if (!dirty || saving || problem || !planHasTv) return
    setSaving(true)
    setMessage(null)
    try {
      const res = await saveLoungeDisplaySettings({ ...draft, tickerText: draft.tickerText?.trim() ? draft.tickerText.trim() : null })
      if (res.ok) {
        setSaved(draft)
        setMessage({ kind: "success", text: "Saved. The TV picks it up within 10 seconds." })
      } else setMessage({ kind: "error", text: res.error })
    } catch {
      setMessage({ kind: "error", text: "Something went wrong reaching the server. Please try again." })
    } finally {
      setSaving(false)
    }
  }

  const address = state && typeof window !== "undefined" ? `${window.location.origin}/display/${state.tenantSlug}/lounge` : ""

  return (
    <SidePanel
      open={open}
      title="TV display"
      subtitle="Put the floor and the door on a TV in your lounge."
      onRequestClose={requestClose}
      footer={
        planHasTv ? (
          <div className="flex items-center justify-between gap-3">
            <p role="status" className={`text-sm ${message?.kind === "error" || problem ? "text-accent" : "text-success"}`}>{message?.text ?? problem ?? ""}</p>
            <div className="flex gap-2">
              <button type="button" className={BTN} onClick={() => setDraft(structuredClone(saved))} disabled={!dirty || saving}>Discard</button>
              <button type="button" className={BTN_PRIMARY} onClick={() => void save()} disabled={!dirty || saving || Boolean(problem)}>{saving ? "Saving…" : "Save"}</button>
            </div>
          </div>
        ) : undefined
      }
    >
      {!state && <p className="py-10 text-center text-sm text-ink-muted">{loadError ?? "Loading…"}</p>}

      {state && (
        <div className="space-y-6">
          {planHasTv ? (
            <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-ink">
              <strong>Included in your {state.planName} plan:</strong> {allowed.map((k) => SCREENS.find((s) => s.key === k)?.title).join(" and ")}.
              {allowed.length < SCREENS.length && " The other screen comes with a higher plan."}
            </p>
          ) : (
            <p className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-ink">
              <strong>The TV display isn't included in the {state.planName} plan.</strong> Move to Standard to put your floor on a TV, or Club to add the door welcome screen.
            </p>
          )}

          <div className={planHasTv ? "space-y-6" : "pointer-events-none space-y-6 opacity-50"} aria-disabled={!planHasTv}>
            <Group title="Screen" hint="The TV is a public address, so it stays off until you switch it on.">
              <ToggleRows>
                <ToggleRow title="Screen switched on" description={address ? `Open this on the TV: ${address}` : undefined} checked={draft.isEnabled} disabled={!planHasTv} onChange={(v) => set("isEnabled", v)} />
              </ToggleRows>
            </Group>

            <Group title="Screens to show" hint="The screens that are on take turns. A screen your plan doesn't include is locked.">
              <ToggleRows>
                {SCREENS.map((s) => {
                  const included = allowed.includes(s.key)
                  return (
                    <div key={s.key} className="py-1">
                      <ToggleRow
                        title={included ? s.title : `${s.title} (${s.need} plan)`}
                        description={s.description}
                        checked={included && draft[s.on]}
                        disabled={!included || !planHasTv}
                        onChange={(v) => set(s.on, v)}
                      />
                      {included && draft[s.on] && (
                        <div className="pb-3">
                          <Field label="Seconds on screen" hint={`Between ${SECONDS_MIN} and ${SECONDS_MAX}. Only matters when more than one screen is on.`}>
                            <input type="number" min={SECONDS_MIN} max={SECONDS_MAX} className={FIELD} value={Number.isNaN(draft[s.secs]) ? "" : draft[s.secs]} onChange={(e) => set(s.secs, numOrNaN(e.target.value))} />
                          </Field>
                        </div>
                      )}
                    </div>
                  )
                })}
              </ToggleRows>
            </Group>

            <Group title="Who is shown" hint="Nobody's phone number, bill or hire items ever appears on the TV. Hidden details are never sent to it at all.">
              <Field label="Guest in each pod" hint={'"First name" still follows your Floor rule: if names are off on the Floor, the TV shows initials.'}>
                <select className={FIELD} value={draft.names} onChange={(e) => set("names", e.target.value as LoungeDisplaySettings["names"])}>
                  {LOUNGE_TV_NAME_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </Field>
              <ToggleRows>
                <ToggleRow title="Show member numbers" checked={draft.showMemberNo} onChange={(v) => set("showMemberNo", v)} />
                <ToggleRow title="Show number of guests" checked={draft.showGuests} onChange={(v) => set("showGuests", v)} />
                <ToggleRow title="Show free pods" checked={draft.showFreePods} onChange={(v) => set("showFreePods", v)} />
                <ToggleRow title="Show how many are inside" description="Uses your capacity setting when you have one." checked={draft.showInside} onChange={(v) => set("showInside", v)} />
              </ToggleRows>
            </Group>

            <Group title="Look">
              <ToggleRows>
                <ToggleRow title="Flash a pod when time is nearly up or over" checked={draft.flashWhenNearlyUp} onChange={(v) => set("flashWhenNearlyUp", v)} />
                <ToggleRow title="Clock" checked={draft.showClock} onChange={(v) => set("showClock", v)} />
                <ToggleRow title="Message at the bottom" checked={draft.showTicker} onChange={(v) => set("showTicker", v)} />
              </ToggleRows>
              {draft.showTicker && (
                <Field label="Message" hint={`Leave empty for: ${TICKER_DEFAULT}`}>
                  <input type="text" maxLength={TICKER_MAX} className={FIELD} value={draft.tickerText ?? ""} onChange={(e) => set("tickerText", e.target.value)} />
                </Field>
              )}
              <Field label="Colour theme">
                <select className={FIELD} value={draft.theme} onChange={(e) => set("theme", e.target.value as LoungeDisplaySettings["theme"])}>
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </Field>
            </Group>
          </div>
          {loadError && <p className="text-sm text-accent">{loadError}</p>}
        </div>
      )}
    </SidePanel>
  )
}
