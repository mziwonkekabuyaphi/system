// app/admin/settings/EventSettingsPanel.tsx
//
// Settings > Event settings. Moved here from the Events page's right-hand drawer (EventSettingsDrawer,
// now removed) so it sits with the other settings pages. It is listed in SettingsManager's nav and
// only appears while the `events` module is effective for the shop.
//
// Three cards, each saved on its own:
//   Sales rules -> how many tickets customers can buy on WhatsApp, and when selling stops
//   VVIP tables -> whether customers pick their own table on WhatsApp
//   Ticket      -> the WhatsApp ticket image (with a live preview of the unsaved values)
//   Scanner     -> which gate scanner staff use (Classic or Express) and how it behaves
//   Box Office  -> printing after a counter sale, and "admit at the door" (only while the Box Office add-on is on)
// Events have no public page, so the ticket image on WhatsApp is what customers see.
// Data and saving go through the same server actions as before (../events/event-settings-actions),
// which re-check events.manage and the module switch on every call.
"use client"

import type { EventExtraSettings } from "@/lib/services/event-extras"
import type { VvipExtraSettings } from "@/lib/services/vvip-extras"
import type { EventMessageSettings } from "@/lib/services/event-messages"
import { LayoutPicker } from "./LayoutPicker"
import { useEffect, useRef, useState, useTransition } from "react"

import { BRAND_SELECTED, BRAND_TEXT } from "@/components/admin/brand"
import type { BoxOfficeOutput, BoxOfficePrintMode, BoxOfficeSettings, EventSalesRules, EventScannerSettings, EventTicketHeaderStyle, EventTicketSettings, ScannerStyle, VvipPassSettings, VvipTableSettings } from "@/lib/services/event-settings"
import { ScannerDevicesPanel } from "./ScannerDevicesPanel"

import {
  getEventSettings,
  previewEventTicket,
  previewTablePass,
  updateBoxOfficeSettings,
  updateEventSalesRules,
  updateEventMessageSettings,
  updateVvipExtraSettings,
  updateEventExtraSettings,
  updateEventScannerSettings,
  updateEventTicketSettings,
  updateVvipPassSettings,
  updateVvipTableSettings,
  type EventSettingsConfig,
} from "../events/event-settings-actions"
import { CardSaveRow, ColorField, FieldRow, SettingsCard, SubSection, Toggle, ToggleRow, inputClass, secondaryButtonClass } from "./ui"

type Message = { ok: boolean; text: string } | null

const HEADER_STYLES: Array<{ value: EventTicketHeaderStyle; title: string; description: string }> = [
  { value: "gradient", title: "Gradient", description: "Header fades from your header colour into darker." },
  { value: "solid", title: "Solid", description: "Flat header in your header colour." },
  { value: "light", title: "Light", description: "White header with a coloured accent line." },
]

const FIELD_TOGGLES: Array<{ key: "showLogo" | "showPrice" | "showAddress" | "showReference" | "showPhone"; label: string; hint: string }> = [
  { key: "showLogo", label: "Logo", hint: "Your logo in the header (needs a PNG, JPEG or SVG logo)." },
  { key: "showPrice", label: "Price", hint: "The price of one ticket of this type." },
  { key: "showAddress", label: "Event location", hint: "The location you entered for the event." },
  { key: "showReference", label: "Ticket number", hint: "The number staff can use to look the ticket up." },
  { key: "showPhone", label: "Customer phone", hint: "The buyer's number. Off by default for privacy." },
]

export function EventSettingsPanel() {
  const [config, setConfig] = useState<EventSettingsConfig | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getEventSettings().then((res) => {
      if (cancelled) return
      if (res.success) setConfig(res.config)
      else setLoadError(res.error)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (loadError) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>
  if (!config) return <p className="text-sm text-ink-muted">Loading event settings…</p>

  return (
    <div className="space-y-4">
      <SalesRulesCard initial={config.rules} />
      <MessagesCard initial={config.messages} />
      <FeaturesCard initial={config.eventExtras} />
      <TableExtrasCard initial={config.vvipExtras} />
      <TablesCard initial={config.tables} />
      <TablePassCard config={config} />
      <TicketCard config={config} />
      <ScannerCard config={config} />
      <ScannerDevicesPanel />
      {config.boxOfficeEnabled && <BoxOfficeCard initial={config.boxOffice} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tables (the add-on: premium tables with a bar tab)
// ---------------------------------------------------------------------------

function TablesCard({ initial }: { initial: VvipTableSettings }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const word = (draft.tableName ?? "").trim() || "Table"

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateVvipTableSettings(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Tables"
      description="How customers book a table on WhatsApp. Tables and their prices are set up in the tables section of the admin."
      footer={
        <CardSaveRow
          dirty={dirty}
          isPending={isPending}
          onSave={save}
          onDiscard={() => {
            setDraft(saved)
            setMessage(null)
          }}
          message={message}
        />
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldRow label="Name for one" hint="What customers see, e.g. Table, Booth, Cabana.">
            <input
              className={inputClass}
              maxLength={20}
              placeholder="Table"
              value={draft.tableName ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, tableName: e.target.value || null }))}
            />
          </FieldRow>
          <FieldRow label="Name for several" hint="e.g. Tables, Booths, Cabanas.">
            <input
              className={inputClass}
              maxLength={20}
              placeholder="Tables"
              value={draft.tablesName ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, tablesName: e.target.value || null }))}
            />
          </FieldRow>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-canvas p-3">
          <div>
            <p className="text-sm font-medium text-ink">{draft.customersPickTable ? `Customers choose their ${word.toLowerCase()}` : `${word} is assigned automatically`}</p>
            <p className="text-xs text-ink-muted">
              {draft.customersPickTable
                ? `After picking a package the customer sees the free ones and taps the one they want. If it is taken while they pay by card, they get the next free one.`
                : `The customer is given the next free one of the package you set up, in the order you created them.`}
            </p>
          </div>
          <Toggle checked={draft.customersPickTable} disabled={isPending} onChange={(next) => setDraft((d) => ({ ...d, customersPickTable: next }))} />
        </div>
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Sales rules
// ---------------------------------------------------------------------------

const toNum = (v: string): number | null => (v.trim() === "" ? null : Number(v))

function SalesRulesCard({ initial }: { initial: EventSalesRules }) {
  const [saved, setSaved] = useState(initial)
  const [maxPerPurchase, setMaxPerPurchase] = useState(String(initial.maxPerPurchase))
  const [maxPerCustomer, setMaxPerCustomer] = useState(initial.maxPerCustomer == null ? "" : String(initial.maxPerCustomer))
  const [stopMinutes, setStopMinutes] = useState(String(initial.stopSalesMinutesBefore))
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)

  const draft: EventSalesRules = {
    maxPerPurchase: Number(maxPerPurchase),
    maxPerCustomer: toNum(maxPerCustomer),
    stopSalesMinutesBefore: Number(stopMinutes === "" ? 0 : stopMinutes),
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function discard() {
    setMaxPerPurchase(String(saved.maxPerPurchase))
    setMaxPerCustomer(saved.maxPerCustomer == null ? "" : String(saved.maxPerCustomer))
    setStopMinutes(String(saved.stopSalesMinutesBefore))
    setMessage(null)
  }

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateEventSalesRules(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Sales rules"
      description="Checked on every WhatsApp purchase, so they can't be bypassed from the chat. Box office sales aren't limited."
      footer={<CardSaveRow dirty={dirty} isPending={isPending} onSave={save} onDiscard={discard} message={message} />}
    >
      <div className="space-y-4">
        <FieldRow label="Tickets per purchase (1-10)" hint="The most a customer can buy in one go.">
          <input type="number" min={1} max={10} className={inputClass} value={maxPerPurchase} onChange={(e) => setMaxPerPurchase(e.target.value)} />
        </FieldRow>
        <FieldRow
          label="Tickets per customer, per event (optional)"
          hint="Counts tickets the customer already holds for the event (cancelled and refunded ones don't count). Leave empty for no limit."
        >
          <input
            type="number"
            min={1}
            max={100}
            className={inputClass}
            placeholder="No limit"
            value={maxPerCustomer}
            onChange={(e) => setMaxPerCustomer(e.target.value)}
          />
        </FieldRow>
        <FieldRow
          label="Stop WhatsApp sales this many minutes before the event starts"
          hint="0 keeps selling until the event ends. For example 60 closes sales an hour before the start. Tickets can still be sold at the box office."
        >
          <input type="number" min={0} max={10080} className={inputClass} value={stopMinutes} onChange={(e) => setStopMinutes(e.target.value)} />
        </FieldRow>
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Reminders and notices
// ---------------------------------------------------------------------------

function MessagesCard({ initial }: { initial: EventMessageSettings }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateEventMessageSettings(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Reminders and notices"
      description="WhatsApp messages to people holding tickets or tables."
      footer={<CardSaveRow dirty={dirty} isPending={isPending} onSave={save} onDiscard={() => { setDraft(saved); setMessage(null) }} message={message} />}
    >
      <div className="space-y-4">
        <ToggleRow
          title="Day-before reminder"
          description="Sent once, the day before the event. Off by default."
          checked={draft.remindersEnabled}
          disabled={isPending}
          onChange={(v) => setDraft((d) => ({ ...d, remindersEnabled: v }))}
        />
        <FieldRow label="Reminder template name (optional)" hint="An approved WhatsApp template with {{1}} event, {{2}} date and time, {{3}} location. Without one, only people who messaged you in the last 24 hours receive it.">
          <input className={inputClass} value={draft.reminderTemplate ?? ""} placeholder="event_reminder" onChange={(e) => setDraft((d) => ({ ...d, reminderTemplate: e.target.value || null }))} />
        </FieldRow>
        <FieldRow label="Cancellation template name (optional)" hint="Template with {{1}} event, {{2}} date and time, {{3}} your business name. The same 24-hour rule applies without it.">
          <input className={inputClass} value={draft.cancelTemplate ?? ""} placeholder="event_cancelled" onChange={(e) => setDraft((d) => ({ ...d, cancelTemplate: e.target.value || null }))} />
        </FieldRow>
        <FieldRow label="Template language" hint="The code the template was approved in, e.g. en or en_US.">
          <input className={inputClass} value={draft.templateLanguage} onChange={(e) => setDraft((d) => ({ ...d, templateLanguage: e.target.value }))} />
        </FieldRow>
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Optional ticket features (reserved seating, attendee names)
// ---------------------------------------------------------------------------

function FeaturesCard({ initial }: { initial: EventExtraSettings }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateEventExtraSettings(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Seating and attendee names"
      description="For theatres, conferences and other events that need them. Off means your events work exactly as they do now. Once on, you choose per event."
      footer={<CardSaveRow dirty={dirty} isPending={isPending} onSave={save} onDiscard={() => { setDraft(saved); setMessage(null) }} message={message} />}
    >
      <div className="space-y-4">
        <ToggleRow
          title="Reserved seating"
          description="Lay out seat maps per event. Customers get a seat on WhatsApp: best available, or they choose their own seats."
          checked={draft.seatingEnabled}
          disabled={isPending}
          onChange={(v) => setDraft((d) => ({ ...d, seatingEnabled: v }))}
        />
        <ToggleRow
          title="Attendee names"
          description="Ask for the name of whoever will use each ticket, so you get an attendee list and see the name at the gate."
          checked={draft.attendeeNamesEnabled}
          disabled={isPending}
          onChange={(v) => setDraft((d) => ({ ...d, attendeeNamesEnabled: v }))}
        />
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Guest passes and table deposits
// ---------------------------------------------------------------------------

function TableExtrasCard({ initial }: { initial: VvipExtraSettings }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateVvipExtraSettings(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Guest passes and deposits"
      description="Two optional extras for VIP tables. Both are off until you switch them on."
      footer={<CardSaveRow dirty={dirty} isPending={isPending} onSave={save} onDiscard={() => { setDraft(saved); setMessage(null) }} message={message} />}
    >
      <div className="space-y-4">
        <ToggleRow
          title="Guest passes"
          description="The host can ask for one QR pass per seat on WhatsApp (reply Guest passes) and forward them. Door staff scan each guest in, and you see who has arrived."
          checked={draft.guestPassesEnabled}
          disabled={isPending}
          onChange={(v) => setDraft((d) => ({ ...d, guestPassesEnabled: v }))}
        />
        <ToggleRow
          title="Table deposits"
          description="Customers pay part of the price now and the rest later. A deposit only applies while there is still time before the balance deadline; otherwise they pay in full."
          checked={draft.depositsEnabled}
          disabled={isPending}
          onChange={(v) => setDraft((d) => ({ ...d, depositsEnabled: v }))}
        />
        {draft.depositsEnabled && (
          <>
            <FieldRow label="Deposit (% of the table price)" hint="5 to 95.">
              <input type="number" min={5} max={95} className={inputClass} value={draft.depositPercent} onChange={(e) => setDraft((d) => ({ ...d, depositPercent: Number(e.target.value) }))} />
            </FieldRow>
            <FieldRow label="The balance is paid" hint="Staff can always take it at the door. Nobody is seated, and no tab spent, while a balance is owed.">
              <select className={inputClass} value={draft.balanceMode} onChange={(e) => setDraft((d) => ({ ...d, balanceMode: e.target.value as VvipExtraSettings["balanceMode"] }))}>
                <option value="deadline">By a deadline before the event</option>
                <option value="door">At the venue</option>
              </select>
            </FieldRow>
            {draft.balanceMode === "deadline" && (
              <>
                <FieldRow label="Deadline (hours before the event)" hint="Tables still unpaid then go back on sale automatically, within about 5 minutes.">
                  <input type="number" min={1} max={720} className={inputClass} value={draft.balanceDueHours} onChange={(e) => setDraft((d) => ({ ...d, balanceDueHours: Number(e.target.value) }))} />
                </FieldRow>
                <ToggleRow
                  title="Keep the deposit when a table is released"
                  description="Off = the deposit is refunded (to the Passport, or recorded as a refund you pay by hand)."
                  checked={draft.forfeitDeposit}
                  disabled={isPending}
                  onChange={(v) => setDraft((d) => ({ ...d, forfeitDeposit: v }))}
                />
                <ToggleRow
                  title="WhatsApp balance reminders"
                  description="One message when the deadline is near and one if the table is released."
                  checked={draft.balanceReminders}
                  disabled={isPending}
                  onChange={(v) => setDraft((d) => ({ ...d, balanceReminders: v }))}
                />
                <FieldRow label="Balance reminder template (optional)" hint="An approved WhatsApp template with {{1}} event, {{2}} amount, {{3}} due date. Without one, only people who messaged you in the last 24 hours receive it.">
                  <input className={inputClass} value={draft.balanceTemplate ?? ""} placeholder="table_balance_due" onChange={(e) => setDraft((d) => ({ ...d, balanceTemplate: e.target.value || null }))} />
                </FieldRow>
              </>
            )}
          </>
        )}
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Table pass (QR code + branded image after a table is booked; its own settings and layout)
// ---------------------------------------------------------------------------

const PASS_FIELD_TOGGLES: Array<{ key: "showLogo" | "showPrice" | "showTab" | "showAddress" | "showReference" | "showPhone"; label: string; hint: string }> = [
  { key: "showLogo", label: "Logo", hint: "Your logo in the header." },
  { key: "showPrice", label: "Amount paid", hint: "What the customer paid." },
  { key: "showTab", label: "Bar tab", hint: "The bar tab that comes with the table." },
  { key: "showAddress", label: "Venue address", hint: "Where the event is." },
  { key: "showReference", label: "Reference", hint: "The booking reference, e.g. VIP-4K7Q2M." },
  { key: "showPhone", label: "Customer phone", hint: "Off by default." },
]

function TablePassCard({ config }: { config: EventSettingsConfig }) {
  const [form, setForm] = useState<VvipPassSettings>(config.pass)
  const [baseline, setBaseline] = useState<VvipPassSettings>(config.pass)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const previewSeq = useRef(0)
  const word = config.tables.tableName?.trim() || "Table"

  useEffect(() => {
    const seq = ++previewSeq.current
    const timer = setTimeout(async () => {
      setPreviewing(true)
      const res = await previewTablePass(form, { tableName: config.tables.tableName, tablesName: config.tables.tablesName })
      if (seq !== previewSeq.current) return
      setPreviewing(false)
      if (res.success) {
        setPreview(res.dataUri)
        setPreviewError(null)
      } else {
        setPreviewError(res.error)
      }
    }, 700)
    return () => clearTimeout(timer)
  }, [form, config.tables.tableName, config.tables.tablesName])

  const set = <K extends keyof VvipPassSettings>(key: K, value: VvipPassSettings[K]) => setForm((f) => ({ ...f, [key]: value }))
  const customColours = form.headerColor != null || form.accentColor != null
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateVvipPassSettings(form)
      if (res.success) {
        setBaseline(form)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title={`${word} pass`}
      description={`After a customer books a ${word.toLowerCase()} on WhatsApp they get the text confirmation, plus a QR code and/or a branded pass image. These settings are separate from the event ticket. Staff scan the QR in the buyers list.`}
      footer={
        <CardSaveRow
          dirty={dirty}
          isPending={isPending}
          onSave={save}
          onDiscard={() => {
            setForm(baseline)
            setMessage(null)
          }}
          message={message}
        />
      }
    >
      <div className="space-y-4">
        <div className="space-y-3 rounded-lg border border-line bg-canvas p-3">
          <p className="text-sm font-medium text-ink">What customers receive</p>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">{form.enabled ? "Pass image is on" : "Pass image is off"}</p>
              <p className="text-xs text-ink-muted">The branded pass with the {word.toLowerCase()}, event and QR code on it.</p>
            </div>
            <Toggle checked={form.enabled} disabled={isPending} onChange={(next) => setForm((f) => ({ ...f, enabled: next, sendQr: next ? f.sendQr : true }))} />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <div>
              <p className="text-sm font-medium text-ink">{form.sendQr ? "QR code is on" : "QR code is off"}</p>
              <p className="text-xs text-ink-muted">A separate plain QR code message. Turn it off to send the pass image only.</p>
            </div>
            <Toggle checked={form.sendQr} disabled={isPending} onChange={(next) => setForm((f) => ({ ...f, sendQr: next, enabled: next ? f.enabled : true }))} />
          </div>
          <p className="text-xs text-ink-muted">At least one stays on, so customers always get something to show.</p>
        </div>

        <div className={`grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] ${form.enabled ? "" : "opacity-60"}`}>
          <div className="space-y-4">
            <FieldRow label="Pass design" hint="Pick a design, then edit it below. The preview updates as you go.">
              <LayoutPicker kind="table" value={form.layout} onChange={(next) => set("layout", next)} />
            </FieldRow>

            <FieldRow label="Header style">
              <div className="grid gap-2 sm:grid-cols-3">
                {HEADER_STYLES.map((option) => {
                  const selected = form.headerStyle === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => set("headerStyle", option.value)}
                      aria-pressed={selected}
                      className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                        selected ? `${BRAND_SELECTED} bg-card` : "border-stone-300 bg-stone-50 hover:bg-stone-100"
                      }`}
                    >
                      <span className={`text-sm font-semibold ${selected ? BRAND_TEXT : "text-stone-800"}`}>{option.title}</span>
                      <span className="text-xs text-stone-500">{option.description}</span>
                    </button>
                  )
                })}
              </div>
            </FieldRow>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-stone-800">Custom pass colours</p>
                  <p className="text-sm text-stone-500">Off uses your brand colours from Branding.</p>
                </div>
                <Toggle
                  checked={customColours}
                  onChange={(next) => setForm((f) => ({ ...f, headerColor: next ? config.brandHeader : null, accentColor: next ? config.brandAccent : null }))}
                />
              </div>
              {customColours && (
                <div className="grid grid-cols-2 gap-3">
                  <ColorField label="Header" value={form.headerColor ?? config.brandHeader} onChange={(hex) => set("headerColor", hex)} />
                  <ColorField label="Accent" value={form.accentColor ?? config.brandAccent} onChange={(hex) => set("accentColor", hex)} />
                </div>
              )}
            </div>

            <FieldRow label="Pass label">
              <input className={inputClass} maxLength={40} placeholder={`${word} Confirmed`} value={form.eyebrow ?? ""} onChange={(e) => set("eyebrow", e.target.value || null)} />
            </FieldRow>
            <FieldRow label="Footer message" hint="Shown under the QR code.">
              <input className={inputClass} maxLength={120} placeholder="Show this QR code at the venue" value={form.footerText ?? ""} onChange={(e) => set("footerText", e.target.value || null)} />
            </FieldRow>

            <div className="space-y-2">
              <p className="text-sm font-medium text-stone-800">What the pass shows</p>
              {PASS_FIELD_TOGGLES.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-stone-800">{f.label}</p>
                    <p className="text-xs text-stone-500">{f.hint}</p>
                  </div>
                  <Toggle checked={form[f.key]} onChange={(next) => set(f.key, next)} />
                </div>
              ))}
              <p className="text-xs text-stone-400">The {word.toLowerCase()} label, package, event, date, time, guest name and QR code are always shown.</p>
            </div>
          </div>

          <div className="max-w-[280px] space-y-2 lg:sticky lg:top-4 lg:self-start">
            <p className="text-sm font-medium text-stone-800">Preview</p>
            <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- generated data URI
                <img src={preview} alt="Table pass preview" className="w-full" />
              ) : (
                <span className="px-3 text-center text-xs text-stone-400">{previewing ? "Rendering…" : "Preview appears here"}</span>
              )}
            </div>
            {previewing && preview && <p className="text-xs text-stone-400">Updating…</p>}
            {previewError && <p className="text-xs text-red-600">{previewError}</p>}
            <p className="text-xs text-stone-400">Sample booking. Shows your saved logo and name. Save the names above to see them here.</p>
          </div>
        </div>
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Ticket (live preview)
// ---------------------------------------------------------------------------

function TicketCard({ config }: { config: EventSettingsConfig }) {
  const [form, setForm] = useState<EventTicketSettings>(config.ticket)
  const [baseline, setBaseline] = useState<EventTicketSettings>(config.ticket)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)

  const [preview, setPreview] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const previewSeq = useRef(0)

  // Debounced live preview with the UNSAVED values.
  useEffect(() => {
    const seq = ++previewSeq.current
    const timer = setTimeout(async () => {
      setPreviewing(true)
      const res = await previewEventTicket(form)
      if (seq !== previewSeq.current) return
      setPreviewing(false)
      if (res.success) {
        setPreview(res.dataUri)
        setPreviewError(null)
      } else {
        setPreviewError(res.error)
      }
    }, 700)
    return () => clearTimeout(timer)
  }, [form])

  const set = <K extends keyof EventTicketSettings>(key: K, value: EventTicketSettings[K]) => setForm((f) => ({ ...f, [key]: value }))
  const customColours = form.headerColor != null || form.accentColor != null
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateEventTicketSettings(form)
      if (res.success) {
        setBaseline(form)
        setMessage({ ok: true, text: "Saved." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Event ticket"
      description="After a customer buys on WhatsApp they get the text confirmation, plus a plain QR code and/or a branded ticket image. You choose which."
      footer={
        <CardSaveRow
          dirty={dirty}
          isPending={isPending}
          onSave={save}
          onDiscard={() => {
            setForm(baseline)
            setMessage(null)
          }}
          message={message}
        />
      }
    >
      <div className="space-y-4">
        <div className="space-y-3 rounded-lg border border-line bg-canvas p-3">
          <p className="text-sm font-medium text-ink">What customers receive</p>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">{form.enabled ? "Ticket image is on" : "Ticket image is off"}</p>
              <p className="text-xs text-ink-muted">The branded ticket image. It has the QR code on it, so it works at the gate by itself.</p>
            </div>
            <Toggle
              checked={form.enabled}
              disabled={isPending}
              // Never let both be off: turning one off while the other is off switches the other back on.
              onChange={(next) => setForm((f) => ({ ...f, enabled: next, sendQr: next ? f.sendQr : true }))}
            />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <div>
              <p className="text-sm font-medium text-ink">{form.sendQr ? "QR code is on" : "QR code is off"}</p>
              <p className="text-xs text-ink-muted">A separate plain QR code message for each ticket. Turn it off to send the ticket image only.</p>
            </div>
            <Toggle
              checked={form.sendQr}
              disabled={isPending}
              onChange={(next) => setForm((f) => ({ ...f, sendQr: next, enabled: next ? f.enabled : true }))}
            />
          </div>
          <p className="text-xs text-ink-muted">At least one stays on, so customers always get something to scan.</p>
        </div>

        <div className={`grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] ${form.enabled ? "" : "opacity-60"}`}>
          <div className="space-y-4">
            <FieldRow label="Ticket design" hint="Pick a design, then edit it below. The preview updates as you go.">
              <LayoutPicker kind="event" value={form.layout} onChange={(next) => set("layout", next)} />
            </FieldRow>

            <FieldRow label="Header style">
              <div className="grid gap-2 sm:grid-cols-3">
                {HEADER_STYLES.map((option) => {
                  const selected = form.headerStyle === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => set("headerStyle", option.value)}
                      aria-pressed={selected}
                      className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                        selected ? `${BRAND_SELECTED} bg-card` : "border-stone-300 bg-stone-50 hover:bg-stone-100"
                      }`}
                    >
                      <span className={`text-sm font-semibold ${selected ? BRAND_TEXT : "text-stone-800"}`}>{option.title}</span>
                      <span className="text-xs text-stone-500">{option.description}</span>
                    </button>
                  )
                })}
              </div>
            </FieldRow>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-stone-800">Custom ticket colours</p>
                  <p className="text-sm text-stone-500">Off uses your brand colours from Branding.</p>
                </div>
                <Toggle
                  checked={customColours}
                  onChange={(next) =>
                    setForm((f) => ({ ...f, headerColor: next ? config.brandHeader : null, accentColor: next ? config.brandAccent : null }))
                  }
                />
              </div>
              {customColours && (
                <div className="grid grid-cols-2 gap-3">
                  <ColorField label="Header" value={form.headerColor ?? config.brandHeader} onChange={(hex) => set("headerColor", hex)} />
                  <ColorField label="Accent" value={form.accentColor ?? config.brandAccent} onChange={(hex) => set("accentColor", hex)} />
                </div>
              )}
            </div>

            <FieldRow label="Ticket label">
              <input
                className={inputClass}
                maxLength={40}
                placeholder="Ticket Confirmed"
                value={form.eyebrow ?? ""}
                onChange={(e) => set("eyebrow", e.target.value || null)}
              />
            </FieldRow>

            <FieldRow label="Footer message" hint="Shown under the QR code.">
              <input
                className={inputClass}
                maxLength={120}
                placeholder="Show this QR code at the gate"
                value={form.footerText ?? ""}
                onChange={(e) => set("footerText", e.target.value || null)}
              />
            </FieldRow>

            <div className="space-y-2">
              <p className="text-sm font-medium text-stone-800">What the ticket shows</p>
              {FIELD_TOGGLES.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-stone-800">{f.label}</p>
                    <p className="text-xs text-stone-500">{f.hint}</p>
                  </div>
                  <Toggle checked={form[f.key]} onChange={(next) => set(f.key, next)} />
                </div>
              ))}
              <p className="text-xs text-stone-400">The event name, date, time, ticket type, buyer name and QR code are always shown. The QR code is the entry pass.</p>
            </div>
          </div>

          <div className="max-w-[280px] space-y-2 lg:sticky lg:top-4 lg:self-start">
            <p className="text-sm font-medium text-stone-800">Preview</p>
            <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- generated data URI
                <img src={preview} alt="Event ticket preview" className="w-full" />
              ) : (
                <span className="px-3 text-center text-xs text-stone-400">{previewing ? "Rendering…" : "Preview appears here"}</span>
              )}
            </div>
            {previewing && preview && <p className="text-xs text-stone-400">Updating…</p>}
            {previewError && <p className="text-xs text-red-600">{previewError}</p>}
            <p className="text-xs text-stone-400">Sample event. Shows your saved logo and name.</p>
          </div>
        </div>
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Scanner (which gate scanner staff use, and how it behaves)
// ---------------------------------------------------------------------------

const SCANNER_CHOICES: Array<{ value: ScannerStyle; title: string; tag: string; description: string; points: string[] }> = [
  {
    value: "classic",
    title: "Classic",
    tag: "Dashboard",
    description: "The scanner you have today: event and gate at the top, live numbers, then a big Scan Ticket button that opens the camera.",
    points: ["Numbers and live feed on one page", "Result card with a countdown", "Camera opens when staff tap Scan Ticket"],
  },
  {
    value: "express",
    title: "Express",
    tag: "Built for queues",
    description: "Camera first. Staff open the link and are already scanning. The camera stays on between tickets, so the next guest is one point away.",
    points: ["Camera already open, no extra tap", "Faster reading on phones that support it", "Next ticket takes over from a green result"],
  },
]

const OPENS_CHOICES = [0, 30, 60, 120, 180, 360, 720]
const SUCCESS_CHOICES = [600, 1000, 1200, 2000, 3000]
const REFUSAL_CHOICES = [0, 3000, 5000, 8000]

const opensText = (m: number) => (m === 0 ? "When the event starts" : m < 60 ? `${m} minutes before` : `${m / 60} hour${m === 60 ? "" : "s"} before`)
const secs = (ms: number) => `${ms / 1000} second${ms === 1000 ? "" : "s"}`

/** A small drawing of each scanner so the choice is visible, not just described. */
function ScannerWire({ style, active }: { style: ScannerStyle; active: boolean }) {
  const strong = active ? "bg-stone-700" : "bg-stone-400"
  const soft = "bg-stone-200"
  if (style === "classic") {
    return (
      <div className="flex h-28 w-[4.25rem] shrink-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-stone-100">
        <div className={`h-5 rounded-b-md ${strong}`} />
        <div className="flex flex-1 flex-col gap-1 p-1.5">
          <div className={`h-3 rounded ${soft}`} />
          <div className="grid grid-cols-3 gap-0.5">
            <div className="h-3 rounded-sm bg-white" />
            <div className="h-3 rounded-sm bg-white" />
            <div className="h-3 rounded-sm bg-white" />
          </div>
          <div className={`h-5 rounded-md ${strong}`} />
          <div className="h-1.5 rounded bg-white" />
          <div className="h-1.5 rounded bg-white" />
        </div>
      </div>
    )
  }
  return (
    <div className="relative flex h-28 w-[4.25rem] shrink-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-stone-800">
      <div className="flex gap-1 p-1.5">
        <div className={`h-3 flex-1 rounded-full ${active ? "bg-stone-500" : "bg-stone-600"}`} />
        <div className="h-3 w-3 rounded-full bg-emerald-400" />
      </div>
      <div className="mx-auto mt-3 h-10 w-10 rounded-md border-2 border-dashed border-white/70" />
      <div className="mt-auto flex items-center justify-center gap-1 pb-1.5">
        <div className="h-3 w-3 rounded-full bg-white/30" />
        <div className="h-3 w-7 rounded-full bg-white" />
        <div className="h-3 w-3 rounded-full bg-white/30" />
      </div>
      <div className="h-3.5 bg-black" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Box Office (the counter-sales till)
// ---------------------------------------------------------------------------

const PRINT_CHOICES: Array<{ value: BoxOfficePrintMode; title: string; description: string }> = [
  { value: "auto", title: "Print automatically", description: "Tickets print as soon as the sale goes through." },
  { value: "ask", title: "Ask me", description: "After a sale the cashier sees a Print button and taps it when a printout is wanted." },
  { value: "off", title: "Don't print", description: "No Print button after a sale. Use this if customers only need the QR code on their phone. Reprint in Recent sales stays available." },
]

const OUTPUT_CHOICES: Array<{ value: BoxOfficeOutput; title: string; description: string }> = [
  { value: "tickets", title: "Tickets", description: "A QR ticket on the receipt printer, as today." },
  { value: "wristbands", title: "Wristbands", description: "One wristband per person on your wristband printer (for example a Zebra ZD510). They are already admitted, so there is no QR to scan." },
]

function BoxOfficeCard({ initial }: { initial: BoxOfficeSettings }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateBoxOfficeSettings(draft)
      if (res.success) {
        setSaved(draft)
        setMessage({ ok: true, text: "Saved. The till picks it up the next time it is opened or refreshed." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Box Office"
      description="How the till behaves after a counter sale. Cashiers can't change these while selling."
      footer={
        <CardSaveRow
          dirty={dirty}
          isPending={isPending}
          onSave={save}
          onDiscard={() => {
            setDraft(saved)
            setMessage(null)
          }}
          message={message}
        />
      }
    >
      <div className="space-y-4">
        <SubSection title={draft.output === "wristbands" ? "Print wristbands after a sale" : "Print tickets after a sale"}>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Print after a sale">
            {PRINT_CHOICES.map((c) => {
              const selected = draft.printMode === c.value
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setDraft((d) => ({ ...d, printMode: c.value }))}
                  className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${selected ? `${BRAND_SELECTED} bg-card` : "border-stone-300 bg-stone-50 hover:bg-stone-100"}`}
                >
                  <span className={`text-sm font-semibold ${selected ? BRAND_TEXT : "text-stone-800"}`}>{c.title}</span>
                  <span className="text-xs text-stone-500">{c.description}</span>
                </button>
              )
            })}
          </div>
        </SubSection>
        <ToggleRow
          title="Admit at the door now"
          description="Marks the tickets as already inside when they are sold. Turn off to hand them over for later."
          checked={draft.admitAtDoor}
          onChange={(v) => setDraft((d) => ({ ...d, admitAtDoor: v, output: v ? d.output : "tickets" }))}
        />
        {draft.admitAtDoor && (
          <SubSection title="What to print" hint="Wristbands replace tickets: the till prints one or the other, never both.">
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="What to print">
              {OUTPUT_CHOICES.map((c) => {
                const selected = draft.output === c.value
                return (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDraft((d) => ({ ...d, output: c.value }))}
                    className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${selected ? `${BRAND_SELECTED} bg-card` : "border-stone-300 bg-stone-50 hover:bg-stone-100"}`}
                  >
                    <span className={`text-sm font-semibold ${selected ? BRAND_TEXT : "text-stone-800"}`}>{c.title}</span>
                    <span className="text-xs text-stone-500">{c.description}</span>
                  </button>
                )
              })}
            </div>
          </SubSection>
        )}
      </div>
    </SettingsCard>
  )
}

function ScannerCard({ config }: { config: EventSettingsConfig }) {
  const [saved, setSaved] = useState<EventScannerSettings>(config.scanner)
  const [form, setForm] = useState<EventScannerSettings>(config.scanner)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<Message>(null)
  const [copied, setCopied] = useState(false)
  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const set = <K extends keyof EventScannerSettings>(key: K, value: EventScannerSettings[K]) => setForm((f) => ({ ...f, [key]: value }))
  const express = form.style === "express"
  const path = config.scannerSlug ? `/scan/${config.scannerSlug}` : null

  function link() {
    return path ? `${window.location.origin}${path}` : ""
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link())
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard blocked: the link is shown below */
    }
  }

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await updateEventScannerSettings(form)
      if (res.success) {
        setSaved(form)
        setMessage({ ok: true, text: "Saved. Staff get it the next time they open or refresh the scanner." })
      } else {
        setMessage({ ok: false, text: res.error })
      }
    })
  }

  return (
    <SettingsCard
      title="Gate scanner"
      description="The scanner your staff open on their phones at the entrance. Pick the one that suits your door. Both check tickets the same way, so counts and refusals always agree."
      footer={
        <CardSaveRow
          dirty={dirty}
          isPending={isPending}
          onSave={save}
          onDiscard={() => {
            setForm(saved)
            setMessage(null)
          }}
          message={message}
        />
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {SCANNER_CHOICES.map((c) => {
          const selected = form.style === c.value
          return (
            <button
              key={c.value}
              type="button"
              aria-pressed={selected}
              onClick={() => set("style", c.value)}
              className={`flex gap-3 rounded-xl border p-3 text-left transition-colors ${selected ? `${BRAND_SELECTED} bg-card` : "border-stone-300 bg-stone-50 hover:bg-stone-100"}`}
            >
              <ScannerWire style={c.value} active={selected} />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex items-center gap-2">
                  <span className={`text-sm font-semibold ${selected ? BRAND_TEXT : "text-stone-800"}`}>{c.title}</span>
                  <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-semibold text-stone-600">{c.tag}</span>
                </span>
                <span className="text-xs text-stone-500">{c.description}</span>
                <span className="mt-1 space-y-0.5 text-xs text-stone-600">
                  {c.points.map((p) => (
                    <span key={p} className="block">
                      • {p}
                    </span>
                  ))}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <SubSection title="Scanner link" hint="Open it on a phone at the gate, or use Add to Home Screen. Unless you turn on “Only paired phones can scan” below, anyone with the link can scan for your venue.">
        {path ? (
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-3 py-2 text-xs text-ink">{path}</code>
            <button type="button" className={secondaryButtonClass} onClick={() => void copy()}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <a className={secondaryButtonClass} href={path} target="_blank" rel="noreferrer">
              Open scanner
            </a>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Your scanner link isn't available yet.</p>
        )}
      </SubSection>

      <SubSection title="Gate" hint="Applies to both scanners.">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldRow label="Gate opens" hint="How early staff can start checking people in.">
            <select className={inputClass} value={form.gateOpensMinutes} onChange={(e) => set("gateOpensMinutes", Number(e.target.value))}>
              {(OPENS_CHOICES.includes(form.gateOpensMinutes) ? OPENS_CHOICES : [...OPENS_CHOICES, form.gateOpensMinutes].sort((a, b) => a - b)).map((m) => (
                <option key={m} value={m}>
                  {opensText(m)}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Default gate name" hint="Pre-filled on a phone that hasn't chosen one.">
            <input className={inputClass} maxLength={40} placeholder="Main Gate" value={form.defaultGate ?? ""} onChange={(e) => set("defaultGate", e.target.value || null)} />
          </FieldRow>
        </div>
        <ToggleRow title="Manual entry" description="Staff can type a ticket number, phone number or email when a QR code won't scan." checked={form.allowManual} onChange={(v) => set("allowManual", v)} />
        <ToggleRow title="Scan anyway" description="Staff can override the gate window for an event that hasn't opened or has finished." checked={form.allowScanAnyway} onChange={(v) => set("allowScanAnyway", v)} />
        <ToggleRow title="Sound" description="A tone for granted and refused." checked={form.sound} onChange={(v) => set("sound", v)} />
        <ToggleRow title="Vibration" description="A buzz on every result." checked={form.vibrate} onChange={(v) => set("vibrate", v)} />
      </SubSection>

      <SubSection title="Express options" hint={express ? "Only used by the Express scanner." : "Choose Express above to use these. They are saved either way."}>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldRow label="Granted stays up for" hint="Then the camera is ready again. A new ticket skips the wait.">
            <select className={inputClass} value={form.successMs} onChange={(e) => set("successMs", Number(e.target.value))}>
              {(SUCCESS_CHOICES.includes(form.successMs) ? SUCCESS_CHOICES : [...SUCCESS_CHOICES, form.successMs].sort((a, b) => a - b)).map((ms) => (
                <option key={ms} value={ms}>
                  {secs(ms)}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Refusals stay up for" hint="Until tapped is safest: a refusal is never missed.">
            <select className={inputClass} value={form.refusalMs} onChange={(e) => set("refusalMs", Number(e.target.value))}>
              {(REFUSAL_CHOICES.includes(form.refusalMs) ? REFUSAL_CHOICES : [...REFUSAL_CHOICES, form.refusalMs].sort((a, b) => a - b)).map((ms) => (
                <option key={ms} value={ms}>
                  {ms === 0 ? "Until tapped" : secs(ms)}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Camera">
            <select className={inputClass} value={form.camera} onChange={(e) => set("camera", e.target.value === "front" ? "front" : "back")}>
              <option value="back">Back camera</option>
              <option value="front">Front camera (tablet on a stand)</option>
            </select>
          </FieldRow>
        </div>
        <ToggleRow title="Live counts" description="Checked in, sold and refused over the camera." checked={form.showCounts} onChange={(v) => set("showCounts", v)} />
        <ToggleRow title="Activity tab" description="The live list of recent scans, with the last scan under the camera." checked={form.showFeed} onChange={(v) => set("showFeed", v)} />
        <ToggleRow title="Show guest name" description="Put the guest's name on the result. Turn off if you'd rather not show names at the gate." checked={form.showHolder} onChange={(v) => set("showHolder", v)} />
      </SubSection>
    </SettingsCard>
  )
}
