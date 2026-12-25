// app/admin/lounge/LoungeFloorSetup.tsx
//
// Right-hand panel for the owner: zones, pods and hire items. Zones, pods and items are archived, never
// deleted, so old sessions keep their pod and their prices. Needs lounge.manage (the server checks it again).
"use client"

import { useState } from "react"

import { archiveHireItem, archivePod, archiveZone, saveHireItem, savePod, saveZone, type HireItemInput, type PodInput, type ZoneInput } from "./lounge-floor-setup-actions"
import { HIRE_BILLINGS, type FloorHireItem, type FloorPod, type FloorZone, type LoungeLabels } from "./lounge-types"
import { BTN, BTN_PRIMARY, BTN_SMALL, FIELD, Field, SidePanel, money } from "./lounge-ui"

type Tab = "pods" | "items"
type Result = { ok: true } | { ok: false; error: string }

const BILLING_TEXT = { per_session: "Once per session", flat: "Per item (can add several)" } as const
const numOrNaN = (raw: string): number => (raw.trim() === "" ? Number.NaN : Number(raw))
const shown = (n: number): string | number => (Number.isNaN(n) ? "" : n)

export function LoungeFloorSetup({
  open, zones, pods, items, labels, currency, onClose, onChanged,
}: {
  open: boolean
  zones: FloorZone[]
  pods: FloorPod[]
  items: FloorHireItem[]
  labels: LoungeLabels
  currency: string
  onClose: () => void
  onChanged: () => void
}) {
  const [tab, setTab] = useState<Tab>("pods")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null)
  const [zoneForm, setZoneForm] = useState<(ZoneInput & { id: string | null }) | null>(null)
  const [podForm, setPodForm] = useState<(PodInput & { id: string | null }) | null>(null)
  const [itemForm, setItemForm] = useState<(HireItemInput & { id: string | null }) | null>(null)

  async function run(fn: () => Promise<Result>, done: string, after?: () => void) {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn()
      if (r.ok) {
        setMsg({ kind: "ok", text: done })
        after?.()
        onChanged()
      } else setMsg({ kind: "bad", text: r.error })
    } catch {
      setMsg({ kind: "bad", text: "Something went wrong reaching the server. Please try again." })
    } finally {
      setBusy(false)
    }
  }

  const zoneName = (id: string | null) => zones.find((z) => z.id === id)?.name ?? "No zone"

  return (
    <SidePanel
      open={open}
      title="Floor setup"
      subtitle={`${labels.zone}s, ${labels.pod.toLowerCase()}s and hire items.`}
      onRequestClose={onClose}
      footer={msg ? <p role="status" className={`text-sm ${msg.kind === "ok" ? "text-success" : "text-accent"}`}>{msg.text}</p> : undefined}
    >
      <div className="flex gap-1 border-b border-line">
        {(["pods", "items"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}>
            {t === "pods" ? `${labels.zone}s and ${labels.pod.toLowerCase()}s` : "Hire items"}
          </button>
        ))}
      </div>

      {tab === "pods" && (
        <div className="space-y-6">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">{labels.zone}s</h3>
            {zones.length === 0 && !zoneForm && <p className="text-sm text-ink-muted">No {labels.zone.toLowerCase()}s yet. Add one to group your {labels.pod.toLowerCase()}s, or skip this and add {labels.pod.toLowerCase()}s directly.</p>}
            {zones.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                {zones.map((z) => (
                  <li key={z.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="text-ink">
                      {z.name}
                      <span className="text-ink-muted">{z.smoking ? " · smoking" : " · non-smoking"}{z.sessionLimit ? ` · up to ${z.sessionLimit} sessions` : ""}{z.hourlyRate !== null ? ` · ${money(z.hourlyRate, currency)}/hour` : ""}{z.isActive ? "" : " · closed"}</span>
                    </span>
                    <span className="flex gap-2">
                      <button type="button" className={BTN_SMALL} onClick={() => setZoneForm({ id: z.id, name: z.name, smoking: z.smoking, sessionLimit: z.sessionLimit, isActive: z.isActive, hourlyRate: z.hourlyRate })}>Edit</button>
                      <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => window.confirm(`Archive "${z.name}"?`) && void run(() => archiveZone(z.id), "Archived.")}>Archive</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {zoneForm ? (
              <div className="space-y-3 rounded-lg border border-line bg-card p-4">
                <Field label="Name"><input className={FIELD} maxLength={30} value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} /></Field>
                <Field label="Most sessions at once" hint="Empty = no limit.">
                  <input type="number" min={1} className={FIELD} value={zoneForm.sessionLimit ?? ""} onChange={(e) => setZoneForm({ ...zoneForm, sessionLimit: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <Field label={`Hourly rate (${currency})`} hint={`Every ${labels.pod.toLowerCase()} here uses it unless it has its own. Empty = free. Only charged when "Charge for pod time" is on in Floor rules.`}>
                  <input type="number" min={0} step="0.01" className={FIELD} value={zoneForm.hourlyRate ?? ""} onChange={(e) => setZoneForm({ ...zoneForm, hourlyRate: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={zoneForm.smoking} onChange={(e) => setZoneForm({ ...zoneForm, smoking: e.target.checked })} />Smoking area</label>
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={zoneForm.isActive} onChange={(e) => setZoneForm({ ...zoneForm, isActive: e.target.checked })} />Open</label>
                <div className="flex gap-2">
                  <button type="button" className={BTN_PRIMARY} disabled={busy || !zoneForm.name.trim()} onClick={() => { const { id, ...v } = zoneForm; void run(() => saveZone(id, v), "Saved.", () => setZoneForm(null)) }}>Save</button>
                  <button type="button" className={BTN} onClick={() => setZoneForm(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={BTN} onClick={() => setZoneForm({ id: null, name: "", smoking: false, sessionLimit: null, isActive: true, hourlyRate: null })}>Add a {labels.zone.toLowerCase()}</button>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">{labels.pod}s</h3>
            {pods.length === 0 && !podForm && <p className="text-sm text-ink-muted">No {labels.pod.toLowerCase()}s yet.</p>}
            {pods.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                {pods.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="text-ink">{p.code}<span className="text-ink-muted"> · {zoneName(p.zoneId)} · {p.seats} seats{p.baseRate !== null ? ` · ${money(p.baseRate, currency)}/hour${p.hourlyRate === null ? " (zone rate)" : ""}` : ""}{p.isActive ? "" : " · off"}</span></span>
                    <span className="flex gap-2">
                      <button type="button" className={BTN_SMALL} onClick={() => setPodForm({ id: p.id, code: p.code, zoneId: p.zoneId, seats: p.seats, isActive: p.isActive, hourlyRate: p.hourlyRate })}>Edit</button>
                      <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => window.confirm(`Archive ${p.code}?`) && void run(() => archivePod(p.id), "Archived.")}>Archive</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {podForm ? (
              <div className="space-y-3 rounded-lg border border-line bg-card p-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Code" hint="What staff call it, e.g. P1."><input className={FIELD} maxLength={12} value={podForm.code} onChange={(e) => setPodForm({ ...podForm, code: e.target.value })} /></Field>
                  <Field label="Seats"><input type="number" min={1} max={30} className={FIELD} value={shown(podForm.seats)} onChange={(e) => setPodForm({ ...podForm, seats: numOrNaN(e.target.value) })} /></Field>
                </div>
                <Field label={labels.zone}>
                  <select className={FIELD} value={podForm.zoneId ?? ""} onChange={(e) => setPodForm({ ...podForm, zoneId: e.target.value || null })}>
                    <option value="">No {labels.zone.toLowerCase()}</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                  </select>
                </Field>
                <Field label={`Hourly rate (${currency})`} hint={`Empty = use the ${labels.zone.toLowerCase()}'s rate.`}>
                  <input type="number" min={0} step="0.01" className={FIELD} value={podForm.hourlyRate ?? ""} onChange={(e) => setPodForm({ ...podForm, hourlyRate: e.target.value === "" ? null : Number(e.target.value) })} />
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={podForm.isActive} onChange={(e) => setPodForm({ ...podForm, isActive: e.target.checked })} />In use</label>
                <div className="flex gap-2">
                  <button type="button" className={BTN_PRIMARY} disabled={busy || !podForm.code.trim() || Number.isNaN(podForm.seats)} onClick={() => { const { id, ...v } = podForm; void run(() => savePod(id, v), "Saved.", () => setPodForm(null)) }}>Save</button>
                  <button type="button" className={BTN} onClick={() => setPodForm(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={BTN} onClick={() => setPodForm({ id: null, code: "", zoneId: zones[0]?.id ?? null, seats: 4, isActive: true, hourlyRate: null })}>Add a {labels.pod.toLowerCase()}</button>
            )}
          </section>
        </div>
      )}

      {tab === "items" && (
        <section className="space-y-2">
          <p className="text-xs text-ink-muted">Equipment hire and extras the lounge charges for. Staff add them to a session on the floor.</p>
          {items.length === 0 && !itemForm && <p className="text-sm text-ink-muted">No items yet.</p>}
          {items.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line bg-card">
              {items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="text-ink">{i.name}<span className="text-ink-muted"> · {money(i.price, currency)} · {BILLING_TEXT[i.billing].toLowerCase()}{i.isActive ? "" : " · off"}</span></span>
                  <span className="flex gap-2">
                    <button type="button" className={BTN_SMALL} onClick={() => setItemForm({ id: i.id, name: i.name, price: i.price, billing: i.billing, isActive: i.isActive })}>Edit</button>
                    <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => window.confirm(`Archive "${i.name}"?`) && void run(() => archiveHireItem(i.id), "Archived.")}>Archive</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {itemForm ? (
            <div className="space-y-3 rounded-lg border border-line bg-card p-4">
              <Field label="Name"><input className={FIELD} maxLength={40} value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={`Price (${currency})`}><input type="number" min={0} step="0.01" className={FIELD} value={shown(itemForm.price)} onChange={(e) => setItemForm({ ...itemForm, price: numOrNaN(e.target.value) })} /></Field>
                <Field label="Charged">
                  <select className={FIELD} value={itemForm.billing} onChange={(e) => setItemForm({ ...itemForm, billing: e.target.value as HireItemInput["billing"] })}>
                    {HIRE_BILLINGS.map((b) => <option key={b} value={b}>{BILLING_TEXT[b]}</option>)}
                  </select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={itemForm.isActive} onChange={(e) => setItemForm({ ...itemForm, isActive: e.target.checked })} />Available</label>
              <div className="flex gap-2">
                <button type="button" className={BTN_PRIMARY} disabled={busy || !itemForm.name.trim() || Number.isNaN(itemForm.price)} onClick={() => { const { id, ...v } = itemForm; void run(() => saveHireItem(id, v), "Saved.", () => setItemForm(null)) }}>Save</button>
                <button type="button" className={BTN} onClick={() => setItemForm(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" className={BTN} onClick={() => setItemForm({ id: null, name: "", price: 0, billing: "per_session", isActive: true })}>Add an item</button>
          )}
        </section>
      )}
    </SidePanel>
  )
}
