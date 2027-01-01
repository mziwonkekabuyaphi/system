"use client"

// COPY of app/admin/settings/SmsSettingsPanel.tsx for the public demo: same screen, stand-in actions.

// app/admin/settings/SmsSettingsPanel.tsx
// Settings > SMS Settings: connect the shop's own SMSPortal or BulkSMS account, choose which messages go by SMS, send a test.

import { useCallback, useEffect, useState } from "react"
import { connectSms, disconnectSms, loadSmsSettings, saveSmsSettings, sendTestSms } from "./demoActions"
import type { SmsSettings } from "@/app/admin/settings/sms-actions"
import { CardSaveRow, FieldRow, SettingsCard, SubSection, ToggleRow, inputClass, primaryButtonClass, secondaryButtonClass } from "@/app/admin/settings/ui"
import { SMS_PROVIDERS, smsProviderInfo, type SmsProvider } from "@/lib/sms/providers"
import { SMS_CHANNELS, SMS_EVENTS, type SmsChannel, type SmsEventKey, type SmsRules } from "@/lib/sms/events"

type Message = { ok: boolean; text: string } | null

const Note = ({ message }: { message: Message }) =>
  message ? (
    <p role="status" className={`text-sm ${message.ok ? "text-success" : "text-red-700"}`}>
      {message.text}
    </p>
  ) : null

export function SmsSettingsPanel() {
  const [info, setInfo] = useState<SmsSettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [rules, setRules] = useState<SmsRules | null>(null)
  const [provider, setProvider] = useState<SmsProvider>("smsportal")
  const [clientId, setClientId] = useState("")
  const [secret, setSecret] = useState("")
  const [replacing, setReplacing] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [phone, setPhone] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [connectMsg, setConnectMsg] = useState<Message>(null)
  const [saveMsg, setSaveMsg] = useState<Message>(null)
  const [testMsg, setTestMsg] = useState<Message>(null)

  /** keepDraft: don't throw away unsaved toggle changes after a connect or a test. */
  const refresh = useCallback(async (keepDraft = false) => {
    try {
      const res = await loadSmsSettings()
      if (!res.ok) return setLoadError(res.error)
      setInfo(res.data)
      if (!keepDraft) {
        setEnabled(res.data.enabled)
        setRules(res.data.rules)
      }
    } catch {
      setLoadError("SMS settings couldn't load. Refresh the page.")
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (loadError) return <p role="alert" className="text-sm text-red-700">{loadError}</p>
  if (!info || !rules) return <div className="h-40 animate-pulse rounded-lg bg-stone-500/10" aria-busy="true" />

  const connected = info.connected
  const chosen = smsProviderInfo(provider)
  const current = smsProviderInfo(connected?.provider)

  /** Details typed for one company must not be sent to the other. */
  const chooseProvider = (next: SmsProvider) => {
    setProvider(next)
    setClientId("")
    setSecret("")
    setConnectMsg(null)
  }
  const dirty = enabled !== info.enabled || SMS_EVENTS.some((e) => rules[e.key] !== info.rules[e.key])

  async function run(name: string, work: () => Promise<void>, onFail: (m: Message) => void) {
    setBusy(name)
    onFail(null)
    try {
      await work()
    } catch {
      onFail({ ok: false, text: "Something went wrong. Please try again." })
    }
    setBusy(null)
  }

  const connect = () =>
    run("connect", async () => {
      const res = await connectSms(provider, clientId, secret)
      if (!res.ok) return setConnectMsg({ ok: false, text: res.error })
      setClientId("")
      setSecret("")
      setReplacing(false)
      setConnectMsg({ ok: true, text: "Connected." })
      await refresh(true)
    }, setConnectMsg)

  const disconnect = () =>
    run("disconnect", async () => {
      const res = await disconnectSms()
      if (!res.ok) return setConnectMsg({ ok: false, text: res.error })
      setConfirmOff(false)
      await refresh()
    }, setConnectMsg)

  const save = () =>
    run("save", async () => {
      const res = await saveSmsSettings(enabled, rules)
      if (!res.ok) return setSaveMsg({ ok: false, text: res.error })
      await refresh()
      setSaveMsg({ ok: true, text: "Saved." })
    }, setSaveMsg)

  const test = (checkOnly: boolean) =>
    run("test", async () => {
      const res = await sendTestSms(phone, checkOnly)
      setTestMsg(
        res.ok
          ? { ok: true, text: checkOnly ? current.checkOk : "Sent. It should arrive within a minute." }
          : { ok: false, text: res.error },
      )
      await refresh(true)
    }, setTestMsg)

  const groups = [
    { key: "booking", title: "Booking messages", on: info.products.booking },
    { key: "queue", title: "Queue messages", on: info.products.queue },
  ] as const

  return (
    <div className="space-y-4">
      <SettingsCard title="Your SMS account" description="SMS is sent from your own SMSPortal or BulkSMS account, and they bill you directly.">
        {connected && !replacing ? (
          <>
            <p className="text-sm text-ink">
              Connected to {current.name}. {current.idLabel} <span className="font-mono break-all">{connected.clientId}</span>, secret ending{" "}
              {connected.keyHint ?? "????"}.
            </p>
            {connected.lastError && <p className="text-sm text-red-700">Last problem: {connected.lastError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButtonClass} onClick={() => {
                  chooseProvider(connected.provider)
                  setReplacing(true)
                }}
              >
                Change details or provider
              </button>
              {confirmOff ? (
                <>
                  <button type="button" className={primaryButtonClass} disabled={busy !== null} onClick={disconnect}>
                    Yes, disconnect
                  </button>
                  <button type="button" className={secondaryButtonClass} onClick={() => setConfirmOff(false)}>
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" className={secondaryButtonClass} onClick={() => setConfirmOff(true)}>
                  Disconnect
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <FieldRow label="SMS provider">
              <select className={inputClass} value={provider} disabled={busy !== null} onChange={(e) => chooseProvider(e.target.value as SmsProvider)}>
                {SMS_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.name}
                  </option>
                ))}
              </select>
            </FieldRow>
            <p className="text-sm text-ink-muted">{chosen.help}</p>
            <FieldRow label={chosen.idLabel}>
              <input className={inputClass} value={clientId} autoComplete="off" onChange={(e) => setClientId(e.target.value)} />
            </FieldRow>
            <FieldRow label={chosen.secretLabel} hint="Stored encrypted. It is never shown again.">
              <input className={inputClass} type="password" value={secret} autoComplete="new-password" onChange={(e) => setSecret(e.target.value)} />
            </FieldRow>
            <div className="flex gap-2">
              <button type="button" className={primaryButtonClass} disabled={busy !== null || !clientId.trim() || !secret.trim()} onClick={connect}>
                {busy === "connect" ? "Checking…" : "Connect"}
              </button>
              {connected && (
                <button type="button" className={secondaryButtonClass} onClick={() => setReplacing(false)}>
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
        <Note message={connectMsg} />
      </SettingsCard>

      {connected && (
        <SettingsCard title="Send a test" description="The check is free. The real test uses one SMS credit.">
          <FieldRow label="Cellphone number">
            <input className={inputClass} inputMode="tel" placeholder="082 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} disabled={busy !== null || !phone.trim()} onClick={() => test(true)}>
              Check only
            </button>
            <button type="button" className={primaryButtonClass} disabled={busy !== null || !phone.trim()} onClick={() => test(false)}>
              {busy === "test" ? "Working…" : "Send test SMS"}
            </button>
          </div>
          <Note message={testMsg} />
          {info.recent.length > 0 && (
            <SubSection title="Recent SMS">
              <ul className="space-y-1 text-sm text-ink">
                {info.recent.map((r) => (
                  <li key={r.id}>
                    {new Date(r.createdAt).toLocaleString("en-ZA")} · ···{r.recipientHint} · {r.status}
                    {r.detail ? <span className="text-ink-muted"> · {r.detail}</span> : null}
                  </li>
                ))}
              </ul>
            </SubSection>
          )}
        </SettingsCard>
      )}

      <SettingsCard
        title="Which messages go by SMS"
        description="Choose how each message is sent."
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
          title="SMS messages"
          description={connected ? "The master switch. Off means no booking or queue SMS." : "Connect your SMS account first."}
          checked={enabled}
          disabled={!connected}
          onChange={(v) => {
            setEnabled(v)
            setSaveMsg(null)
          }}
        />
        {groups
          .filter((g) => g.on)
          .map((g) => (
            <SubSection key={g.key} title={g.title}>
              {SMS_EVENTS.filter((e) => e.group === g.key).map((e) => (
                <FieldRow key={e.key} label={e.label}>
                  <select
                    className={inputClass}
                    value={rules[e.key]}
                    onChange={(ev) => {
                      setRules({ ...rules, [e.key as SmsEventKey]: ev.target.value as SmsChannel })
                      setSaveMsg(null)
                    }}
                  >
                    {SMS_CHANNELS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </FieldRow>
              ))}
            </SubSection>
          ))}
      </SettingsCard>
    </div>
  )
}
