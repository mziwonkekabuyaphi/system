// app/admin/lounge/LoungeGuestPanel.tsx
//
// Guests of one member's visit: who they brought, ID checked, check a guest out, add another. The server
// enforces every rule (plan limit, host inside, age, rules, capacity); this panel only shows and asks.
"use client"

import { useEffect, useState } from "react"

import { addGuest, checkOutGuest } from "./lounge-guest-actions"
import { ID_CHECK_KINDS, ID_CHECK_LABEL, formatMemberNo, type DoorInside, type IdCheckKind, type LoungeSettings } from "./lounge-types"
import { BTN, BTN_PRIMARY, BTN_SMALL, FIELD, Field, SidePanel } from "./lounge-ui"

const EMPTY = { name: "", phone: "", idKind: "sa_id" as IdCheckKind, ageConfirmed: false, rulesAgreed: false }

export function LoungeGuestPanel({ person, settings, onClose, onChanged }: { person: DoorInside | null; settings: LoungeSettings; onClose: () => void; onChanged: () => void }) {
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null)
  const [overrideReason, setOverrideReason] = useState("")

  useEffect(() => {
    setForm(EMPTY)
    setMsg(null)
    setOverrideReason("")
  }, [person?.checkinId])

  const door = settings.door
  const guests = person?.guests ?? []
  const insideNow = guests.filter((g) => g.checkedOutAt === null)
  const canAddMore = guests.length < (person?.guestLimit ?? 0)
  const needsOverride = msg?.kind === "bad" && msg.text.startsWith("Full") && door.allowOverride
  const needsRules = Boolean(settings.rulesText) && door.rules === "required"

  async function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string, after?: () => void) {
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

  const submit = (override: boolean) =>
    void run(
      () => addGuest({ checkinId: person!.checkinId, name: form.name, phone: form.phone, idKind: form.idKind, ageConfirmed: form.ageConfirmed, rulesAgreed: form.rulesAgreed, override, overrideReason }),
      `${form.name.trim()} is in.`,
      () => {
        setForm(EMPTY)
        setOverrideReason("")
      },
    )

  const ready = form.name.trim().length >= 2 && form.ageConfirmed && (!needsRules || form.rulesAgreed)

  return (
    <SidePanel
      open={person !== null}
      title={person ? `Guests of ${person.name}` : "Guests"}
      subtitle={person ? `${guests.length} of ${person.guestLimit} guests on this visit${person.memberNo !== null ? ` · ${formatMemberNo(person.memberNo, settings.idPrefix)}` : ""}` : undefined}
      onRequestClose={onClose}
    >
      {msg && <p role="status" className={`rounded-md border border-line bg-card px-3 py-2 text-sm ${msg.kind === "ok" ? "text-success" : "text-accent"}`}>{msg.text}</p>}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">On this visit</h3>
        {guests.length === 0 ? (
          <p className="text-sm text-ink-muted">No guests yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {guests.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0 text-ink">
                  {g.name}
                  <span className="text-ink-muted"> · {g.idKind ? `${ID_CHECK_LABEL[g.idKind]} checked` : "ID not recorded"}{g.checkedOutAt ? " · left" : ""}</span>
                </span>
                {g.checkedOutAt === null && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void run(() => checkOutGuest({ guestId: g.id }), `${g.name} checked out.`)}>Check out</button>}
              </li>
            ))}
          </ul>
        )}
        {insideNow.length > 0 && <p className="text-xs text-ink-muted">{insideNow.length} inside now. Guests leave when their host does.</p>}
      </section>

      {!door.guestsAllowed ? (
        <p className="text-sm text-ink-muted">Guests are switched off. Turn them on under Door rules.</p>
      ) : !canAddMore ? (
        <p className="text-sm text-ink-muted">{person?.guestLimit === 0 ? "Their plan doesn't include guests." : "They've brought the most their plan allows on one visit."}</p>
      ) : (
        <section className="space-y-3 rounded-lg border border-line bg-card p-4">
          <h3 className="text-sm font-semibold text-ink">Add a guest</h3>
          <Field label="Full name"><input className={FIELD} maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Phone (optional)"><input className={FIELD} inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label={door.guestNeedsId ? "ID you checked" : "ID you checked (optional)"}>
            <select className={FIELD} value={form.idKind} onChange={(e) => setForm({ ...form, idKind: e.target.value as IdCheckKind })}>
              {ID_CHECK_KINDS.map((k) => <option key={k} value={k}>{ID_CHECK_LABEL[k]}</option>)}
            </select>
          </Field>
          <label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" className="mt-0.5" checked={form.ageConfirmed} onChange={(e) => setForm({ ...form, ageConfirmed: e.target.checked })} />I&apos;ve seen their ID and they are {settings.minAge} or older.</label>
          {needsRules && <label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" className="mt-0.5" checked={form.rulesAgreed} onChange={(e) => setForm({ ...form, rulesAgreed: e.target.checked })} />They&apos;ve agreed to the house rules.</label>}
          {needsOverride && (
            <Field label="Let them in anyway: why?" hint="Written on their guest record.">
              <input className={FIELD} maxLength={200} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
            </Field>
          )}
          <div className="flex gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={busy || !ready} onClick={() => submit(false)}>{busy ? "Adding…" : "Let guest in"}</button>
            {needsOverride && <button type="button" className={BTN} disabled={busy || !ready || !overrideReason.trim()} onClick={() => submit(true)}>Let in anyway</button>}
          </div>
        </section>
      )}
    </SidePanel>
  )
}
