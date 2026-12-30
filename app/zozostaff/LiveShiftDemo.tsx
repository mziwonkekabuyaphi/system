"use client"
// Clickable demo: PIN clock-in, swap approval, payroll. Runs in the browser only, saves nothing.
import { useState } from "react"
import s from "./showcase.module.css"

const PEOPLE = [{ name: "Thandi", rate: 40, hours: 152 }, { name: "Sipho", rate: 38, hours: 144 }, { name: "Lerato", rate: 42, hours: 136 }]
const PIN = "246810"
const money = (n: number) => `R${n.toFixed(2)}`

export function LiveShiftDemo() {
  const [who, setWho] = useState(0)
  const [pin, setPin] = useState("")
  const [on, setOn] = useState<Record<number, string>>({})
  const [extra, setExtra] = useState([0, 0, 0])
  const [swap, setSwap] = useState<"waiting" | "approved" | "declined">("waiting")
  const [paid, setPaid] = useState(false)
  const [note, setNote] = useState(`Pick a name, then enter PIN ${PIN}.`)
  const name = PEOPLE[who].name

  function press(key: string) {
    if (key === "⌫") return setPin(pin.slice(0, -1))
    const next = pin + key
    if (next.length < 6) return setPin(next)
    setPin("")
    if (next !== PIN) return setNote(`Wrong PIN. The demo PIN is ${PIN}.`)
    const time = new Date().toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })
    if (on[who]) {
      const rest = { ...on }
      delete rest[who]
      setOn(rest)
      setExtra(extra.map((h, i) => (i === who ? h + 8 : h)))
      setPaid(false)
      setNote(`${name} clocked out at ${time}. We added an 8-hour sample shift.`)
    } else {
      setOn({ ...on, [who]: time })
      setNote(`${name} clocked in at ${time}. Enter the PIN again to clock out.`)
    }
  }

  function reset() {
    setOn({}); setExtra([0, 0, 0]); setSwap("waiting"); setPaid(false); setPin("")
    setNote(`Pick a name, then enter PIN ${PIN}.`)
  }

  return (
    <section id="try" className={s.demo} aria-labelledby="try-title">
      <h2 id="try-title">Try a day with ZozoStaff</h2>
      <p>Clock someone in, settle a swap, then run payroll. Sample people, nothing is saved.</p>
      <div className={s.panels}>
        <div className={s.panel}>
          <h3>Clock in or out</h3>
          <div className={s.people}>
            {PEOPLE.map((p, i) => (
              <button key={p.name} aria-pressed={who === i} onClick={() => { setWho(i); setPin("") }}>{p.name}{on[i] ? " ●" : ""}</button>
            ))}
          </div>
          <div className={s.dots} aria-label={`${pin.length} of 6 digits entered`}>
            {Array.from({ length: 6 }, (_, i) => <i key={i} data-on={i < pin.length} />)}
          </div>
          <div className={s.pad}>
            {["1","2","3","4","5","6","7","8","9","","0","⌫"].map((k, i) =>
              k ? <button key={i} onClick={() => press(k)} aria-label={k === "⌫" ? "Delete" : k}>{k}</button> : <span key={i} />)}
          </div>
          <p role="status">{note}</p>
        </div>

        <div className={s.panel}>
          <h3>Manager’s WhatsApp</h3>
          <p className={s.bubble}>Sipho asks Lerato to take his Friday shift. Lerato said yes.</p>
          {swap === "waiting" ? (
            <div className={s.people}>
              <button onClick={() => setSwap("approved")}>Approve</button>
              <button onClick={() => setSwap("declined")}>Decline</button>
            </div>
          ) : <p className={s.bubble} role="status">Swap {swap}. {swap === "approved" ? "Lerato" : "Sipho"} works Friday.</p>}
          <dl><div><dt>Friday, 08:00 to 17:00</dt><dd>{swap === "approved" ? "Lerato" : "Sipho"}</dd></div></dl>
        </div>

        <div className={`${s.panel} ${s.pay}`}>
          <h3>Month end</h3>
          <dl>
            {PEOPLE.map((p, i) => {
              const gross = (p.hours + extra[i]) * p.rate
              return <div key={p.name}><dt>{p.name}, {p.hours + extra[i]}h</dt><dd>{money(paid ? gross * 0.99 : gross)}</dd></div>
            })}
          </dl>
          <button className={s.run} onClick={() => setPaid(true)} disabled={paid}>{paid ? "Payroll run" : "Run payroll"}</button>
          <p role="status">{paid ? "Take-home shown, after 1% UIF and before any PAYE." : "Gross pay so far."}</p>
        </div>
      </div>
      <button className={s.reset} onClick={reset}>Start over</button>
    </section>
  )
}
