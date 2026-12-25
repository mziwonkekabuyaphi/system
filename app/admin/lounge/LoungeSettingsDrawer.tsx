// app/admin/lounge/LoungeSettingsDrawer.tsx
//
// One right-hand drawer for the four Lounge settings areas (General, Door, Member pass, Wording and
// hours). The same panel is reused: `section` decides which fields show. The whole settings object is
// saved together, so nothing in another area is lost. Validation is the same function the server uses.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { saveLoungeSettings } from "./lounge-actions"
import {
  BILLING_BLOCK_VALUES,
  BUTTON_LABEL_MAX,
  EYEBROW_MAX,
  FOOTER_MAX,
  LABEL_MAX,
  MESSAGE_MAX,
  RULES_MAX,
  WEEKDAYS,
  formatMemberNo,
  validateLoungeSettings,
  type CheckMode,
  type LoungeSettings,
} from "./lounge-types"
import { LoungeTemplateStatus } from "./LoungeTemplateStatus"
import { BTN, BTN_PRIMARY, FIELD, Field, Group, SidePanel, ToggleRow, ToggleRows } from "./lounge-ui"
import { LOUNGE_TEMPLATES } from "@/lib/whatsapp/lounge-templates"

/** One number per line -> digits only with the country code (a leading 0 means South Africa). */
const parsePhones = (text: string): string[] =>
  text.split(/[\n,]+/).map((l) => l.replace(/\D/g, "")).map((d) => (d.startsWith("0") ? `27${d.slice(1)}` : d)).filter(Boolean)

export type LoungeSettingsSection = "general" | "door" | "pass" | "wording" | "floor"

const TITLES: Record<LoungeSettingsSection, { title: string; subtitle: string }> = {
  general: { title: "General", subtitle: "Age, capacity, how long records are kept and your house rules." },
  door: { title: "Door rules", subtitle: "What staff check before letting someone in." },
  pass: { title: "Member pass", subtitle: "The Member ID ticket members get on WhatsApp, and what they can do there." },
  wording: { title: "Wording and hours", subtitle: "Names, opening hours and the messages members receive." },
  floor: { title: "Floor rules", subtitle: "Session lengths, the cleaning gate and what staff see on the floor." },
}

const DAY_LABEL: Record<(typeof WEEKDAYS)[number], string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
}

const MODE_OPTIONS: Array<{ value: CheckMode; label: string }> = [
  { value: "required", label: "Required (blocks entry)" },
  { value: "warn", label: "Warn only" },
  { value: "off", label: "Off" },
]

const numOrNaN = (raw: string): number => (raw.trim() === "" ? Number.NaN : Number(raw))
const shown = (n: number): string | number => (Number.isNaN(n) ? "" : n)

export function LoungeSettingsDrawer({
  open,
  section,
  settings,
  onClose,
  onSaved,
}: {
  open: boolean
  section: LoungeSettingsSection
  settings: LoungeSettings
  onClose: () => void
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<LoungeSettings>(settings)
  const [reasonsText, setReasonsText] = useState(settings.door.refusalReasons.join("\n"))
  const [checklistText, setChecklistText] = useState(settings.floor.cleaningChecklist.join("\n"))
  const [closingText, setClosingText] = useState(settings.floor.closingChecklist.join("\n"))
  const [phonesText, setPhonesText] = useState(settings.floor.closingReportPhones.join("\n"))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null)

  // A fresh copy every time the panel opens (or the saved settings change under it).
  useEffect(() => {
    if (!open) return
    setDraft(structuredClone(settings))
    setReasonsText(settings.door.refusalReasons.join("\n"))
    setChecklistText(settings.floor.cleaningChecklist.join("\n"))
    setClosingText(settings.floor.closingChecklist.join("\n"))
    setPhonesText(settings.floor.closingReportPhones.join("\n"))
  }, [open, settings])

  useEffect(() => {
    if (open) setMessage(null)
  }, [open])

  const effective: LoungeSettings = useMemo(
    () => ({
      ...draft,
      rulesText: draft.rulesText.trim(),
      door: { ...draft.door, refusalReasons: reasonsText.split("\n").map((r) => r.trim()).filter(Boolean) },
      floor: {
        ...draft.floor,
        cleaningChecklist: checklistText.split("\n").map((r) => r.trim()).filter(Boolean),
        closingChecklist: closingText.split("\n").map((r) => r.trim()).filter(Boolean),
        closingReportPhones: parsePhones(phonesText),
      },
    }),
    [draft, reasonsText, checklistText, closingText, phonesText],
  )
  const problem = validateLoungeSettings(effective)
  const dirty = JSON.stringify(effective) !== JSON.stringify({ ...settings, rulesText: settings.rulesText.trim() })

  const requestClose = useCallback(() => {
    if (saving) return
    if (dirty && !window.confirm("Discard your unsaved changes?")) return
    onClose()
  }, [dirty, saving, onClose])

  const setTop = <K extends keyof LoungeSettings>(key: K, value: LoungeSettings[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const setIn = <G extends "labels" | "door" | "pass" | "messages" | "floor", K extends keyof LoungeSettings[G]>(group: G, key: K, value: LoungeSettings[G][K]) =>
    setDraft((d) => ({ ...d, [group]: { ...d[group], [key]: value } }))

  async function save() {
    if (!dirty || saving || problem) return
    setSaving(true)
    setMessage(null)
    try {
      const res = await saveLoungeSettings(effective)
      if (res.ok) {
        setMessage({ kind: "success", text: "Saved." })
        onSaved()
      } else {
        setMessage({ kind: "error", text: res.error })
      }
    } catch {
      setMessage({ kind: "error", text: "Something went wrong reaching the server. Please try again." })
    } finally {
      setSaving(false)
    }
  }

  const rulesChanged = effective.rulesText !== settings.rulesText.trim() && effective.rulesText !== ""
  const t = TITLES[section]
  const d = draft

  return (
    <SidePanel
      open={open}
      title={t.title}
      subtitle={t.subtitle}
      onRequestClose={requestClose}
      footer={
        <div className="space-y-2">
          {message && (
            <p role="status" className={`text-sm ${message.kind === "success" ? "text-success" : "text-accent"}`}>
              {message.text}
            </p>
          )}
          {!message && dirty && problem && <p className="text-sm text-accent">{problem}</p>}
          <div className="flex gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={!dirty || saving || problem !== null} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className={BTN} disabled={saving} onClick={requestClose}>
              Close
            </button>
          </div>
        </div>
      }
    >
      {section === "general" && (
        <>
          <Group title="Entry">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum age" hint="18 is the lowest allowed.">
                <input type="number" min={18} max={99} className={FIELD} value={shown(d.minAge)} onChange={(e) => setTop("minAge", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Capacity" hint="Empty = no limit.">
                <input
                  type="number"
                  min={1}
                  className={FIELD}
                  value={d.capacity === null ? "" : shown(d.capacity)}
                  onChange={(e) => setTop("capacity", e.target.value.trim() === "" ? null : Number(e.target.value))}
                />
              </Field>
              <Field label="Last call" hint="Empty = none.">
                <input type="time" className={FIELD} value={d.lastCall ?? ""} onChange={(e) => setTop("lastCall", e.target.value || null)} />
              </Field>
              <Field label="Member ID prefix" hint={`Members will look like ${formatMemberNo(7, d.idPrefix.trim().toUpperCase() || "M")}. Changing it re-labels every member; their QR codes keep working.`}>
                <input
                  className={FIELD}
                  maxLength={5}
                  value={d.idPrefix}
                  onChange={(e) => setTop("idPrefix", e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                />
              </Field>
              <Field label="Keep check-in logs (days)" hint="Older logs are removed.">
                <input type="number" min={7} max={3650} className={FIELD} value={shown(d.retentionDays)} onChange={(e) => setTop("retentionDays", numOrNaN(e.target.value))} />
              </Field>
            </div>
            <ToggleRows>
              <ToggleRow
                title="Block entry when full"
                description="The door refuses new check-ins once the capacity is reached."
                checked={d.blockAtCapacity}
                onChange={(v) => setTop("blockAtCapacity", v)}
              />
            </ToggleRows>
          </Group>
          <Group title="House rules" hint="Members agree to these when they join.">
            <Field label="Rules text">
              <textarea className={FIELD} rows={8} maxLength={RULES_MAX} value={d.rulesText} onChange={(e) => setTop("rulesText", e.target.value)} />
            </Field>
            {rulesChanged && (
              <p className="text-xs text-accent">Saving changes starts a new version. Members will be asked to agree to it again.</p>
            )}
          </Group>
        </>
      )}

      {section === "door" && (
        <>
          <Group title="Checks at the door" hint="The age check is always on.">
            <div className="grid grid-cols-1 gap-3">
              <Field label="Membership is active">
                <select className={FIELD} value={d.door.membership} onChange={(e) => setIn("door", "membership", e.target.value as CheckMode)}>
                  {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
              <Field label="House rules agreed (current version)">
                <select className={FIELD} value={d.door.rules} onChange={(e) => setIn("door", "rules", e.target.value as CheckMode)}>
                  {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
              <Field label="Ban list" hint="Can't be switched off.">
                <select className={FIELD} value={d.door.bans} onChange={(e) => setIn("door", "bans", e.target.value as "required" | "warn")}>
                  <option value="required">Required (blocks entry)</option>
                  <option value="warn">Warn only</option>
                </select>
              </Field>
            </div>
            <ToggleRows>
              <ToggleRow title="Staff can override a failed check" description="They must give a reason, which is logged." checked={d.door.allowOverride} onChange={(v) => setIn("door", "allowOverride", v)} />
            </ToggleRows>
          </Group>

          <Group title="Guests">
            <ToggleRows>
              <ToggleRow title="Members can bring guests" checked={d.door.guestsAllowed} onChange={(v) => setIn("door", "guestsAllowed", v)} />
              <ToggleRow title="Guests need their own ID check" checked={d.door.guestNeedsId} disabled={!d.door.guestsAllowed} onChange={(v) => setIn("door", "guestNeedsId", v)} />
              <ToggleRow title="Guests must arrive with their member" checked={d.door.guestMustArriveWithMember} disabled={!d.door.guestsAllowed} onChange={(v) => setIn("door", "guestMustArriveWithMember", v)} />
            </ToggleRows>
          </Group>

          <Group title="Ways to check people in">
            <ToggleRows>
              <ToggleRow title="Scan the QR code" checked={d.door.entryQr} onChange={(v) => setIn("door", "entryQr", v)} />
              <ToggleRow title="Look up by phone number" checked={d.door.entryPhone} onChange={(v) => setIn("door", "entryPhone", v)} />
              <ToggleRow title="Register a walk-in at the door" checked={d.door.entryWalkin} onChange={(v) => setIn("door", "entryWalkin", v)} />
            </ToggleRows>
          </Group>

          <Group title="Timing">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Re-entry without a new check-in (minutes)" hint="0 = off.">
                <input type="number" min={0} max={240} className={FIELD} value={shown(d.door.reentryMinutes)} onChange={(e) => setIn("door", "reentryMinutes", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Show &quot;Renew soon&quot; (days before)">
                <input type="number" min={0} max={60} className={FIELD} value={shown(d.door.renewWarnDays)} onChange={(e) => setIn("door", "renewWarnDays", numOrNaN(e.target.value))} />
              </Field>
            </div>
          </Group>

          <Group title="Wording">
            <Field label="Refusal reasons" hint="One per line. Staff pick one when they refuse someone.">
              <textarea className={FIELD} rows={5} value={reasonsText} onChange={(e) => setReasonsText(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Check-in button">
                <input className={FIELD} maxLength={BUTTON_LABEL_MAX} value={d.door.checkInLabel} onChange={(e) => setIn("door", "checkInLabel", e.target.value)} />
              </Field>
              <Field label="Refuse button">
                <input className={FIELD} maxLength={BUTTON_LABEL_MAX} value={d.door.refuseLabel} onChange={(e) => setIn("door", "refuseLabel", e.target.value)} />
              </Field>
            </div>
          </Group>
        </>
      )}

      {section === "pass" && (
        <>
          <Group title="Tickets">
            <ToggleRows>
              <ToggleRow title="Member ID" description="The permanent ticket with a QR code." checked={d.pass.memberIdTicket} onChange={(v) => setIn("pass", "memberIdTicket", v)} />
              <ToggleRow title="Day pass" checked={d.pass.dayPassTicket} onChange={(v) => setIn("pass", "dayPassTicket", v)} />
              <ToggleRow title="Guest pass" checked={d.pass.guestPassTicket} onChange={(v) => setIn("pass", "guestPassTicket", v)} />
            </ToggleRows>
          </Group>

          <Group title="Look">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Layout">
                <select className={FIELD} value={d.pass.layout} onChange={(e) => setIn("pass", "layout", e.target.value as "classic" | "modern")}>
                  <option value="modern">Modern</option>
                  <option value="classic">Classic</option>
                </select>
              </Field>
              <Field label="Header">
                <select className={FIELD} value={d.pass.headerStyle} onChange={(e) => setIn("pass", "headerStyle", e.target.value as "gradient" | "solid" | "light")}>
                  <option value="gradient">Gradient</option>
                  <option value="solid">Solid</option>
                  <option value="light">Light</option>
                </select>
              </Field>
            </div>
            <ToggleRows>
              <ToggleRow title="Use my shop colour" checked={d.pass.brandColour === null} onChange={(v) => setIn("pass", "brandColour", v ? null : "#2f7d4f")} />
            </ToggleRows>
            {d.pass.brandColour !== null && (
              <Field label="Ticket colour">
                <input type="color" className="h-9 w-16 rounded-md border border-line-strong bg-card" value={d.pass.brandColour} onChange={(e) => setIn("pass", "brandColour", e.target.value)} />
              </Field>
            )}
            <Field label="Heading above the name">
              <input className={FIELD} maxLength={EYEBROW_MAX} value={d.pass.eyebrow} onChange={(e) => setIn("pass", "eyebrow", e.target.value)} />
            </Field>
            <Field label="Footer text">
              <input className={FIELD} maxLength={FOOTER_MAX} value={d.pass.footer} onChange={(e) => setIn("pass", "footer", e.target.value)} />
            </Field>
            <ToggleRows>
              <ToggleRow title="Show the plan name" checked={d.pass.showTier} onChange={(v) => setIn("pass", "showTier", v)} />
              <ToggleRow title="Show &quot;member since&quot;" checked={d.pass.showMemberSince} onChange={(v) => setIn("pass", "showMemberSince", v)} />
              <ToggleRow title="Show visit count" checked={d.pass.showVisits} onChange={(v) => setIn("pass", "showVisits", v)} />
            </ToggleRows>
          </Group>

          <Group title="Security">
            <Field label="QR code" hint="A refreshing code can't be reused from a screenshot.">
              <select className={FIELD} value={d.pass.qrMode} onChange={(e) => setIn("pass", "qrMode", e.target.value as "static" | "refresh")}>
                <option value="static">Same code every time</option>
                <option value="refresh">Refreshes each time it is opened</option>
              </select>
            </Field>
            <Field label="ID is checked">
              <select className={FIELD} value={d.pass.idVerification} onChange={(e) => setIn("pass", "idVerification", e.target.value as "in_person" | "pre_approval")}>
                <option value="in_person">In person at the door</option>
                <option value="pre_approval">Staff approve before the first visit</option>
              </select>
            </Field>
          </Group>

          <Group title="What members can do on WhatsApp">
            <ToggleRows>
              <ToggleRow title="Show my Member ID" checked={d.pass.waMyId} onChange={(v) => setIn("pass", "waMyId", v)} />
              <ToggleRow title="Renew membership" checked={d.pass.waRenew} onChange={(v) => setIn("pass", "waRenew", v)} />
              <ToggleRow title="Invite a guest" checked={d.pass.waInviteGuest} onChange={(v) => setIn("pass", "waInviteGuest", v)} />
              <ToggleRow title="Leave the lounge (ends their membership)" checked={d.pass.waLeave} onChange={(v) => setIn("pass", "waLeave", v)} />
            </ToggleRows>
          </Group>
        </>
      )}


      {section === "floor" && (
        <>
          <Group title="Sessions" hint="A session is one timed stay in a pod.">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Session length (minutes)">
                <input type="number" min={15} max={600} className={FIELD} value={shown(d.floor.defaultMinutes)} onChange={(e) => setIn("floor", "defaultMinutes", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Each extension adds (minutes)">
                <input type="number" min={5} max={240} className={FIELD} value={shown(d.floor.extendStepMinutes)} onChange={(e) => setIn("floor", "extendStepMinutes", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Extensions allowed" hint="0 = no extensions.">
                <input type="number" min={0} max={20} className={FIELD} value={shown(d.floor.maxExtensions)} onChange={(e) => setIn("floor", "maxExtensions", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Sessions per visit" hint="Per door check-in.">
                <input type="number" min={1} max={20} className={FIELD} value={shown(d.floor.maxSessionsPerVisit)} onChange={(e) => setIn("floor", "maxSessionsPerVisit", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Warn when minutes left" hint="0 = no warning.">
                <input type="number" min={0} max={120} className={FIELD} value={shown(d.floor.warnMinutes)} onChange={(e) => setIn("floor", "warnMinutes", numOrNaN(e.target.value))} />
              </Field>
              <Field label="Check on guests every (hours)" hint="0 = off. Staff get a prompt to offer water.">
                <input type="number" min={0} max={12} className={FIELD} value={shown(d.floor.timeCheckHours)} onChange={(e) => setIn("floor", "timeCheckHours", numOrNaN(e.target.value))} />
              </Field>
            </div>
          </Group>

          <Group title="Cleaning gate" hint="After a session the pod stays blocked until it has been sanitised.">
            <ToggleRows>
              <ToggleRow title="Pod must be sanitised before the next guest" checked={d.floor.requireSanitise} onChange={(v) => setIn("floor", "requireSanitise", v)} />
              <ToggleRow title="Every checklist item must be ticked" checked={d.floor.requireAllChecklistItems} disabled={!d.floor.requireSanitise} onChange={(v) => setIn("floor", "requireAllChecklistItems", v)} />
            </ToggleRows>
            <Field label="Cleaning checklist" hint="One item per line, up to 10.">
              <textarea className={FIELD} rows={5} value={checklistText} onChange={(e) => setChecklistText(e.target.value)} />
            </Field>
          </Group>

          <Group title="Pod pricing" hint="Charge for the time a pod is used. Each pod or zone has its own hourly rate (Floor, Set up). Hire items are billed either way.">
            <ToggleRows>
              <ToggleRow title="Charge for pod time" description="Off keeps pods free, as before." checked={d.floor.billPodTime} onChange={(v) => setIn("floor", "billPodTime", v)} />
            </ToggleRows>
            {d.floor.billPodTime && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Charge in blocks of" hint="Rounded up, e.g. 15 minutes.">
                    <select className={FIELD} value={d.floor.billingIncrementMinutes} onChange={(e) => setIn("floor", "billingIncrementMinutes", Number(e.target.value))}>
                      {BILLING_BLOCK_VALUES.map((v) => <option key={v} value={v}>{v === 60 ? "1 hour" : `${v} ${v === 1 ? "minute" : "minutes"}`}</option>)}
                    </select>
                  </Field>
                  <Field label="Overtime grace (minutes)" hint="Stay longer than this past the end and the time used is charged.">
                    <input type="number" min={0} max={60} className={FIELD} value={shown(d.floor.overtimeGraceMinutes)} onChange={(e) => setIn("floor", "overtimeGraceMinutes", numOrNaN(e.target.value))} />
                  </Field>
                </div>
                <Field label="When a session ends early">
                  <select className={FIELD} value={d.floor.billEarlyEnd} onChange={(e) => setIn("floor", "billEarlyEnd", e.target.value as "booked" | "used")}>
                    <option value="booked">Charge the booked time</option>
                    <option value="used">Charge only the time used</option>
                  </select>
                </Field>
                <ToggleRows>
                  <ToggleRow title="Higher rate in busy hours" description="The multiplier is fixed when a session starts, so a session that begins at 19:55 is not repriced at 20:00." checked={d.floor.peakEnabled} onChange={(v) => setIn("floor", "peakEnabled", v)} />
                </ToggleRows>
                {d.floor.peakEnabled && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-3">
                      {WEEKDAYS.map((day) => (
                        <label key={day} className="flex items-center gap-1.5 text-sm text-ink">
                          <input type="checkbox" checked={d.floor.peakDays.includes(day)} onChange={(e) => setIn("floor", "peakDays", e.target.checked ? WEEKDAYS.filter((w) => w === day || d.floor.peakDays.includes(w)) : d.floor.peakDays.filter((w) => w !== day))} />
                          {DAY_LABEL[day].slice(0, 3)}
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <Field label="From"><input type="time" className={FIELD} value={d.floor.peakFrom} onChange={(e) => setIn("floor", "peakFrom", e.target.value)} /></Field>
                      <Field label="Until" hint="Earlier than From means past midnight."><input type="time" className={FIELD} value={d.floor.peakTo} onChange={(e) => setIn("floor", "peakTo", e.target.value)} /></Field>
                      <Field label="Rate ×" hint="1.5 = rate plus half."><input type="number" min={1} max={5} step="0.05" className={FIELD} value={shown(d.floor.peakMultiplier)} onChange={(e) => setIn("floor", "peakMultiplier", numOrNaN(e.target.value))} /></Field>
                    </div>
                  </div>
                )}
              </>
            )}
          </Group>

          <Group title="Reminders" hint="A WhatsApp message to the member when their session is nearly over (at the warn time above). The message wording is under Wording and hours.">
            <ToggleRows>
              <ToggleRow
                title="Message members when time is nearly up"
                description="Members who messaged you in the last 24 hours get your own wording. Everyone else who opted in to WhatsApp gets the approved template below. Members can always type &quot;time left&quot; to ask."
                checked={d.floor.reminderEnabled}
                disabled={d.floor.warnMinutes === 0}
                onChange={(v) => setIn("floor", "reminderEnabled", v)}
              />
            </ToggleRows>
          </Group>

          <LoungeTemplateStatus keys={[LOUNGE_TEMPLATES.timeNearlyUp.key]} />

          <Group title="Closing for the night" hint="What staff go through before closing the lounge.">
            <ToggleRows>
              <ToggleRow title="Every closing item must be ticked" checked={d.floor.requireAllClosingItems} onChange={(v) => setIn("floor", "requireAllClosingItems", v)} />
            </ToggleRows>
            <Field label="Closing checklist" hint="One item per line, up to 10.">
              <textarea className={FIELD} rows={5} value={closingText} onChange={(e) => setClosingText(e.target.value)} />
            </Field>
            <Field label="Send the closing report to" hint="WhatsApp numbers, one per line, up to 3 (for example 072 123 4567). They get the night's takings and figures when the lounge closes. Leave empty to turn it off.">
              <textarea className={FIELD} rows={3} value={phonesText} onChange={(e) => setPhonesText(e.target.value)} />
            </Field>
            <LoungeTemplateStatus keys={[LOUNGE_TEMPLATES.closingReport.key]} />
          </Group>

          <Group title="Floor screen">
            <ToggleRows>
              <ToggleRow title="Show full names" description="Off shows initials only, handy if the screen faces guests." checked={d.floor.showNames} onChange={(v) => setIn("floor", "showNames", v)} />
            </ToggleRows>
            <Field label="Order pods by">
              <select className={FIELD} value={d.floor.sortBy} onChange={(e) => setIn("floor", "sortBy", e.target.value as "code" | "urgency")}>
                <option value="code">Pod code</option>
                <option value="urgency">Least time left first</option>
              </select>
            </Field>
          </Group>
        </>
      )}

      {section === "wording" && (
        <>
          <Group title="Names" hint="Rename things to match how your lounge talks.">
            <div className="grid grid-cols-2 gap-3">
              {(["member", "members", "pod", "zone"] as const).map((k) => (
                <Field key={k} label={k === "member" ? "One member" : k === "members" ? "Many members" : k === "pod" ? "A pod" : "A zone"}>
                  <input className={FIELD} maxLength={LABEL_MAX} value={d.labels[k]} onChange={(e) => setIn("labels", k, e.target.value)} />
                </Field>
              ))}
            </div>
          </Group>

          <Group title="Opening hours" hint="Used for the door and the member's WhatsApp replies.">
            <div className="divide-y divide-line rounded-lg border border-line bg-card px-4">
              {WEEKDAYS.map((day) => {
                const h = d.hours[day]
                return (
                  <div key={day} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-24 text-ink">{DAY_LABEL[day]}</span>
                    <label className="flex items-center gap-2 text-ink-muted">
                      <input
                        type="checkbox"
                        checked={h !== null}
                        onChange={(e) => setDraft((s) => ({ ...s, hours: { ...s.hours, [day]: e.target.checked ? { open: "18:00", close: "00:00" } : null } }))}
                      />
                      Open
                    </label>
                    {h && (
                      <>
                        <input type="time" className={`${FIELD} !w-28`} value={h.open} onChange={(e) => setDraft((s) => ({ ...s, hours: { ...s.hours, [day]: { open: e.target.value, close: h.close } } }))} />
                        <span className="text-ink-muted">to</span>
                        <input type="time" className={`${FIELD} !w-28`} value={h.close} onChange={(e) => setDraft((s) => ({ ...s, hours: { ...s.hours, [day]: { open: h.open, close: e.target.value } } }))} />
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </Group>

          <Group title="Messages" hint="Sent on WhatsApp. Keep them short and plain.">
            {(
              [
                ["welcome", "Welcome (asks for their name)"],
                ["pending", "Member ID ready, ID still to be checked"],
                ["approved", "Membership is now active"],
                ["renewalDue", "Membership ends soon"],
                ["expired", "Membership has ended"],
                ["timeNearlyUp", "Session nearly over (keep {minutes} in the text)"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <textarea className={FIELD} rows={3} maxLength={MESSAGE_MAX} value={d.messages[key]} onChange={(e) => setIn("messages", key, e.target.value)} />
              </Field>
            ))}
          </Group>
        </>
      )}
    </SidePanel>
  )
}
