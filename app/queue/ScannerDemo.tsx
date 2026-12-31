"use client"

// app/queue/ScannerDemo.tsx
//
// Try the booking check-in screen on a phone. It uses the real scanner's class names and stylesheet
// (app/checkin/[slug]), so style changes there show up here. Keep the markup in step with CheckInApp.tsx.
import { useEffect, useState, type CSSProperties } from "react"
import QRCode from "qrcode"
import { DEFAULT_CHECKIN } from "@/lib/booking-checkin/settings"
import { buildBrandVars } from "../scan/[slug]/branding"
import { useIndustry } from "./IndustryContext"
import "../checkin/[slug]/checkin.css"
import s from "./scannerDemo.module.css"

const W = DEFAULT_CHECKIN.wording
const TICKETS = [
  { key: "On time", tone: "good", time: "14:24", heading: W.successHeading, note: W.successMessage.replace("{staff}", "Thabo") },
  { key: "Scanned twice", tone: "bad", time: "14:26", heading: W.alreadyHeading, note: "Checked in at 14:22." },
  { key: "Too early", tone: "warn", time: "13:05", heading: "TOO EARLY", note: "Check-in opens at 13:30." },
  { key: "Not paid", tone: "bad", time: "14:24", heading: "PAYMENT NOT RECEIVED", note: W.unpaidAdvice },
]
const REF = "ZQ-4821"
const QR = QRCode.create(REF, {}).modules
const QR_PATH = Array.from(QR.data, (on, i) => (on ? `M${i % QR.size} ${Math.floor(i / QR.size)}h1v1h-1z` : "")).join("")

export function ScannerDemo() {
  const { industry } = useIndustry()
  const [express, setExpress] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [scanning, setScanning] = useState(false)
  const [manual, setManual] = useState(false)
  const [checked, setChecked] = useState(false)
  const t = picked === null ? null : TICKETS[picked]
  const result = scanning ? null : t

  const scan = (i: number) => { setManual(false); setPicked(i); setScanning(true) }
  const close = () => { setPicked(null); setScanning(false) }

  useEffect(() => {
    if (!scanning) return
    const id = setTimeout(() => { setScanning(false); if (picked === 0) setChecked(true) }, 1100)
    return () => clearTimeout(id)
  }, [scanning, picked])

  // Express clears a good scan by itself, like the real screen.
  useEffect(() => {
    if (!express || scanning || picked !== 0) return
    const id = setTimeout(() => setPicked(null), DEFAULT_CHECKIN.successMs)
    return () => clearTimeout(id)
  }, [express, scanning, picked])

  const camera = (
    <div className={`ci-cam ${s.cam}`} aria-hidden="true">
      {scanning && (
        <svg className={s.qr} viewBox={`-2 -2 ${QR.size + 4} ${QR.size + 4}`} shapeRendering="crispEdges">
          <rect x="-2" y="-2" width={QR.size + 4} height={QR.size + 4} fill="#fff" />
          <path d={QR_PATH} fill="#000" />
        </svg>
      )}
      <span className={s.frame} />
    </div>
  )
  const counts = (
    <div className="ci-counts">
      <div><b>{checked ? 8 : 7}</b>Checked in</div>
      <div><b>{checked ? 4 : 5}</b>Still expected</div>
      <div><b>1</b>Refused</div>
    </div>
  )
  const arrivals: [string, string, string, string][] = [
    ["14:00", "Lerato M.", "in", "In"],
    ["14:30", industry.customer, checked ? "in" : "due", checked ? "In" : "Due"],
    ["15:00", "Sipho D.", "due", "Due"],
    ["15:30", "Naledi P.", "unpaid", "Unpaid"],
  ]

  return (
    <div className={s.root}>
      <div className={s.picks} role="group" aria-label="Scanner style">
        {["Classic", "Express"].map((name, i) => (
          <button key={name} type="button" aria-pressed={express === (i === 1)} onClick={() => { setExpress(i === 1); close(); setManual(false) }}>{name}</button>
        ))}
      </div>
      <div className={s.picks} role="group" aria-label="Choose a ticket to scan">
        {TICKETS.map((x, i) => (
          <button key={x.key} type="button" aria-pressed={picked === i} onClick={() => scan(i)}>{x.key}</button>
        ))}
      </div>

      <div className={s.phone}>
        <i className={s.action} /><i className={s.up} /><i className={s.down} /><i className={s.power} />
        <div className={s.screen} data-light={manual || undefined}>
          <div className={s.status} aria-hidden="true">
            <span>{t?.time ?? "14:24"}</span>
            <svg width="72" height="14" viewBox="0 0 72 14" fill="currentColor">
              <path d="M0 9h3v4H0zM5 7h3v6H5zM10 4h3v9h-3zM15 1h3v12h-3z" />
              <path d="M24 5q8-7 16 0l-2 2q-6-5-12 0zM28 9q4-3 8 0l-4 4z" />
              <rect x="46" y="1.5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".45" />
              <rect x="48" y="3.5" width="16" height="7" rx="2" />
              <path d="M69.5 5q2.5 2 0 4z" opacity=".45" />
            </svg>
          </div>
          <div className={s.island} aria-hidden="true" />

          <div className={`ci ${s.app}`} style={buildBrandVars(null, null) as CSSProperties}>
            <div className={express ? "ci-express" : "ci-classic"}>
              <header className="ci-head">
                <div><h1>{industry.shop}</h1><p>{W.title}, {DEFAULT_CHECKIN.deskName}</p></div>
              </header>
              <div className="ci-body">
                {express ? (
                  <>
                    {camera}
                    {counts}
                    <p>Point at the booking QR code</p>
                    <div className="ci-row">
                      <button type="button">Torch</button>
                      <button type="button" className="ci-primary ci-big" onClick={() => setManual(true)}>Manual entry</button>
                      <button type="button">Flip</button>
                    </div>
                    <div className={`ci-row ${s.tabs}`}>
                      <button type="button" aria-current="true">Scan</button>
                      <button type="button">Activity</button>
                      <button type="button">Desk</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="ci-card"><select aria-label="Show bookings for"><option>All staff</option></select></div>
                    {counts}
                    {scanning && <>{camera}<button type="button" onClick={close}>Close camera</button></>}
                    <div className="ci-row">
                      {!scanning && <button type="button" className="ci-primary ci-big" onClick={() => scan(0)}>{W.scanButton}</button>}
                      <button type="button" onClick={() => setManual(true)}>Manual</button>
                    </div>
                    <h2>Today&apos;s arrivals</h2>
                    <ul className="ci-list">
                      {arrivals.map(([time, name, state, label]) => (
                        <li key={time}>
                          <b>{time}</b>
                          <span><strong>{name}</strong><small>{industry.picked}, Thabo</small></span>
                          <em data-state={state}>{label}</em>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              {manual && (
                <form className="ci-sheet" onSubmit={(e) => { e.preventDefault(); scan(0) }}>
                  <h2>Manual check-in</h2>
                  <input defaultValue={REF} aria-label="Reference, ticket or phone" />
                  <button type="submit" className="ci-primary">Check in</button>
                  <button type="button" onClick={() => setManual(false)}>Cancel</button>
                </form>
              )}

              {result && (
                <div className="ci-result" role="alert" data-tone={result.tone}>
                  <h2>{result.heading}</h2>
                  <p className="ci-name">{industry.customer}</p>
                  <p>{industry.picked} with Thabo at 14:30</p>
                  <p>Ref {REF}</p>
                  <p>{result.note}</p>
                  {result.tone === "warn" && <button type="button" onClick={() => { setChecked(true); setPicked(0) }}>Check in anyway</button>}
                  <button type="button" className="ci-next" onClick={close}>Scan next</button>
                </div>
              )}
            </div>
          </div>
          <div className={s.home} aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
