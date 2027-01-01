// app/admin/settings/OperationsPanels.tsx
//
// Only the WhatsApp message-template panel lives here now. Booking rules moved
// to app/admin/booking/BookingRulesDrawer.tsx and Queue rules to
// app/admin/queue/QueueRulesDrawer.tsx. Still used by Settings > WhatsApp Settings (WhatsAppSettingsPanels)
// (Inbox), which is why the file keeps its name.
"use client"

// COPY of app/admin/settings/OperationsPanels.tsx for the public demo: same screen, stand-in actions.

import { useState, useTransition } from "react"

import { updateMessageSettings } from "./demoActions"
import type { AdminMessageSettings } from "@/app/admin/types"
import { FieldRow, SaveRow, Toggle, inputClass } from "@/app/admin/settings/ui"

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
export function MessageSettingsPanel({
  initial,
  showBooking = true,
  showQueue = true,
}: {
  initial: AdminMessageSettings
  /** Booking confirmation + reminder wording. Hidden for shops that don't run Booking. */
  showBooking?: boolean
  /** Queue joined / almost your turn / called wording. Hidden for shops that don't run Queue. */
  showQueue?: boolean
}) {
  const [form, setForm] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  function save() {
    setMessage(null)
    startTransition(async () => {
      const result = await updateMessageSettings(form)
      setMessage(result.success ? { ok: true, text: "Saved." } : { ok: false, text: result.error })
    })
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-[family-name:var(--font-admin-serif)] text-lg text-stone-900">Templates &amp; AI</p>
          <p className="text-sm text-stone-500">WhatsApp templates and default AI handling for conversations.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-stone-600">AI replies by default</span>
          <Toggle
            checked={form.aiEnabledDefault}
            disabled={isPending}
            onChange={(next) => setForm({ ...form, aiEnabledDefault: next })}
          />
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {showBooking && (
          <>
          <FieldRow label="Booking confirmation">
            <textarea
              className={inputClass}
              rows={2}
              value={form.bookingConfirmationTemplate ?? ""}
              onChange={(e) => setForm({ ...form, bookingConfirmationTemplate: e.target.value || null })}
            />
          </FieldRow>
          <FieldRow label="Booking reminder">
            <textarea
              className={inputClass}
              rows={2}
              value={form.bookingReminderTemplate ?? ""}
              onChange={(e) => setForm({ ...form, bookingReminderTemplate: e.target.value || null })}
            />
          </FieldRow>
          </>
        )}
        {showQueue && (
          <>
          <FieldRow label="Joined the queue">
            <textarea
              className={inputClass}
              rows={2}
              value={form.queueJoinedTemplate ?? ""}
              onChange={(e) => setForm({ ...form, queueJoinedTemplate: e.target.value || null })}
            />
          </FieldRow>
          <FieldRow label="Almost your turn">
            <textarea
              className={inputClass}
              rows={2}
              value={form.queueAlmostTurnTemplate ?? ""}
              onChange={(e) => setForm({ ...form, queueAlmostTurnTemplate: e.target.value || null })}
            />
          </FieldRow>
          <FieldRow label="You've been called">
            <textarea
              className={inputClass}
              rows={2}
              value={form.queueCalledTemplate ?? ""}
              onChange={(e) => setForm({ ...form, queueCalledTemplate: e.target.value || null })}
            />
          </FieldRow>
          </>
        )}
      </div>

      <SaveRow isPending={isPending} onSave={save} message={message} />
    </div>
  )
}
