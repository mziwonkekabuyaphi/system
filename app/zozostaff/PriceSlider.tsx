"use client"
import { useState } from "react"
import s from "./zozostaff.module.css"

export function PriceSlider({ fee }: { fee: number }) {
  const [n, setN] = useState(12)
  return (
    <div className={s.price}>
      <label>{n} active staff<input type="range" min={1} max={150} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
      <output>R{(n * fee).toLocaleString("en-ZA")}<small> a month</small></output>
    </div>
  )
}
