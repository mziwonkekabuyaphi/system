"use client"
// The hero: drag the clock-out time and watch the shift turn into pay. Example figures only.
import { useState } from "react"
import s from "./zozostaff.module.css"

const RATE = 40, START = 8, LIMIT = 9, R = 120, C = 2 * Math.PI * R
const rand = (n: number) => `R${n.toFixed(2)}`
const clock = (h: number) => `${String(Math.floor(h % 24)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`

export function ShiftDial() {
  const [end, setEnd] = useState(19)
  const [sunday, setSunday] = useState(false)
  const hours = end - START
  const ordinary = sunday ? 0 : Math.min(hours, LIMIT)
  const overtime = sunday ? 0 : Math.max(0, hours - LIMIT)
  const gross = (ordinary + (overtime + (sunday ? hours : 0)) * 1.5) * RATE
  const arc = (from: number, length: number, color: string) => (
    <circle r={R} fill="none" stroke={color} strokeWidth="28"
      strokeDasharray={`${(length / 24) * C} ${C}`} transform={`rotate(${(from / 24) * 360 - 90})`} />
  )
  return (
    <div className={s.machine}>
      <div className={s.dial}>
        <svg viewBox="-150 -150 300 300" aria-hidden="true">
          <circle r={R} fill="none" stroke="#ffffff1f" strokeWidth="28" />
          {sunday ? arc(START, hours, "#ff7ac3") : <>{arc(START, ordinary, "#5fe0b0")}{arc(START + LIMIT, overtime, "#ffb21a")}</>}
          {Array.from({ length: 24 }, (_, i) => (
            <line key={i} y1={-144} y2={i % 6 ? -140 : -136} stroke="#fff" opacity=".5" transform={`rotate(${i * 15})`} />
          ))}
        </svg>
        <p><b>{hours}h</b>{clock(START)} to {clock(end)}</p>
      </div>
      <div className={s.slip} aria-live="polite">
        <h2>Thandi’s shift</h2>
        <dl>
          {sunday ? <div><dt>Sunday, {hours}h × 1.5</dt><dd>{rand(gross)}</dd></div> : <>
            <div><dt>Ordinary, {ordinary}h</dt><dd>{rand(ordinary * RATE)}</dd></div>
            <div><dt>Overtime, {overtime}h × 1.5</dt><dd>{rand(overtime * RATE * 1.5)}</dd></div></>}
          <div><dt>UIF, 1%</dt><dd>−{rand(gross * 0.01)}</dd></div>
          <div className={s.net}><dt>Take home</dt><dd>{rand(gross * 0.99)}</dd></div>
        </dl>
      </div>
      <div className={s.controls}>
        <label>Drag to change clock-out time
          <input type="range" min={12} max={23} step={0.5} value={end} onChange={(e) => setEnd(Number(e.target.value))} aria-valuetext={clock(end)} />
        </label>
        <label className={s.check}><input type="checkbox" checked={sunday} onChange={(e) => setSunday(e.target.checked)} /> It’s a Sunday</label>
        <small>Example: R40 an hour, overtime after 9 hours, no breaks, before any PAYE. You set the rules.</small>
      </div>
    </div>
  )
}
