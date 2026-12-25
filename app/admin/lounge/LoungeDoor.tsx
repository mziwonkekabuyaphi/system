// app/admin/lounge/LoungeDoor.tsx
//
// The door screen: scan a Member ID (or type a name, phone or member number), see the entry checks, then
// let them in, refuse them, or register a walk-in. Capacity and who is inside are on the right.
// The server re-runs every check when staff press the button, so this screen only shows; it never decides.
"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { loadLoungeSettings } from "./lounge-actions"
import { doorAdmit, doorCheckOut, doorLookup, doorPick, doorRefuse, doorRegisterWalkIn, doorState } from "./lounge-door-actions"
import { verifyMemberId } from "./lounge-members-actions"
import {
  DEFAULT_LOUNGE_SETTINGS,
  ID_CHECK_KINDS,
  ID_CHECK_LABEL,
  formatMemberNo,
  type DoorInside,
  type DoorLookup,
  type DoorState,
  type IdCheckKind,
  type LoungePermissions,
  type LoungeSettings,
  type LoungeTab,
  SEAT_HANDOFF_KEY,
} from "./lounge-types"
import { BTN, BTN_PRIMARY, BTN_SMALL, FIELD, Field, dateText } from "./lounge-ui"
import { LoungeGuestPanel } from "./LoungeGuestPanel"
import { startCamera, preloadQrLibrary, type CameraHandle } from "@/app/scan/[slug]/camera"

type Method = "qr" | "phone" | "walkin"
type Banner = { kind: "ok" | "bad" | "info"; text: string }

const CHECK_MARK = { ok: "✓", warn: "!", fail: "✕" } as const
const CHECK_CLASS = { ok: "text-success", warn: "text-accent", fail: "text-danger" } as const
const HOST_ID = "lounge-scan-host"

export function LoungeDoor({ permissions, timezone, onNavigate }: { permissions: LoungePermissions; timezone: string; onNavigate?: (tab: LoungeTab) => void }) {
  const canOperate = permissions.operate || permissions.manage
  const [settings, setSettings] = useState<LoungeSettings>(DEFAULT_LOUNGE_SETTINGS)
  const [state, setState] = useState<DoorState | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [result, setResult] = useState<DoorLookup | null>(null)
  const [method, setMethod] = useState<Method>("qr")
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState<Banner | null>(null)

  const [scanning, setScanning] = useState(false)
  const cameraRef = useRef<CameraHandle | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)

  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState("")
  const [overriding, setOverriding] = useState(false)
  const [overrideReason, setOverrideReason] = useState("")
  const [verifyKind, setVerifyKind] = useState<IdCheckKind>("sa_id")
  const [guestFor, setGuestFor] = useState<string | null>(null)
  const [walkIn, setWalkIn] = useState<{ name: string; phone: string; rulesAgreed: boolean } | null>(null)
  const [justIn, setJustIn] = useState<{ id: string; name: string } | null>(null)

  const refreshState = useCallback(async () => {
    try {
      const res = await doorState()
      if (res.ok) setState(res.state)
    } catch {
      // the next poll will try again
    }
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [s] = await Promise.all([loadLoungeSettings(), refreshState()])
        if (!alive) return
        if (s.ok) {
          setSettings(s.settings)
          if (!s.settings.termsAcceptedAt) setError("The owner needs to accept the lounge terms first (Lounge > Members).")
        } else setError(s.error)
      } catch {
        if (alive) setError("Couldn't reach the server.")
      } finally {
        if (alive) setReady(true)
      }
    })()
    const poll = setInterval(() => void refreshState(), 20_000)
    return () => {
      alive = false
      clearInterval(poll)
    }
  }, [refreshState])

  const stopCamera = useCallback(async () => {
    const c = cameraRef.current
    cameraRef.current = null
    setScanning(false)
    if (c) await c.stop().catch(() => {})
  }, [])
  useEffect(() => () => void stopCamera(), [stopCamera])

  const reset = useCallback(() => {
    setResult(null)
    setRefusing(false)
    setOverriding(false)
    setReason("")
    setOverrideReason("")
    setWalkIn(null)
    setQuery("")
  }, [])

  const look = useCallback(async (q: string, m: Method) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setBanner(null)
    setJustIn(null)
    setMethod(m)
    try {
      const res = await doorLookup({ query: q })
      if (!res.ok) setBanner({ kind: "bad", text: res.error })
      else {
        setResult(res.result)
        if (res.result.kind === "none") setBanner({ kind: "bad", text: "No member found for that." })
      }
    } catch {
      setBanner({ kind: "bad", text: "Something went wrong reaching the server." })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const startScan = useCallback(async () => {
    if (cameraRef.current || !hostRef.current) return
    setBanner(null)
    try {
      setScanning(true)
      await preloadQrLibrary().catch(() => {})
      cameraRef.current = await startCamera({
        host: hostRef.current,
        hostId: HOST_ID,
        facing: "environment",
        onCode: (text) => {
          if (busyRef.current) return
          void stopCamera().then(() => look(text, "qr"))
        },
      })
    } catch (e) {
      setScanning(false)
      setBanner({ kind: "bad", text: e instanceof Error ? e.message : "Couldn't open the camera." })
    }
  }, [look, stopCamera])

  async function act(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okText: string, after?: "next" | "stay") {
    if (busy) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await fn()
      if (!res.ok) {
        setBanner({ kind: "bad", text: res.error })
        return
      }
      setBanner({ kind: "ok", text: okText })
      await refreshState()
      if (after === "stay" && result?.kind === "one") {
        const again = await doorPick({ memberId: result.member.id })
        if (again.ok) setResult(again.result)
      } else {
        reset()
        setTimeout(() => setBanner((b) => (b?.kind === "ok" ? null : b)), 4000)
        // Keep the line moving: after a scanned check-in the camera opens for the next person.
        if (method === "qr") setTimeout(() => void startScan(), 700)
      }
    } catch {
      setBanner({ kind: "bad", text: "Something went wrong reaching the server." })
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <p className="py-16 text-center text-sm text-ink-muted">Loading…</p>
  if (!canOperate) return <p className="py-16 text-center text-sm text-ink-muted">You don&apos;t have access to the door.</p>

  const d = settings.door
  const one = result?.kind === "one" ? result : null
  const v = one?.verdict
  const inside = state?.insideCount ?? 0
  const cap = state?.capacity ?? null
  const pct = cap ? Math.min(100, Math.round((inside / cap) * 100)) : 0
  const stuck = v ? v.blockers.some((b) => !b.overridable) : false
  const needsId = v ? v.blockers.some((b) => b.code === "id") : false

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-1 py-2">
      <h1 className="font-[family-name:var(--font-admin-serif)] text-2xl text-ink">Door</h1>
      {error && <p className="rounded-md border border-line bg-card px-3 py-2 text-sm text-accent">{error}</p>}
      {banner && (
        <p
          role="status"
          className={`rounded-md border px-4 py-3 text-base font-medium ${
            banner.kind === "ok" ? "border-success/40 bg-success/10 text-success" : banner.kind === "bad" ? "border-line bg-card text-accent" : "border-line bg-card text-ink"
          }`}
        >
          {banner.text}
        </p>
      )}

      {justIn && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/40 bg-success/10 px-4 py-3">
          <p className="text-sm font-medium text-ink">{justIn.name} is in. Next: give them a pod.</p>
          <div className="flex gap-2">
            {onNavigate && (
              <button
                type="button"
                className={BTN_PRIMARY}
                onClick={() => {
                  try { window.sessionStorage.setItem(SEAT_HANDOFF_KEY, JSON.stringify(justIn)) } catch { /* the Floor still lists them */ }
                  void stopCamera().then(() => onNavigate("loungeFloor"))
                }}
              >
                Seat them at the Floor
              </button>
            )}
            <button type="button" className={BTN_SMALL} onClick={() => setJustIn(null)}>Not now</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          {/* find someone */}
          {!one && !walkIn && result?.kind !== "many" && (
            <div className="space-y-3 rounded-lg border border-line bg-card p-4">
              {d.entryQr && (
                <div className="space-y-2">
                  <div ref={hostRef} id={HOST_ID} className={scanning ? "aspect-video w-full overflow-hidden rounded-md bg-black" : "hidden"} />
                  {scanning ? (
                    <button type="button" className={BTN} onClick={() => void stopCamera()}>Stop camera</button>
                  ) : (
                    <button type="button" className={BTN_PRIMARY} onClick={() => void startScan()}>Scan Member ID</button>
                  )}
                </div>
              )}
              {(d.entryPhone || d.entryWalkin) && (
                <div className="space-y-2">
                  {d.entryPhone && (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void stopCamera().then(() => look(query, "phone"))
                      }}
                    >
                      <input className={FIELD} placeholder={`Name, phone or member number (${formatMemberNo(7, settings.idPrefix)})`} value={query} onChange={(e) => setQuery(e.target.value)} />
                      <button type="submit" className={BTN} disabled={busy || !query.trim()}>Find</button>
                    </form>
                  )}
                  {d.entryWalkin && (
                    <button type="button" className={BTN_SMALL} onClick={() => { void stopCamera(); setWalkIn({ name: "", phone: "", rulesAgreed: false }) }}>
                      Register a walk-in
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {result?.kind === "many" && (
            <div className="space-y-2 rounded-lg border border-line bg-card p-4">
              <p className="text-sm font-medium text-ink">Who is this?</p>
              <ul className="divide-y divide-line">
                {result.options.map((o) => (
                  <li key={o.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-ink">{o.name} <span className="text-ink-muted">{formatMemberNo(o.memberNo, settings.idPrefix)}{o.phone ? ` · ${o.phone}` : ""}</span></span>
                    <button type="button" className={BTN_SMALL} disabled={busy} onClick={async () => {
                      const r = await doorPick({ memberId: o.id })
                      if (r.ok) setResult(r.result); else setBanner({ kind: "bad", text: r.error })
                    }}>Select</button>
                  </li>
                ))}
              </ul>
              <button type="button" className={BTN_SMALL} onClick={reset}>Back</button>
            </div>
          )}

          {walkIn && (
            <div className="space-y-3 rounded-lg border border-line bg-card p-4">
              <p className="text-sm font-medium text-ink">Register a walk-in</p>
              <Field label="Full name"><input className={FIELD} value={walkIn.name} onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })} /></Field>
              <Field label="Phone (WhatsApp number)"><input className={FIELD} inputMode="tel" value={walkIn.phone} onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value })} placeholder="072 123 4567" /></Field>
              <p className="text-xs text-ink-muted">You confirm they are {settings.minAge} or older. You still check their ID on the next screen.</p>
              {settings.rulesText && (
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={walkIn.rulesAgreed} onChange={(e) => setWalkIn({ ...walkIn, rulesAgreed: e.target.checked })} />
                  They have read and agreed to the house rules
                </label>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className={BTN_PRIMARY}
                  disabled={busy || !walkIn.name.trim() || !walkIn.phone.trim()}
                  onClick={async () => {
                    setBusy(true); setBanner(null)
                    try {
                      const r = await doorRegisterWalkIn(walkIn)
                      if (!r.ok) { setBanner({ kind: "bad", text: r.error }); return }
                      const p = await doorPick({ memberId: r.memberId })
                      setWalkIn(null); setMethod("walkin")
                      if (p.ok) setResult(p.result); else setBanner({ kind: "bad", text: p.error })
                    } catch { setBanner({ kind: "bad", text: "Something went wrong reaching the server." }) } finally { setBusy(false) }
                  }}
                >
                  Continue
                </button>
                <button type="button" className={BTN} onClick={reset}>Cancel</button>
              </div>
            </div>
          )}

          {/* the person */}
          {one && v && (
            <div className="space-y-4 rounded-lg border border-line bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-semibold text-ink">{one.member.name}</h2>
                  <p className="text-sm text-ink-muted">
                    {[formatMemberNo(one.member.memberNo, settings.idPrefix), one.member.planName, one.member.expiresAt ? `Ends ${dateText(one.member.expiresAt, timezone)}` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {one.member.insideSince && <span className="rounded-full bg-tint px-3 py-1 text-xs font-medium text-ink">Already inside</span>}
              </div>

              <ul className="divide-y divide-line rounded-md border border-line">
                {v.checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className={`w-5 text-center font-bold ${CHECK_CLASS[c.state]}`}>{CHECK_MARK[c.state]}</span>
                    <span className="text-ink">{c.label}</span>
                  </li>
                ))}
              </ul>
              {v.blockers.map((b) => <p key={b.code} className="text-sm font-medium text-danger">{b.text}</p>)}
              {v.warnings.map((w) => <p key={w} className="text-sm text-accent">{w}</p>)}

              {needsId && !one.member.idVerified && (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-tint p-3">
                  <select className={`${FIELD} !w-52`} value={verifyKind} onChange={(e) => setVerifyKind(e.target.value as IdCheckKind)} aria-label="Kind of ID checked">
                    {ID_CHECK_KINDS.map((k) => <option key={k} value={k}>{ID_CHECK_LABEL[k]}</option>)}
                  </select>
                  <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act(() => verifyMemberId({ memberId: one.member.id, kind: verifyKind }), "ID verified.", "stay")}>
                    I checked their ID
                  </button>
                </div>
              )}

              {refusing ? (
                <div className="space-y-2">
                  <Field label="Reason">
                    <select className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)}>
                      <option value="">Pick a reason…</option>
                      {d.refusalReasons.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </Field>
                  <div className="flex gap-2">
                    <button type="button" className={BTN_PRIMARY} disabled={busy || !reason} onClick={() => void act(() => doorRefuse({ memberId: one.member.id, reason, method }), "Entry refused and logged.")}>Confirm refusal</button>
                    <button type="button" className={BTN} onClick={() => setRefusing(false)}>Back</button>
                  </div>
                </div>
              ) : overriding ? (
                <div className="space-y-2">
                  <Field label="Why are you letting them in anyway?">
                    <input className={FIELD} maxLength={200} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                  </Field>
                  <div className="flex gap-2">
                    <button type="button" className={BTN_PRIMARY} disabled={busy || !overrideReason.trim()} onClick={() => void act(async () => { const r = await doorAdmit({ memberId: one.member.id, method, override: true, overrideReason }); if (r.ok) setJustIn({ id: one.member.id, name: one.member.name }); return r }, `${one.member.name} is in (override logged).`)}>Let them in</button>
                    <button type="button" className={BTN} onClick={() => setOverriding(false)}>Back</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {v.admit && !one.member.insideSince && (
                    <button type="button" className={`${BTN_PRIMARY} !px-6 !py-3 text-base`} disabled={busy} onClick={() => void act(async () => { const r = await doorAdmit({ memberId: one.member.id, method }); if (r.ok) setJustIn({ id: one.member.id, name: one.member.name }); return r }, `Welcome, ${one.member.name.split(" ")[0]}.`)}>
                      {d.checkInLabel}
                    </button>
                  )}
                  {!v.admit && !stuck && d.allowOverride && !one.member.insideSince && (
                    <button type="button" className={BTN} disabled={busy} onClick={() => setOverriding(true)}>Let in anyway…</button>
                  )}
                  <button type="button" className={BTN} disabled={busy} onClick={() => setRefusing(true)}>{d.refuseLabel}</button>
                  <button type="button" className={BTN_SMALL} onClick={reset}>Next person</button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* capacity + who is inside */}
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-card p-4">
            <p className="text-xs font-semibold text-ink-muted">INSIDE NOW</p>
            <p className="mt-1 text-4xl font-semibold text-ink">
              {inside}
              {cap !== null && <span className="text-xl text-ink-muted"> / {cap}</span>}
            </p>
            {cap !== null && (
              <div className="mt-3 h-2 rounded bg-tint"><div className={`h-2 rounded ${pct >= 100 ? "bg-danger" : "bg-success"}`} style={{ width: `${pct}%` }} /></div>
            )}
            <p className="mt-2 text-xs text-ink-muted">Today: {state?.admittedToday ?? 0} let in, {state?.refusedToday ?? 0} refused.</p>
          </div>
          <div className="rounded-lg border border-line bg-card">
            <p className="px-4 pt-3 text-xs font-semibold text-ink-muted">PEOPLE INSIDE</p>
            {!state || state.inside.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-ink-muted">No one yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {state.inside.map((p: DoorInside) => (
                  <li key={p.checkinId} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                    <span className="min-w-0 truncate text-ink">
                      {p.name} {p.memberNo !== null && <span className="text-ink-muted">{formatMemberNo(p.memberNo, settings.idPrefix)}</span>}
                      {p.guests.some((g) => g.checkedOutAt === null) && <span className="text-ink-muted"> +{p.guests.filter((g) => g.checkedOutAt === null).length} {p.guests.filter((g) => g.checkedOutAt === null).length === 1 ? "guest" : "guests"}</span>}
                    </span>
                    <span className="flex shrink-0 gap-2">
                      {settings.door.guestsAllowed && p.memberId && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => setGuestFor(p.checkinId)}>Guests</button>}
                      <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void act(() => doorCheckOut({ checkinId: p.checkinId }), `${p.name} checked out.`, "stay")}>Check out</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <LoungeGuestPanel
        person={state?.inside.find((p) => p.checkinId === guestFor) ?? null}
        settings={settings}
        onClose={() => setGuestFor(null)}
        onChanged={() => void refreshState()}
      />
    </div>
  )
}
