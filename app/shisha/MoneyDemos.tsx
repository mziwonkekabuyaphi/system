"use client"

// app/shisha/MoneyDemos.tsx
// The Payments and Analytics demos: sample data only, drawn in the same window frame as the other screens.
import { useState } from "react"
import show from "./showcase.module.css"
import m from "./moneyDemos.module.css"

function Frame({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className={show.showcase}>
      <div className={show.winFrame}>
        <div className={show.winBar}><i /><i /><i /><span>yourlounge · Admin · Shisha · {name}</span></div>
        <div className={m.body}>{children}</div>
      </div>
      <p className={show.note}>DEMO · SAMPLE DATA</p>
    </div>
  )
}

function Pick<T extends string | number>({ label, options, value, onPick, show: text = String }: {
  label: string; options: readonly T[]; value: T; onPick: (v: T) => void; show?: (v: T) => string
}) {
  return (
    <div>
      <p className={m.label}>{label}</p>
      <div className={m.pick} role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={o === value} onClick={() => onPick(o)}>{text(o)}</button>
        ))}
      </div>
    </div>
  )
}

const METHODS = ["Card", "Cash", "EFT", "Yoco link"] as const

export function PaymentDemo() {
  const [method, setMethod] = useState<(typeof METHODS)[number]>("Card")
  const [tip, setTip] = useState(10)
  const [happy, setHappy] = useState("Off")
  const [step, setStep] = useState(0)
  const price = happy === "On" ? 96 : 120
  const link = method === "Yoco link"
  const total = price + (link ? 0 : tip)
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setStep(0) }
  const last = link ? 2 : 1
  const action = link ? ["Approve and send link", "Customer pays", "Start again"][step] : ["Record payment", "Start again"][step]
  const status = link
    ? ["Request waiting for approval.", "Awaiting payment. The customer has the link.", "Paid. The session has started."][step]
    : ["Session ready to close.", `R${total} recorded as ${method}.`][step]

  return (
    <Frame name="Payment">
      <div className={m.col}>
        <Pick label="How they pay" options={METHODS} value={method} onPick={change(setMethod)} />
        <Pick label="Happy hour (20% off)" options={["Off", "On"]} value={happy} onPick={change(setHappy)} />
        {!link && <Pick label="Tip" options={[0, 10, 20]} value={tip} onPick={change(setTip)} show={(t) => (t ? `R${t}` : "No tip")} />}
      </div>
      <div className={m.card}>
        <b>Lounge 2 · Watermelon</b>
        <dl>
          <div><dt>Session</dt><dd>R{price}</dd></div>
          {!link && <div><dt>Tip</dt><dd>R{tip}</dd></div>}
          <div className={m.total}><dt>Total</dt><dd>R{total}</dd></div>
        </dl>
        <p role="status" className={m.status} data-done={step === last}>{status}</p>
        <button type="button" className={`${show.pri} ${show.wide}`} onClick={() => setStep(step === last ? 0 : step + 1)}>{action}</button>
      </div>
    </Frame>
  )
}

const NIGHTS = {
  Friday: { card: 2160, cash: 840, eft: 360, cashTips: 90, tips: 260, flavours: [["Double Apple", 11], ["Mint", 8], ["Blueberry", 5]], hours: [2, 4, 7, 9, 6, 3] },
  Saturday: { card: 3240, cash: 1200, eft: 480, cashTips: 140, tips: 390, flavours: [["Mint", 15], ["Watermelon", 12], ["Double Apple", 9]], hours: [3, 6, 9, 13, 11, 7] },
} as const

const HOURS = ["18h", "19h", "20h", "21h", "22h", "23h"]

function Bars({ title, rows }: { title: string; rows: ReadonlyArray<readonly [string, number]> }) {
  const max = Math.max(...rows.map((r) => r[1]))
  return (
    <div className={m.card}>
      <b>{title}</b>
      {rows.map(([name, n]) => (
        <div key={name} className={m.bar}><span>{name}</span><i><u style={{ width: `${(n / max) * 100}%` }} /></i><span>{n}</span></div>
      ))}
    </div>
  )
}

export function AnalyticsDemo() {
  const [night, setNight] = useState<keyof typeof NIGHTS>("Saturday")
  const [counted, setCounted] = useState("")
  const d = NIGHTS[night]
  const expected = d.cash + d.cashTips
  const diff = Number(counted) - expected

  return (
    <Frame name="History & close-out">
      <div className={m.col}>
        <Pick label="Business day" options={["Friday", "Saturday"] as const} value={night} onPick={(v) => { setNight(v); setCounted("") }} />
        <div className={m.card}>
          <b>Money by payment method</b>
          <dl>
            <div><dt>Card</dt><dd>R{d.card}</dd></div>
            <div><dt>Cash</dt><dd>R{d.cash}</dd></div>
            <div><dt>EFT</dt><dd>R{d.eft}</dd></div>
            <div><dt>Tips (all methods)</dt><dd>R{d.tips}</dd></div>
          </dl>
        </div>
        <div className={m.card}>
          <b>Cash the till should hold: R{expected}</b>
          <label className={m.label} htmlFor="counted">Cash you counted</label>
          <input id="counted" className={m.input} type="number" inputMode="numeric" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} />
          <p role="status" className={m.status} data-done={counted !== "" && diff === 0}>
            {counted === "" ? "Type a count to compare." : diff === 0 ? "It balances." : `R${Math.abs(diff)} ${diff > 0 ? "over" : "short"}.`}
          </p>
        </div>
      </div>
      <div className={m.col}>
        <Bars title="Top flavours" rows={d.flavours} />
        <Bars title="Busiest hours (sessions)" rows={HOURS.map((h, i) => [h, d.hours[i]] as const)} />
      </div>
    </Frame>
  )
}
