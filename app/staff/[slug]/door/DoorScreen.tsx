"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { ID_CHECK_KINDS, ID_CHECK_LABEL } from "@/app/admin/lounge/lounge-types"
import { preloadQrLibrary, startCamera, type CameraHandle } from "@/lib/scanner/camera"
import { checkIdAtDoor, checkOutPerson, findPerson, letIn, loadDoor, pickPerson, registerAtDoor, turnAway } from "./actions"
import type { Done, DoorRules, Fail, Found, IdKind, Inside, Lookup, Method } from "./types"

const REFRESH_MS = 20_000
const HOST_ID = "st-scan-host"
const MARK = { ok: "✓", warn: "!", fail: "✕" } as const

type Banner = { ok: boolean; text: string } | null

function Pin({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input type="password" inputMode="numeric" autoComplete="off" maxLength={20} aria-label="Your clock-in PIN" placeholder="Your PIN" value={value} onChange={(e) => onChange(e.target.value)} />
  )
}

export function DoorScreen({ slug, home, initialRules, initialInside }: { slug: string; home: string; initialRules: DoorRules; initialInside: Inside }) {
  const [rules, setRules] = useState(initialRules)
  const [inside, setInside] = useState(initialInside)
  const [result, setResult] = useState<Lookup | null>(null)
  const [method, setMethod] = useState<Method>("phone")
  const [query, setQuery] = useState("")
  const [banner, setBanner] = useState<Banner>(null)
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<"walkin" | "refuse" | "override" | null>(null)
  const [pin, setPin] = useState("")
  const [reason, setReason] = useState("")
  const [idKind, setIdKind] = useState<IdKind>("sa_id")
  const [person, setPerson] = useState({ name: "", phone: "", rulesAgreed: false })
  const [scanning, setScanning] = useState(false)
  const camera = useRef<CameraHandle | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)

  const bad = useCallback(
    (res: Fail) => {
      if (res.signedOut) return window.location.replace(home)
      setBanner({ ok: false, text: res.error })
    },
    [home],
  )

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible") return
    try {
      const res = await loadDoor(slug)
      if (res.ok) {
        setRules(res.rules)
        setInside(res.inside)
      } else if (res.signedOut) window.location.replace(home)
    } catch {
      // the next refresh will try again
    }
  }, [slug, home])

  const stopCamera = useCallback(async () => {
    const c = camera.current
    camera.current = null
    setScanning(false)
    if (c) await c.stop().catch(() => {})
  }, [])

  useEffect(() => {
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
      void stopCamera()
    }
  }, [refresh, stopCamera])

  /** One thing at a time, with the same error handling for every button. */
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setBanner(null)
    try {
      await work()
    } catch {
      setBanner({ ok: false, text: "Couldn't reach the server. Check your connection." })
    }
    busyRef.current = false
    setBusy(false)
  }

  function reset() {
    setResult(null)
    setPanel(null)
    setPin("")
    setReason("")
    setQuery("")
    setPerson({ name: "", phone: "", rulesAgreed: false })
  }

  function show(res: Found) {
    if (!res.ok) return bad(res)
    if (res.result.kind === "none") return setBanner({ ok: false, text: "No member found for that." })
    setPanel(null)
    setPin("")
    setResult(res.result)
  }

  const look = (q: string, m: Method) =>
    run(async () => {
      setMethod(m)
      show(await findPerson(slug, q))
    })

  async function startScan() {
    if (camera.current || !host.current) return
    setBanner(null)
    try {
      setScanning(true)
      await preloadQrLibrary().catch(() => {})
      camera.current = await startCamera({
        host: host.current,
        hostId: HOST_ID,
        facing: "environment",
        onCode: (text) => {
          if (busyRef.current || !camera.current) return
          void stopCamera().then(() => look(text, "qr"))
        },
      })
    } catch (e) {
      setScanning(false)
      setBanner({ ok: false, text: e instanceof Error ? e.message : "Couldn't open the camera." })
    }
  }

  /** An entry decision: show the answer, then go back to the start for the next person. */
  const decide = (action: () => Promise<Done>, text: string) =>
    run(async () => {
      const res = await action()
      setPin("")
      if (!res.ok) return bad(res)
      reset()
      setBanner({ ok: true, text })
      await refresh()
    })

  const one = result?.kind === "one" ? result : null
  const stuck = one ? one.verdict.blockers.some((b) => !b.overridable) : false
  const needsId = one ? one.verdict.blockers.some((b) => b.code === "id") : false

  return (
    <>
      <p className="st-counts">
        <span><b>{inside.insideCount}{inside.capacity !== null && `/${inside.capacity}`}</b>Inside</span>
        <span><b>{inside.admittedToday}</b>Let in today</span>
        <span><b>{inside.refusedToday}</b>Refused</span>
      </p>
      {banner && <p role="alert" className="st-banner" data-ok={banner.ok}>{banner.text}</p>}

      <div ref={host} id={HOST_ID} className={scanning ? "st-camera" : "st-hidden"} />

      {!result && panel !== "walkin" && (
        <div className="st-card">
          {rules.scan &&
            (scanning ? (
              <button type="button" className="st-plain" onClick={() => void stopCamera()}>Stop camera</button>
            ) : (
              <button type="button" className="st-big" onClick={() => void startScan()}>Scan Member ID</button>
            ))}
          {rules.search && (
            <form className="st-row" onSubmit={(e: FormEvent) => { e.preventDefault(); void stopCamera().then(() => look(query, "phone")) }}>
              <input type="search" aria-label="Name, phone or member number" placeholder="Name, phone or number" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button type="submit" disabled={busy || !query.trim()}>Find</button>
            </form>
          )}
          {rules.walkIn && (
            <button type="button" className="st-plain" onClick={() => { void stopCamera(); setBanner(null); setPanel("walkin") }}>Register a walk-in</button>
          )}
        </div>
      )}

      {panel === "walkin" && (
        <form
          className="st-card"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            void run(async () => {
              const res = await registerAtDoor(slug, person, pin)
              setPin("")
              if (!res.ok) return bad(res)
              setMethod("walkin")
              show(await pickPerson(slug, res.memberId))
            })
          }}
        >
          <h2>Register a walk-in</h2>
          <input aria-label="Full name" placeholder="Full name" value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} />
          <input type="tel" aria-label="Phone (WhatsApp number)" placeholder="Phone, 072 123 4567" value={person.phone} onChange={(e) => setPerson({ ...person, phone: e.target.value })} />
          <p>You confirm they are {rules.minAge} or older. You still check their ID on the next screen.</p>
          {rules.hasHouseRules && (
            <label className="st-check">
              <input type="checkbox" checked={person.rulesAgreed} onChange={(e) => setPerson({ ...person, rulesAgreed: e.target.checked })} />
              They have read and agreed to the house rules
            </label>
          )}
          <Pin value={pin} onChange={setPin} />
          <button type="submit" disabled={busy || !person.name.trim() || !person.phone.trim() || !pin}>Continue</button>
          <button type="button" className="st-plain" onClick={reset}>Cancel</button>
        </form>
      )}

      {result?.kind === "many" && (
        <div className="st-card">
          <h2>Who is this?</h2>
          {result.options.map((o) => (
            <button key={o.id} type="button" className="st-plain" disabled={busy} onClick={() => void run(async () => show(await pickPerson(slug, o.id)))}>
              {o.name} · {o.memberNo}{o.phoneEnd && ` · …${o.phoneEnd}`}
            </button>
          ))}
          <button type="button" className="st-plain" onClick={reset}>Back</button>
        </div>
      )}

      {one && (
        <div className="st-card st-person" data-admit={one.verdict.admit && !one.person.inside}>
          <h2>{one.person.name}</h2>
          <p>{[one.person.memberNo, one.person.plan, one.person.inside ? "Already inside" : null].filter(Boolean).join(" · ")}</p>
          <ul className="st-checks">
            {one.verdict.checks.map((c) => <li key={c.label} data-state={c.state}><b>{MARK[c.state]}</b>{c.label}</li>)}
          </ul>
          {one.verdict.blockers.map((b) => <p key={b.code} className="st-bad">{b.text}</p>)}
          {one.verdict.warnings.map((w) => <p key={w}>{w}</p>)}

          {needsId && !one.person.idVerified && !panel && (
            <form
              className="st-idcheck"
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                void run(async () => {
                  const res = await checkIdAtDoor(slug, one.person.id, idKind, pin)
                  setPin("")
                  if (!res.ok) return bad(res)
                  setBanner({ ok: true, text: "ID verified." })
                  const again = await pickPerson(slug, one.person.id)
                  if (again.ok) setResult(again.result)
                })
              }}
            >
              <select aria-label="Kind of ID checked" value={idKind} onChange={(e) => setIdKind(e.target.value as IdKind)}>
                {ID_CHECK_KINDS.map((k) => <option key={k} value={k}>{ID_CHECK_LABEL[k]}</option>)}
              </select>
              <Pin value={pin} onChange={setPin} />
              <button type="submit" disabled={busy || !pin}>I checked their ID</button>
            </form>
          )}

          {panel === "refuse" ? (
            <>
              <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">Pick a reason…</option>
                {rules.refusalReasons.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <button type="button" className="st-danger" disabled={busy || !reason} onClick={() => void decide(() => turnAway(slug, one.person.id, method, reason), "Entry refused and logged.")}>Confirm refusal</button>
              <button type="button" className="st-plain" onClick={() => setPanel(null)}>Back</button>
            </>
          ) : panel === "override" ? (
            <>
              <input aria-label="Why are you letting them in anyway?" placeholder="Why let them in anyway?" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
              <Pin value={pin} onChange={setPin} />
              <button type="button" disabled={busy || !reason.trim() || !pin} onClick={() => void decide(() => letIn(slug, one.person.id, method, { reason, pin }), `${one.person.name} is in (override logged).`)}>Let them in</button>
              <button type="button" className="st-plain" onClick={() => { setPanel(null); setPin("") }}>Back</button>
            </>
          ) : (
            <>
              {one.verdict.admit && !one.person.inside && (
                <button type="button" className="st-big" disabled={busy} onClick={() => void decide(() => letIn(slug, one.person.id, method), `${one.person.name} is in.`)}>{rules.checkInLabel}</button>
              )}
              {!one.verdict.admit && !stuck && rules.allowOverride && !one.person.inside && (
                <button type="button" className="st-plain" onClick={() => { setPanel("override"); setReason(""); setPin("") }}>Let in anyway…</button>
              )}
              <button type="button" className="st-plain" onClick={() => { setPanel("refuse"); setReason("") }}>{rules.refuseLabel}</button>
              <button type="button" className="st-plain" onClick={reset}>Next person</button>
            </>
          )}
        </div>
      )}

      {inside.people.length > 0 && <h2>People inside</h2>}
      {inside.people.map((p) => (
        <div key={p.checkinId} className="st-card st-inside">
          <span>{p.name}{p.guests > 0 && ` +${p.guests} ${p.guests === 1 ? "guest" : "guests"}`}</span>
          <button type="button" className="st-plain" disabled={busy} onClick={() => void run(async () => {
            const res = await checkOutPerson(slug, p.checkinId)
            if (!res.ok) bad(res)
            else setBanner({ ok: true, text: `${p.name} checked out.` })
            await refresh()
          })}>Check out</button>
        </div>
      ))}
    </>
  )
}
