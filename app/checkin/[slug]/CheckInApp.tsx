"use client"

// Classic: counts and arrivals, camera opens on tap. Express: camera always on.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { startCamera, type CameraHandle } from "@/lib/scanner/camera"
import { feedback, unlockAudio } from "@/lib/scanner/feedback"
import { loadDay, scanBooking } from "./actions"
import { NOT_PAIRED, type Choice, type Day, type Outcome, type Shop } from "./types"

const STATE = { in: "In", due: "Due", unpaid: "Unpaid", other: "Check" }

export function CheckInApp({ shop }: { shop: Shop }) {
  const s = shop.settings
  const express = s.style === "express"
  const [day, setDay] = useState<Day | null>(null)
  const [staff, setStaff] = useState("")
  const [tab, setTab] = useState<"scan" | "activity" | "desk">("scan")
  const [camOn, setCamOn] = useState(express)
  const [facing, setFacing] = useState<"environment" | "user">(s.camera === "front" ? "user" : "environment")
  const [torch, setTorch] = useState(false)
  const [manual, setManual] = useState(false)
  const [code, setCode] = useState("")
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [error, setError] = useState("")
  const host = useRef<HTMLDivElement>(null)
  const camera = useRef<CameraHandle | null>(null)
  const busy = useRef(false)
  const held = useRef(false) // a result that must be tapped away
  const last = useRef({ code: "", at: 0 })

  const refresh = useCallback(async () => {
    try {
      const res = await loadDay(shop.slug, staff)
      if (res.ok) setDay(res.day)
      else if (res.error === NOT_PAIRED) window.location.reload()
    } catch {
      /* offline: keep the last numbers */
    }
  }, [shop.slug, staff])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), 8000)
    return () => clearInterval(id)
  }, [refresh])

  const submit = useCallback(async (value: string, typed: boolean, anyway = false) => {
    if (busy.current) return
    busy.current = true
    setError("")
    setChoices(null)
    try {
      const res = await scanBooking(shop.slug, value, typed, anyway)
      if (!res.ok) {
        if (res.error === NOT_PAIRED) return window.location.reload()
        setError(res.error)
        feedback(false, s.sound, s.vibrate)
      } else if ("choices" in res) {
        held.current = true
        setManual(false)
        setChoices(res.choices)
      } else {
        const good = res.outcome.verdict === "checked_in"
        held.current = !good
        setManual(false)
        setCode("")
        setOutcome(res.outcome)
        if (!express) setCamOn(false)
        feedback(good, s.sound, s.vibrate)
        void refresh()
      }
    } catch {
      setError("No connection. Try again.")
    } finally {
      busy.current = false
    }
  }, [shop.slug, s.sound, s.vibrate, express, refresh])

  const close = useCallback(() => {
    held.current = false
    last.current.at = Date.now()
    setOutcome(null)
    setChoices(null)
  }, [])

  useEffect(() => {
    if (!outcome) return
    const ms = outcome.verdict === "checked_in" ? (express ? s.successMs : 0) : s.refusalMs
    if (!ms) return
    const id = setTimeout(close, ms)
    return () => clearTimeout(id)
  }, [outcome, express, s.successMs, s.refusalMs, close])

  const scanning = camOn && tab === "scan"
  useEffect(() => {
    if (!scanning || !host.current) return
    let gone = false
    let handle: CameraHandle | null = null
    startCamera({
      host: host.current,
      hostId: "ci-reader",
      facing,
      onCode: (text) => {
        // Ignore the ticket that is still in front of the lens.
        const same = text === last.current.code && Date.now() - last.current.at < 3000
        if (same) last.current.at = Date.now()
        if (same || held.current || busy.current) return
        last.current = { code: text, at: Date.now() }
        void submit(text, false)
      },
    })
      .then((h) => (gone ? void h.stop() : void (camera.current = handle = h)))
      .catch(() => {
        setCamOn(false)
        setError("Couldn't open the camera. Allow camera access, or use manual entry.")
      })
    return () => {
      gone = true
      void handle?.stop()
      camera.current = null
    }
  }, [scanning, facing, submit])

  const openCamera = () => { unlockAudio(); setError(""); setCamOn(true) }
  const openManual = () => { unlockAudio(); held.current = true; setManual(true) }
  const send = (e: FormEvent) => { e.preventDefault(); void submit(code, true) }

  const staffPicker = (
    <select value={staff} onChange={(e) => setStaff(e.target.value)} aria-label="Show bookings for">
      <option value="">All staff</option>
      {day?.staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
  const counts = s.showCounts && day && (
    <div className="ci-counts">
      <div><b>{day.checkedIn}</b>Checked in</div>
      <div><b>{day.expected}</b>Still expected</div>
      <div><b>{day.refused}</b>Refused</div>
    </div>
  )
  const arrivals = (
    <ul className="ci-list">
      {day?.arrivals.length === 0 && <li>No bookings today.</li>}
      {day?.arrivals.map((a) => (
        <li key={a.reference}>
          <b>{a.time}</b>
          <span><strong>{a.name}</strong><small>{a.detail}</small></span>
          <em data-state={a.state}>{STATE[a.state]}</em>
        </li>
      ))}
    </ul>
  )

  return (
    <div className={express ? "ci-express" : "ci-classic"} onPointerDown={unlockAudio}>
      <header className="ci-head">
        {shop.logoUrl && <img src={shop.logoUrl} alt="" />}
        <div><h1>{shop.name}</h1><p>{s.wording.title}, {s.deskName}</p></div>
      </header>

      {!express && (
        <main className="ci-body">
          <div className="ci-card">{staffPicker}</div>
          {counts}
          {camOn && <><div ref={host} id="ci-reader" className="ci-cam" /><button type="button" onClick={() => setCamOn(false)}>Close camera</button></>}
          <div className="ci-row">
            {!camOn && <button type="button" className="ci-primary ci-big" onClick={openCamera}>{s.wording.scanButton}</button>}
            {s.allowManual && <button type="button" onClick={openManual}>Manual</button>}
          </div>
          {s.showFeed && <><h2>Today's arrivals</h2>{arrivals}</>}
        </main>
      )}

      {express && (
        <main className="ci-body">
          {tab === "scan" && (
            <>
              <div ref={host} id="ci-reader" className="ci-cam" />
              {counts}
              <p>Point at the booking QR code</p>
              {!camOn && <button type="button" onClick={openCamera}>Start camera</button>}
              <div className="ci-row">
                <button type="button" aria-pressed={torch} onClick={async () => { if (await camera.current?.setTorch(!torch)) setTorch(!torch) }}>Torch</button>
                {s.allowManual && <button type="button" className="ci-primary ci-big" onClick={openManual}>Manual entry</button>}
                <button type="button" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>Flip</button>
              </div>
            </>
          )}
          {tab === "activity" && <><h2>Today's arrivals</h2>{arrivals}</>}
          {tab === "desk" && <div className="ci-card"><h2>{s.deskName}</h2>{staffPicker}</div>}
          <nav className="ci-row">
            {(["scan", "activity", "desk"] as const).filter((t) => t !== "activity" || s.showFeed).map((t) => (
              <button key={t} type="button" aria-current={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </nav>
        </main>
      )}

      {error && <p className="ci-error" role="alert" onClick={() => setError("")}>{error}</p>}

      {manual && (
        <form className="ci-sheet" onSubmit={send}>
          <h2>Manual check-in</h2>
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} aria-label="Reference, ticket or phone" placeholder="Reference, ticket or phone" />
          <button type="submit" className="ci-primary" disabled={!code.trim()}>Check in</button>
          <button type="button" onClick={() => { setManual(false); held.current = false }}>Cancel</button>
        </form>
      )}

      {choices && (
        <div className="ci-sheet">
          <h2>Which appointment?</h2>
          {choices.map((c) => <button key={c.reference} type="button" onClick={() => void submit(c.reference, true)}>{c.label}</button>)}
          <button type="button" onClick={close}>Cancel</button>
        </div>
      )}

      {outcome && (
        <div className="ci-result" role="alert" data-tone={outcome.verdict === "checked_in" ? "good" : outcome.override ? "warn" : "bad"}>
          <h2>{outcome.heading}</h2>
          <p className="ci-name">{outcome.name}</p>
          {outcome.lines.map((l) => <p key={l}>{l}</p>)}
          {outcome.override && <button type="button" onClick={() => void submit(outcome.reference, false, true)}>Check in anyway</button>}
          <button type="button" className="ci-next" onClick={close}>Scan next</button>
        </div>
      )}
    </div>
  )
}
