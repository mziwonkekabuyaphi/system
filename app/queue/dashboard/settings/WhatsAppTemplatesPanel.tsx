// app/admin/settings/WhatsAppTemplatesPanel.tsx
"use client"

// COPY of app/admin/settings/WhatsAppTemplatesPanel.tsx for the public demo: same screen, stand-in actions.

import { useEffect, useState, useTransition } from "react"

import { loadWhatsAppTemplates, saveWhatsAppTemplateBody, seedWhatsAppTemplates, setWhatsAppTemplateEnabled, submitWhatsAppTemplate, syncWhatsAppTemplateStatuses } from "./demoActions"
import type { WhatsAppTemplateDto, WhatsAppTemplateStatus } from "@/app/admin/whatsapp-template-actions"
import { SettingsSwitch } from "@/components/admin/SettingsSwitch"
import { SettingsCard, inputClass, primaryButtonClass, secondaryButtonClass } from "@/app/admin/settings/ui"
import { WhatsAppConnectionPanel } from "./WhatsAppConnectionPanel"

// ---------------------------------------------------------------------------
// WhatsApp message templates — what customers get when they have NOT messaged
// you in the last 24 hours (e.g. kiosk customers). Meta must approve each one.
// Rendered on the "WhatsApp messages" settings page, under the existing panel.
// ---------------------------------------------------------------------------

const TEMPLATE_INFO: Record<string, { label: string; when: string }> = {
  queue_joined: { label: "Joined the queue", when: "Sent when someone joins the queue." },
  queue_almost_turn: { label: "Nearly their turn", when: "Sent once, when they reach the “notify before turn” position in Queue rules." },
  queue_called: { label: "It's their turn", when: "Sent when you call them from the queue." },
  waitlist_slot_open: {
    label: "A time opened up (waitlist)",
    when: "Sent when a booked time is freed up and this customer is next on the waitlist for that day.",
  },
  // Staff notifications (sent to staff who ticked "Send WhatsApp notifications").
  staff_whatsapp_verify: {
    label: "Confirm their number",
    when: "Sent when you press “Send verification message” on a staff member. They reply YES to confirm.",
  },
  staff_rota_published: { label: "Shifts published", when: "Sent when you publish a rota that has shifts for them." },
  staff_shift_changed: {
    label: "Shifts changed",
    when: "Sent when their shifts are added, moved or removed. Several edits within about 10 minutes become one message.",
  },
  staff_swap_request: { label: "Shift swap asked", when: "Sent to the colleague who is asked to swap or cover a shift." },
  staff_swap_update: { label: "Shift swap decided", when: "Sent when a swap is approved or declined." },
  lounge_time_nearly_up: {
    label: "Lounge: session nearly over",
    when: "Sent to a member shortly before their pod time ends, when they haven't messaged you in the last 24 hours.",
  },
  lounge_closing_report: {
    label: "Lounge: closing report",
    when: "Sent to the numbers you list under Lounge > Floor rules when the lounge closes for the night.",
  },
  staff_payslip_paid: {
    label: "Pay processed",
    when: "Sent when their pay is marked as paid. It doesn't include the payslip itself; they're told to ask their manager.",
  },
}

// Which module(s) each template belongs to: it is listed when ANY of them is effective for the shop
// (module state from the database, see lib/tenant/effective-modules.ts). Staff is the base of every
// module, so the staff number check shows for any shop that has staff. A key not listed here is always shown.
const ANY_STAFF = ["staff", "booking", "queue", "shisha", "shifts", "payroll"]
const TEMPLATE_MODULES: Record<string, string[]> = {
  booking_confirmation: ["booking"],
  booking_reminder: ["booking"],
  waitlist_slot_open: ["booking"],
  queue_joined: ["queue"],
  queue_almost_turn: ["queue"],
  queue_called: ["queue"],
  staff_whatsapp_verify: ANY_STAFF,
  staff_rota_published: ["shifts"],
  staff_shift_changed: ["shifts"],
  staff_swap_request: ["shifts"],
  staff_swap_update: ["shifts"],
  staff_payslip_paid: ["payroll"],
  lounge_time_nearly_up: ["lounge"],
  lounge_closing_report: ["lounge"],
}

const VARIABLE_LABELS: Record<string, string> = {
  customer_name: "customer's first name",
  business_name: "your business name",
  service_name: "service",
  ticket: "ticket number",
  people_ahead: "people ahead",
  wait_minutes: "estimated wait (minutes)",
  booking_date: "the day they're waiting for",
  staff_name: "staff member's first name",
  period: "pay or rota period",
  shift_count: "number of shifts",
  requester_name: "who asked for the swap",
  shift_date: "shift date",
  shift_time: "shift time",
  outcome: "approved or declined",
  member_name: "member's first name",
  minutes: "minutes left",
  owner_name: "who the report is for",
  takings: "the night's takings",
  sessions: "number of sessions",
  unpaid_count: "unpaid bills",
}

const STATUS_STYLE: Record<WhatsAppTemplateStatus, { label: string; className: string }> = {
  draft: { label: "Not submitted", className: "bg-stone-100 text-stone-600" },
  pending: { label: "In review at Meta", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
  paused: { label: "Paused by Meta", className: "bg-red-100 text-red-800" },
  disabled: { label: "Disabled", className: "bg-stone-200 text-stone-600" },
}

function preview(t: WhatsAppTemplateDto, body: string): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => t.exampleValues[Number(n) - 1] ?? "…")
}

export function WhatsAppTemplatesPanel({ modules }: { modules?: Record<string, boolean> } = {}) {
  const [templates, setTemplates] = useState<WhatsAppTemplateDto[] | null>(null)
  const [connected, setConnected] = useState(true)
  const [bodies, setBodies] = useState<Record<string, string>>({})
  const [messages, setMessages] = useState<Record<string, { text: string; ok: boolean }>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function applyTemplates(list: WhatsAppTemplateDto[]) {
    setTemplates(list)
    setBodies(Object.fromEntries(list.map((t) => [t.key, t.body])))
  }

  async function load() {
    const result = await loadWhatsAppTemplates()
    if (!result.success) return setLoadError(result.error)
    setConnected(result.connected)
    applyTemplates(result.templates)
  }

  useEffect(() => {
    void load()
  }, [])

  function note(key: string, text: string, ok: boolean) {
    setMessages((m) => ({ ...m, [key]: { text, ok } }))
  }

  function setUp() {
    startTransition(async () => {
      const result = await seedWhatsAppTemplates()
      if (!result.success) return setLoadError(result.error)
      await load()
    })
  }

  function refresh() {
    setBusyKey("*")
    startTransition(async () => {
      const result = await syncWhatsAppTemplateStatuses()
      setBusyKey(null)
      if (!result.success) return setLoadError(result.error)
      setLoadError(null)
      setTemplates(result.templates)
    })
  }

  function save(t: WhatsAppTemplateDto) {
    setBusyKey(t.key)
    startTransition(async () => {
      const result = await saveWhatsAppTemplateBody(t.key, bodies[t.key] ?? t.body)
      setBusyKey(null)
      if (!result.success) return note(t.key, result.error, false)
      setTemplates((list) => list?.map((x) => (x.key === t.key ? result.template : x)) ?? null)
      note(t.key, "Saved. Submit it to Meta when you're happy with the wording.", true)
    })
  }

  function toggleEnabled(t: WhatsAppTemplateDto) {
    const next = !t.enabled
    setBusyKey(t.key)
    startTransition(async () => {
      const result = await setWhatsAppTemplateEnabled(t.key, next)
      setBusyKey(null)
      if (!result.success) return note(t.key, result.error, false)
      setTemplates((list) => list?.map((x) => (x.key === t.key ? { ...x, enabled: next } : x)) ?? null)
      note(t.key, next ? "Turned on." : "Turned off. Customers won't get this message.", true)
    })
  }

  function submit(t: WhatsAppTemplateDto) {
    setBusyKey(t.key)
    startTransition(async () => {
      // Save any unsaved edits first so Meta gets exactly what's on screen.
      if ((bodies[t.key] ?? t.body) !== t.body) {
        const saved = await saveWhatsAppTemplateBody(t.key, bodies[t.key])
        if (!saved.success) {
          setBusyKey(null)
          return note(t.key, saved.error, false)
        }
      }
      const result = await submitWhatsAppTemplate(t.key)
      setBusyKey(null)
      if (!result.success) return note(t.key, result.error, false)
      setTemplates((list) => list?.map((x) => (x.key === t.key ? result.template : x)) ?? null)
      note(t.key, "Sent to Meta. Reviews usually take a few minutes.", true)
    })
  }

  function renderTemplate(t: WhatsAppTemplateDto) {
    const info = TEMPLATE_INFO[t.key] ?? { label: t.key, when: "" }
    const style = STATUS_STYLE[t.status]
    const body = bodies[t.key] ?? t.body
    const dirty = body !== t.body
    const locked = t.status === "pending"
    const msg = messages[t.key]
    const busy = busyKey === t.key
    return (
      <div key={t.key} className={`space-y-2 rounded-xl border border-stone-200 p-4 ${t.enabled ? "" : "bg-stone-50"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-medium text-stone-900">{info.label}</p>
            <p className="text-xs text-stone-500">{info.when}</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${style.className}`}>{style.label}</span>
            <SettingsSwitch
              checked={t.enabled}
              disabled={isPending}
              onChange={() => toggleEnabled(t)}
              label={`Send "${info.label}" message`}
            />
          </div>
        </div>

        {!t.enabled && (
          <p className="text-xs text-stone-500">
            Off: {t.key.startsWith("staff_") ? "staff" : "customers"} won&apos;t receive this message.
          </p>
        )}
        {t.enabled && t.key === "queue_called" && (
          <p className="text-xs text-stone-400">
            This is how customers learn it&apos;s their turn. Only turn it off if you tell them another way.
          </p>
        )}

        <textarea
          className={`${inputClass} min-h-[96px]`}
          value={body}
          disabled={locked}
          maxLength={1024}
          onChange={(e) => setBodies((b) => ({ ...b, [t.key]: e.target.value }))}
        />

        <p className="text-xs text-stone-500">
          {t.variables.map((v, i) => (
            <span key={v} className="mr-3 inline-block">
              <code className="rounded bg-stone-100 px-1">{`{{${i + 1}}}`}</code> {VARIABLE_LABELS[v] ?? v}
            </span>
          ))}
        </p>
        <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-700">
          <span className="text-xs text-stone-400">Preview: </span>
          {preview(t, body)}
        </p>

        {t.status === "rejected" && t.rejectionReason && (
          <p className="text-sm text-red-700">Meta&apos;s reason: {t.rejectionReason}. Edit the wording and submit again.</p>
        )}
        {t.status === "approved" && dirty && (
          <p className="text-xs text-amber-700">
            Changing an approved template means Meta reviews it again. Until it&apos;s approved, customers outside the 24-hour
            window won&apos;t get this message.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={secondaryButtonClass} onClick={() => save(t)} disabled={!dirty || locked || isPending}>
            {busy && dirty ? "Saving…" : "Save wording"}
          </button>
          {(t.status === "draft" || t.status === "rejected" || dirty) && (
            <button type="button" className={primaryButtonClass} onClick={() => submit(t)} disabled={locked || isPending || !connected}>
              {busy ? "Sending…" : "Submit to Meta"}
            </button>
          )}
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</span>}
        </div>
      </div>
    )
  }

  // Without `modules` (older callers) everything is shown, as before.
  const belongsToShop = (t: WhatsAppTemplateDto) => {
    const needs = TEMPLATE_MODULES[t.key]
    return !modules || !needs || needs.some((k) => modules[k] === true)
  }
  const customerTemplates = (templates ?? []).filter((t) => !t.key.startsWith("staff_") && belongsToShop(t))
  const staffTemplates = (templates ?? []).filter((t) => t.key.startsWith("staff_") && belongsToShop(t))
  // A shop with only staff has no customer messages: hide that card, but keep it while loading and while
  // the shop has no templates yet, because "Set up default templates" lives inside it.
  const showCustomerCard = templates === null || templates.length === 0 || customerTemplates.length > 0

  return (
    <div className="space-y-6">
    {/* Connection status + Connect/Reconnect. After a (re)connect, reload this panel's own "connected" flag. */}
    <WhatsAppConnectionPanel onConnected={() => void load()} />
    {showCustomerCard && (
      <SettingsCard
        title="Messages to customers who haven't messaged you"
        description="WhatsApp only lets you message someone first with a template Meta has approved. Customers who check in at the kiosk have no open chat, so these are what they receive."
      >
        {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}

        {!connected && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            WhatsApp isn&apos;t connected for this shop yet, so templates can&apos;t be sent to Meta.
          </p>
        )}

        {templates === null ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : templates.length === 0 ? (
          <div className="space-y-2">
            <p className="text-sm text-stone-600">No templates set up yet.</p>
            <button type="button" className={primaryButtonClass} onClick={setUp} disabled={isPending}>
              Set up default templates
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-stone-500">
                Keep the wording factual. Promotional wording gets a template re-labelled &ldquo;Marketing&rdquo;, which costs more.
              </p>
              <button type="button" className={secondaryButtonClass} onClick={refresh} disabled={isPending || !connected}>
                {busyKey === "*" ? "Checking…" : "Refresh status"}
              </button>
            </div>

            {customerTemplates.map(renderTemplate)}
          </div>
        )}
      </SettingsCard>
    )}

    {templates !== null && staffTemplates.length > 0 && (
      <SettingsCard
        title="Messages to your staff"
        description="Sent to staff who have WhatsApp notifications ticked on their profile and have confirmed their number. Like the messages above, each one must be approved by Meta first."
      >
        <div className="space-y-4">{staffTemplates.map(renderTemplate)}</div>
      </SettingsCard>
    )}
    </div>
  )
}
