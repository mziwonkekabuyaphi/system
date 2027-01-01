"use client"

// COPY of app/admin/settings/EmailSettingsPanel.tsx for the public demo: same screen, stand-in actions.

// app/admin/settings/EmailSettingsPanel.tsx
// Settings > Email Settings: choose which messages go by email, and send a test.

import { useCallback, useEffect, useState } from "react"
import { loadEmailSettings, saveEmailSettings, sendTestEmail } from "./demoActions"
import type { EmailSettings } from "@/app/admin/settings/email-actions"
import { CardSaveRow, FieldRow, SettingsCard, SubSection, ToggleRow, inputClass, primaryButtonClass } from "@/app/admin/settings/ui"
import { EMAIL_EVENTS, type EmailRules } from "@/lib/email/events"

type Message = { ok: boolean; text: string } | null

export function EmailSettingsPanel() {
  const [info, setInfo] = useState<EmailSettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [rules, setRules] = useState<EmailRules | null>(null)
  const [address, setAddress] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [saveMsg, setSaveMsg] = useState<Message>(null)
  const [testMsg, setTestMsg] = useState<Message>(null)

  /** keepDraft: don't throw away unsaved switch changes after a test. */
  const refresh = useCallback(async (keepDraft = false) => {
    try {
      const res = await loadEmailSettings()
      if (!res.ok) return setLoadError(res.error)
      setInfo(res.data)
      if (!keepDraft) {
        setEnabled(res.data.enabled)
        setRules(res.data.rules)
        setAddress((a) => a || res.data.contactEmail || "")
      }
    } catch {
      setLoadError("Email settings couldn't load. Refresh the page.")
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (loadError) return <p role="alert" className="text-sm text-red-700">{loadError}</p>
  if (!info || !rules) return <div className="h-40 animate-pulse rounded-lg bg-stone-500/10" aria-busy="true" />

  const dirty = enabled !== info.enabled || EMAIL_EVENTS.some((e) => rules[e.key] !== info.rules[e.key])

  async function save() {
    if (!rules) return
    setBusy("save")
    setSaveMsg(null)
    try {
      const res = await saveEmailSettings(enabled, rules)
      if (!res.ok) setSaveMsg({ ok: false, text: res.error })
      else {
        await refresh()
        setSaveMsg({ ok: true, text: "Saved." })
      }
    } catch {
      setSaveMsg({ ok: false, text: "Something went wrong. Please try again." })
    }
    setBusy(null)
  }

  async function test() {
    setBusy("test")
    setTestMsg(null)
    try {
      const res = await sendTestEmail(address)
      setTestMsg(res.ok ? { ok: true, text: "Sent. Check your inbox and your spam folder." } : { ok: false, text: res.error })
      await refresh(true)
    } catch {
      setTestMsg({ ok: false, text: "Something went wrong. Please try again." })
    }
    setBusy(null)
  }

  const groups = [
    { to: "customer", title: "Emails to your customers", hint: "Sent only to customers who gave an email address." },
    {
      to: "owner",
      title: "Emails to you",
      hint: info.contactEmail ? `Sent to your contact email, ${info.contactEmail}.` : "Add a contact email under Shop details to receive these.",
    },
  ] as const

  return (
    <div className="space-y-4">
      <SettingsCard title="Send a test" description="Emails show your shop's name, and replies go to your contact email.">
        {!info.configured && <p className="text-sm text-red-700">Email sending isn&apos;t switched on for this platform yet.</p>}
        {info.configured && info.testMode && (
          <p className="text-sm text-ink-muted">Test mode: until the platform&apos;s domain is verified, only the platform owner&apos;s own address can receive email.</p>
        )}
        <FieldRow label="Email address">
          <input className={inputClass} type="email" placeholder="you@example.com" value={address} onChange={(e) => setAddress(e.target.value)} />
        </FieldRow>
        <div>
          <button type="button" className={primaryButtonClass} disabled={busy !== null || !info.configured || !address.trim()} onClick={test}>
            {busy === "test" ? "Sending…" : "Send test email"}
          </button>
        </div>
        {testMsg && (
          <p role="status" className={`text-sm ${testMsg.ok ? "text-success" : "text-red-700"}`}>
            {testMsg.text}
          </p>
        )}
        {info.recent.length > 0 && (
          <SubSection title="Recent emails">
            <ul className="space-y-1 text-sm text-ink">
              {info.recent.map((r) => (
                <li key={r.id} className="break-words">
                  {new Date(r.createdAt).toLocaleString("en-ZA")} · {r.recipientHint} · {r.status}
                  {r.detail ? <span className="text-ink-muted"> · {r.detail}</span> : null}
                </li>
              ))}
            </ul>
          </SubSection>
        )}
      </SettingsCard>

      <SettingsCard
        title="Which messages go by email"
        description="Booking emails go out within about two minutes. “Joined the queue” doesn't send yet."
        footer={
          <CardSaveRow
            dirty={dirty}
            isPending={busy === "save"}
            onSave={save}
            onDiscard={() => {
              setEnabled(info.enabled)
              setRules(info.rules)
              setSaveMsg(null)
            }}
            message={saveMsg}
          />
        }
      >
        <ToggleRow
          title="Email notifications"
          description="The master switch. Off means no booking or queue email."
          checked={enabled}
          onChange={(v) => {
            setEnabled(v)
            setSaveMsg(null)
          }}
        />
        {groups.map((g) => {
          const events = EMAIL_EVENTS.filter((e) => e.to === g.to && info.products[e.product])
          if (events.length === 0) return null
          return (
            <SubSection key={g.to} title={g.title} hint={g.hint}>
              {events.map((e) => (
                <ToggleRow
                  key={e.key}
                  title={e.label}
                  description={e.to === "owner" ? "To your contact email" : "To the customer"}
                  checked={rules[e.key]}
                  onChange={(v) => {
                    setRules({ ...rules, [e.key]: v })
                    setSaveMsg(null)
                  }}
                />
              ))}
            </SubSection>
          )
        })}
      </SettingsCard>
    </div>
  )
}
