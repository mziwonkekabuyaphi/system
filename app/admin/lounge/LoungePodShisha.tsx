"use client"

// The "Add shisha" form inside an occupied pod card.
import { useEffect, useState } from "react"

import { PAYMENT_METHODS } from "../shisha/shisha-types"
import { addShishaToPod, loadPodShishaChoices, type PodShishaChoices } from "./lounge-shisha-actions"
import { BTN, BTN_PRIMARY, FIELD, Field, money } from "./lounge-ui"
import type { LoungeActionResult } from "./lounge-scope"

export function LoungePodShisha({ sessionId, currency, busy, onAdd, onCancel }: {
  sessionId: string
  currency: string
  busy: boolean
  onAdd: (fn: () => Promise<LoungeActionResult>) => void
  onCancel: () => void
}) {
  const [choices, setChoices] = useState<PodShishaChoices | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deviceId, setDeviceId] = useState("")
  const [productId, setProductId] = useState("")
  const [paymentMethod, setPaymentMethod] = useState("")

  useEffect(() => {
    let alive = true
    loadPodShishaChoices()
      .then((r) => {
        if (!alive) return
        if (r.ok) setChoices(r.choices)
        else setError(r.error)
      })
      .catch(() => alive && setError("Couldn't reach the server."))
    return () => { alive = false }
  }, [])

  return (
    <div className="space-y-2 rounded-md border border-line p-3">
      {error && <p className="text-sm text-danger">{error}</p>}
      {!error && !choices && <p className="text-sm text-ink-muted">Loading…</p>}
      {choices && (
        <>
          <Field label="Hookah">
            <select className={FIELD} value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
              <option value="">{choices.devices.length ? "Pick…" : "None free"}</option>
              {choices.devices.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
            </select>
          </Field>
          <Field label="Flavour">
            <select className={FIELD} value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Pick…</option>
              {choices.flavours.map((f) => <option key={f.id} value={f.id}>{f.name} · {money(f.price, currency)}</option>)}
            </select>
          </Field>
          <Field label="Payment">
            <select className={FIELD} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="">Pay when the hookah ends</option>
              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>Paid now: {m.label}</option>)}
            </select>
          </Field>
        </>
      )}
      <div className="flex gap-2">
        <button type="button" className={BTN_PRIMARY} disabled={busy || !deviceId || !productId} onClick={() => onAdd(() => addShishaToPod({ sessionId, deviceId, productId, paymentMethod }))}>Start hookah</button>
        <button type="button" className={BTN} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
