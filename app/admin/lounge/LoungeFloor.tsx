// app/admin/lounge/LoungeFloor.tsx
//
// The Floor: every pod at a glance with live countdowns. Start a timed session for someone who is inside,
// extend or end it, add hire items, mark it paid, and run the cleaning gate (a pod stays blocked after a
// session until it is sanitised). The server enforces every rule; this screen only shows and asks.
// Refreshes every 15 seconds; the countdowns tick locally from the server's clock, not the device's.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { loadLoungeSettings } from "./lounge-actions"
import {
  addSessionItem, endSession, extendSession, loadFloor, logTimeCheck, markPodSanitised, removeSessionItem, setPodService, settleSession, startSession,
} from "./lounge-floor-actions"
import { billableMinutes, round2, timeCharge as chargeFor } from "./lounge-billing"
import { DEFAULT_PAYMENT_METHOD, PAYMENT_METHODS } from "../shisha/shisha-types"
import { LoungeClosePanel } from "./LoungeClosePanel"
import { LoungeDisplayDrawer } from "./LoungeDisplayDrawer"
import { LoungeFloorSetup } from "./LoungeFloorSetup"
import { LoungePodShisha } from "./LoungePodShisha"
import {
  DEFAULT_LOUNGE_SETTINGS, SEAT_HANDOFF_KEY, formatMemberNo, minutesText, type FloorPod, type FloorState, type LoungePermissions, type LoungeSettings,
} from "./lounge-types"
import { BTN, BTN_PRIMARY, BTN_SMALL, FIELD, Field, money } from "./lounge-ui"

type Result = { ok: true } | { ok: false; error: string }
type Mode = "start" | "items" | "shisha" | "clean" | "service"

const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => `${p[0].toUpperCase()}.`).join("")

export function LoungeFloor({ permissions, currency }: { permissions: LoungePermissions; currency: string }) {
  const canManage = permissions.manage
  const [settings, setSettings] = useState<LoungeSettings>(DEFAULT_LOUNGE_SETTINGS)
  const [state, setState] = useState<FloorState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [skew, setSkew] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null)
  const [openPod, setOpenPod] = useState<{ id: string; mode: Mode } | null>(null)
  const [setupOpen, setSetupOpen] = useState(false)
  const [tvOpen, setTvOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  // Sent over from the Door right after a check-in: "seat this person first".
  const [seating, setSeating] = useState<{ id: string; name: string } | null>(null)
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SEAT_HANDOFF_KEY)
      if (!raw) return
      window.sessionStorage.removeItem(SEAT_HANDOFF_KEY)
      const v = JSON.parse(raw) as { id?: unknown; name?: unknown }
      if (typeof v.id === "string" && typeof v.name === "string") setSeating({ id: v.id, name: v.name })
    } catch {
      // nothing to hand over
    }
  }, [])

  // inline forms
  const [memberId, setMemberId] = useState("")
  const [minutes, setMinutes] = useState("")
  const [itemId, setItemId] = useState("")
  const [qty, setQty] = useState("1")
  const [guests, setGuests] = useState("0")
  const [ticked, setTicked] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [payWith, setPayWith] = useState<Record<string, string>>({})

  const refresh = useCallback(async () => {
    try {
      const res = await loadFloor()
      if (res.ok) {
        setState(res.state)
        setSkew(Date.parse(res.state.serverNow) - Date.now())
        setError(null)
      } else setError(res.error)
    } catch {
      setError("Couldn't reach the server.")
    }
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      const s = await loadLoungeSettings().catch(() => null)
      if (alive && s && s.ok) setSettings(s.settings)
      await refresh()
    })()
    const poll = setInterval(() => void refresh(), 15_000)
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      alive = false
      clearInterval(poll)
      clearInterval(tick)
    }
  }, [refresh])

  const floor = settings.floor
  const labels = settings.labels
  const serverNow = now + skew

  async function run(fn: () => Promise<Result>, done: string, close = true) {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn()
      if (r.ok) {
        setMsg({ kind: "ok", text: done })
        if (close) setOpenPod(null)
        if (seating && memberId === seating.id) setSeating(null)
        await refresh()
        setTimeout(() => setMsg((m) => (m?.kind === "ok" ? null : m)), 3500)
      } else setMsg({ kind: "bad", text: r.error })
    } catch {
      setMsg({ kind: "bad", text: "Something went wrong reaching the server." })
    } finally {
      setBusy(false)
    }
  }

  function open(pod: FloorPod, mode: Mode) {
    setMsg(null)
    setOpenPod({ id: pod.id, mode })
    const first = mode === "start" && seating ? state?.inside.find((m) => m.memberId === seating.id && !m.seated) : undefined
    setMemberId(first ? first.memberId : "")
    setGuests(String(first?.guestsInside ?? 0))
    setMinutes(String(floor.defaultMinutes))
    setItemId("")
    setQty("1")
    setTicked([])
    setNote("")
  }

  const sorted = useMemo(() => {
    if (!state) return []
    const left = (p: FloorPod) => (p.session ? Date.parse(p.session.endsAt) : Number.POSITIVE_INFINITY)
    return [...state.pods].sort((a, b) => (floor.sortBy === "urgency" ? left(a) - left(b) || a.code.localeCompare(b.code, undefined, { numeric: true }) : a.code.localeCompare(b.code, undefined, { numeric: true })))
  }, [state, floor.sortBy])

  if (!state) return <p className="py-16 text-center text-sm text-ink-muted">{error ?? "Loading…"}</p>

  const groups: Array<{ key: string; title: string; note: string; pods: FloorPod[] }> = []
  for (const z of state.zones) {
    const zp = sorted.filter((p) => p.zoneId === z.id)
    const running = zp.filter((p) => p.session).length
    if (zp.length > 0 || canManage) groups.push({ key: z.id, title: z.name, note: `${z.smoking ? "Smoking" : "Non-smoking"}${z.sessionLimit ? ` · ${running} of ${z.sessionLimit} sessions` : ""}${z.isActive ? "" : " · closed"}`, pods: zp })
  }
  const loose = sorted.filter((p) => !p.zoneId || !state.zones.some((z) => z.id === p.zoneId))
  if (loose.length > 0) groups.push({ key: "none", title: state.zones.length ? "Other" : labels.pod + "s", note: "", pods: loose })

  const seatable = state.inside.filter((m) => !m.seated && m.sessionsThisVisit < floor.maxSessionsPerVisit)
  const nameOf = (n: string) => (floor.showNames ? n : initials(n))

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-1 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-admin-serif)] text-2xl text-ink">Floor</h1>
          <p className="text-sm text-ink-muted">{state.inside.length} {state.inside.length === 1 ? "member" : "members"} inside, {state.inside.filter((m) => m.seated).length} seated.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={BTN} onClick={() => void refresh()}>Refresh</button>
          {canManage && <button type="button" className={BTN} onClick={() => setSetupOpen(true)}>Floor setup</button>}
          {canManage && <button type="button" className={BTN} onClick={() => setTvOpen(true)}>TV display</button>}
          <button type="button" className={BTN} onClick={() => setCloseOpen(true)}>Close for the night</button>
        </div>
      </div>

      {seating && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-ink">
          <span>Seating <strong>{floor.showNames ? seating.name : initials(seating.name)}</strong>: press <strong>Start session</strong> on a free {labels.pod.toLowerCase()}.</span>
          <button type="button" className={BTN_SMALL} onClick={() => setSeating(null)}>Dismiss</button>
        </div>
      )}
      {floor.billPodTime && state.peakFactorNow > 1 && (
        <p className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-ink">Peak rates are on right now (×{state.peakFactorNow}). New sessions are charged at the peak rate for their whole length.</p>
      )}
      {error && <p className="text-sm text-accent">{error}</p>}
      {msg && <p role="status" className={`rounded-md border border-line bg-card px-3 py-2 text-sm ${msg.kind === "ok" ? "text-success" : "text-accent"}`}>{msg.text}</p>}

      {state.pods.length === 0 && (
        <p className="rounded-lg border border-line bg-card px-4 py-12 text-center text-sm text-ink-muted">
          No {labels.pod.toLowerCase()}s yet. {canManage ? "Open Floor setup to add your first one." : "Ask the owner to set them up."}
        </p>
      )}

      {groups.map((g) => (
        <section key={g.key} className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-ink">{g.title}</h2>
            {g.note && <span className="text-xs text-ink-muted">{g.note}</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.pods.map((p) => {
              const s = p.session
              const msLeft = s ? Date.parse(s.endsAt) - serverNow : 0
              const over = Boolean(s) && msLeft < 0
              const warn = Boolean(s) && !over && floor.warnMinutes > 0 && msLeft <= floor.warnMinutes * 60_000
              const checkDue = Boolean(s) && floor.timeCheckHours > 0 && serverNow - Date.parse(s!.lastTimeCheckAt ?? s!.startedAt) >= floor.timeCheckHours * 3_600_000
              const isOpen = openPod?.id === p.id
              const status = s ? (over ? "Over time" : "In session") : p.status === "cleaning" ? "Needs cleaning" : p.status === "out_of_service" ? "Out of service" : p.isActive ? "Free" : "Not in use"
              const pill = s ? (over ? "bg-danger text-on-color" : warn ? "bg-accent text-on-color" : "bg-success/10 text-success") : p.status === "cleaning" ? "bg-accent text-on-color" : "bg-tint text-ink-muted"
              return (
                <div key={p.id} className={`space-y-2 rounded-lg border bg-card p-4 ${over ? "border-danger" : warn ? "border-accent" : "border-line"} ${warn || over ? "motion-safe:animate-pulse" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-base font-semibold text-ink">{p.code} <span className="text-xs font-normal text-ink-muted">{p.seats} seats</span></p>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${pill}`}>{status}</span>
                  </div>

                  {s && (
                    <div className="space-y-1">
                      <p className="text-sm text-ink">{nameOf(s.memberName)}{s.memberNo !== null && <span className="text-ink-muted"> · {formatMemberNo(s.memberNo, settings.idPrefix)}</span>}</p>
                      <p className={`text-2xl font-semibold tabular-nums ${over ? "text-danger" : "text-ink"}`}>{over ? `Over by ${minutesText(-msLeft)}` : `${minutesText(msLeft)} left`}</p>
                      <p className="text-xs text-ink-muted">Started {minutesText(serverNow - Date.parse(s.startedAt))} ago{s.extensions > 0 ? ` · extended ${s.extensions}×` : ""}{s.partySize > 1 ? ` · party of ${s.partySize}` : ""}</p>
                      {checkDue && <p className="text-xs font-medium text-accent">Time to check on the guests (offer water)</p>}
                      {(s.items.length > 0 || s.timeCharge > 0) && (
                        <p className="text-xs text-ink-muted">{[s.timeCharge > 0 ? `Pod time ${money(s.timeCharge, currency)}` : null, ...s.items.map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`)].filter(Boolean).join(", ")} · {money(s.total, currency)}</p>
                      )}
                      {s.hookahs.map((h) => (
                        <p key={h.id} className="text-xs text-ink-muted">{h.code} {h.live ? "running" : "ended"} · {money(h.amount, currency)} {h.paid ? "paid" : "on this bill"}</p>
                      ))}
                    </div>
                  )}
                  {!s && p.status === "out_of_service" && p.statusNote && <p className="text-xs text-ink-muted">{p.statusNote}</p>}
                  {p.unsettled && (() => {
                    const bill = p.unsettled
                    const dueHookahs = bill.hookahs.filter((h) => !h.paid)
                    const due = round2(bill.total + dueHookahs.reduce((n, h) => n + h.amount, 0))
                    const running = dueHookahs.filter((h) => h.live)
                    const method = payWith[bill.id] ?? DEFAULT_PAYMENT_METHOD
                    return (
                      <div className="space-y-2 rounded-md bg-tint px-3 py-2 text-xs text-ink">
                        <p className="font-medium">{nameOf(bill.memberName)}: {money(due, currency)} unpaid</p>
                        {dueHookahs.length > 0 && (
                          <p className="text-ink-muted">{[`Pod and items ${money(bill.total, currency)}`, ...dueHookahs.map((h) => `${h.code} ${money(h.amount, currency)}`)].join(", ")}</p>
                        )}
                        {running.length > 0 && <p className="text-accent">End {running.map((h) => h.code).join(", ")} in the Shisha tab first.</p>}
                        <div className="flex items-center justify-end gap-2">
                          {dueHookahs.length > 0 && (
                            <select className={`${FIELD} !w-28`} aria-label="Paid by" value={method} onChange={(e) => setPayWith({ ...payWith, [bill.id]: e.target.value })}>
                              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                          )}
                          <button type="button" className={BTN_SMALL} disabled={busy || running.length > 0} onClick={() => void run(() => settleSession({ sessionId: bill.id, paymentMethod: method }), "Marked paid.", false)}>Mark paid</button>
                        </div>
                      </div>
                    )
                  })()}

                  {/* actions */}
                  <div className="flex flex-wrap gap-2">
                    {s && (
                      <>
                        <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void run(() => extendSession({ sessionId: s.id }), `Added ${floor.extendStepMinutes} minutes.`, false)}>+{floor.extendStepMinutes} min</button>
                        <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => open(p, "items")}>Items</button>
                        <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => open(p, "shisha")}>Add shisha</button>
                        {checkDue && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void run(() => logTimeCheck({ sessionId: s.id }), "Check logged.", false)}>Checked</button>}
                        <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => window.confirm(s.hookahs.some((h) => h.live) ? `A hookah is still running in ${p.code}. Ending the pod session does not end it. End anyway?` : `End the session in ${p.code}?`) && void run(() => endSession({ sessionId: s.id }), "Session ended.", false)}>End</button>
                      </>
                    )}
                    {!s && p.isActive && p.status === "free" && <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => open(p, "start")}>Start session</button>}
                    {!s && p.status === "cleaning" && <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => open(p, "clean")}>Mark sanitised</button>}
                    {!s && p.status === "out_of_service" && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void run(() => setPodService({ podId: p.id, outOfService: false }), floor.requireSanitise ? "Back in service. It still needs sanitising." : "Back in service.", false)}>Back in service</button>}
                    {!s && p.isActive && p.status !== "out_of_service" && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => open(p, "service")}>Out of service…</button>}
                  </div>

                  {/* inline panels */}
                  {isOpen && openPod?.mode === "start" && (
                    <div className="space-y-2 rounded-md border border-line p-3">
                      {seatable.length === 0 ? (
                        <p className="text-sm text-ink-muted">No one is waiting for a {labels.pod.toLowerCase()}. Check people in at the Door first.</p>
                      ) : (
                        <>
                          <Field label="Who is sitting here?">
                            <select className={FIELD} value={memberId} onChange={(e) => { setMemberId(e.target.value); setGuests(String(seatable.find((m) => m.memberId === e.target.value)?.guestsInside ?? 0)) }}>
                              <option value="">Pick…</option>
                              {seatable.map((m) => <option key={m.memberId} value={m.memberId}>{nameOf(m.name)} ({formatMemberNo(m.memberNo, settings.idPrefix)})</option>)}
                            </select>
                          </Field>
                          <Field label="Minutes"><input type="number" min={15} max={600} className={FIELD} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
                          {(seatable.find((m) => m.memberId === memberId)?.guestsInside ?? 0) > 0 && (
                            <Field label="Guests sitting with them" hint={`Fits ${p.seats} in this ${labels.pod.toLowerCase()}, them included.`}>
                              <input type="number" min={0} max={Math.min(seatable.find((m) => m.memberId === memberId)?.guestsInside ?? 0, p.seats - 1)} className={FIELD} value={guests} onChange={(e) => setGuests(e.target.value)} />
                            </Field>
                          )}
                          {floor.billPodTime && p.baseRate !== null && Number(minutes) >= 15 && (() => {
                            const rate = round2(p.baseRate * state.peakFactorNow)
                            const billed = billableMinutes({ plannedMinutes: Number(minutes), extendedMinutes: 0, startedAt: 0, endsAt: 0, endedAt: null, floor })
                            return <p className="text-xs text-ink-muted">{money(rate, currency)} an hour{state.peakFactorNow > 1 ? " (peak)" : ""} · {money(chargeFor(rate, billed), currency)} for {billed} minutes, plus anything added.</p>
                          })()}
                          <div className="flex gap-2">
                            <button type="button" className={BTN_PRIMARY} disabled={busy || !memberId || !minutes} onClick={() => void run(() => startSession({ podId: p.id, memberId, minutes: Number(minutes), guests: Number(guests) || 0 }), `Session started in ${p.code}.`)}>Start</button>
                            <button type="button" className={BTN} onClick={() => setOpenPod(null)}>Cancel</button>
                          </div>
                        </>
                      )}
                      {seatable.length === 0 && <button type="button" className={BTN_SMALL} onClick={() => setOpenPod(null)}>Close</button>}
                    </div>
                  )}

                  {isOpen && openPod?.mode === "items" && s && (
                    <div className="space-y-2 rounded-md border border-line p-3">
                      {s.timeCharge > 0 && s.ratePerHour !== null && (
                        <p className="flex items-center justify-between text-sm text-ink">
                          <span>Pod time <span className="text-ink-muted">{money(s.ratePerHour, currency)}/hour, {minutesText((s.plannedMinutes + s.extendedMinutes) * 60_000)} booked</span></span>
                          <span>{money(s.timeCharge, currency)}</span>
                        </p>
                      )}
                      {s.items.length > 0 && (
                        <ul className="divide-y divide-line text-sm">
                          {s.items.map((i) => (
                            <li key={i.id} className="flex items-center justify-between py-1.5">
                              <span className="text-ink">{i.name}{i.qty > 1 ? ` ×${i.qty}` : ""} <span className="text-ink-muted">{money(i.unitPrice * i.qty, currency)}</span></span>
                              <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void run(() => removeSessionItem({ rowId: i.id }), "Removed.", false)}>Remove</button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {state.items.filter((i) => i.isActive).length === 0 ? (
                        <p className="text-sm text-ink-muted">No hire items yet.{canManage ? " Add some in Floor setup." : ""}</p>
                      ) : (
                        <div className="flex flex-wrap items-end gap-2">
                          <select className={`${FIELD} !w-48`} value={itemId} onChange={(e) => setItemId(e.target.value)} aria-label="Item">
                            <option value="">Add an item…</option>
                            {state.items.filter((i) => i.isActive).map((i) => <option key={i.id} value={i.id}>{i.name} · {money(i.price, currency)}</option>)}
                          </select>
                          <input type="number" min={1} max={99} className={`${FIELD} !w-20`} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Quantity" />
                          <button type="button" className={BTN_PRIMARY} disabled={busy || !itemId} onClick={() => void run(() => addSessionItem({ sessionId: s.id, itemId, qty: Number(qty) || 1 }), "Added.", false)}>Add</button>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-sm text-ink">Total {money(s.total + s.hookahs.filter((h) => !h.paid).reduce((n, h) => n + h.amount, 0), currency)}</span>
                        <button type="button" className={BTN_SMALL} onClick={() => setOpenPod(null)}>Done</button>
                      </div>
                    </div>
                  )}

                  {isOpen && openPod?.mode === "shisha" && s && (
                    <LoungePodShisha sessionId={s.id} currency={currency} busy={busy} onCancel={() => setOpenPod(null)} onAdd={(fn) => void run(fn, `Hookah started in ${p.code}.`)} />
                  )}

                  {isOpen && openPod?.mode === "clean" && (
                    <div className="space-y-2 rounded-md border border-line p-3">
                      <ul className="space-y-1.5">
                        {floor.cleaningChecklist.map((c) => (
                          <li key={c}>
                            <label className="flex items-center gap-2 text-sm text-ink">
                              <input type="checkbox" checked={ticked.includes(c)} onChange={(e) => setTicked(e.target.checked ? [...ticked, c] : ticked.filter((x) => x !== c))} />
                              {c}
                            </label>
                          </li>
                        ))}
                      </ul>
                      <div className="flex gap-2">
                        <button type="button" className={BTN_PRIMARY} disabled={busy || (floor.requireAllChecklistItems && ticked.length < floor.cleaningChecklist.length)} onClick={() => void run(() => markPodSanitised({ podId: p.id, ticked }), `${p.code} is ready.`)}>Sanitised, ready for guests</button>
                        <button type="button" className={BTN} onClick={() => setOpenPod(null)}>Cancel</button>
                      </div>
                    </div>
                  )}

                  {isOpen && openPod?.mode === "service" && (
                    <div className="space-y-2 rounded-md border border-line p-3">
                      <Field label="What's wrong? (optional)"><input className={FIELD} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                      <div className="flex gap-2">
                        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void run(() => setPodService({ podId: p.id, outOfService: true, note }), `${p.code} is out of service.`)}>Take out of service</button>
                        <button type="button" className={BTN} onClick={() => setOpenPod(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}

      {state.inside.some((m) => !m.seated) && (
        <section className="rounded-lg border border-line bg-card p-4">
          <p className="text-xs font-semibold text-ink-muted">INSIDE, NOT SEATED</p>
          <p className="mt-1 text-sm text-ink">{state.inside.filter((m) => !m.seated).map((m) => nameOf(m.name)).join(", ")}</p>
        </section>
      )}

      <LoungeClosePanel
        open={closeOpen}
        floor={floor}
        currency={currency}
        canViewReport={canManage}
        onClose={() => setCloseOpen(false)}
        onClosed={() => {
          setMsg({ kind: "ok", text: "The lounge is closed for the night." })
          void refresh()
        }}
      />

      {canManage && <LoungeDisplayDrawer open={tvOpen} onClose={() => setTvOpen(false)} />}

      {canManage && (
        <LoungeFloorSetup
          open={setupOpen}
          zones={state.zones}
          pods={state.pods}
          items={state.items}
          labels={labels}
          currency={currency}
          onClose={() => setSetupOpen(false)}
          onChanged={() => void refresh()}
        />
      )}
    </div>
  )
}
