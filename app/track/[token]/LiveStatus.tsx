"use client"

// Keeps the page live without a socket: re-reads the server page every 20 s while the order is still moving
// (paused while the tab is hidden, refreshed straight away when it comes back), and ticks the ETA countdown.

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import styles from "./track.module.css"

const REFRESH_MS = 20_000

export function AutoRefresh({ active, everyMs = REFRESH_MS }: { active: boolean; everyMs?: number }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const tick = () => { if (document.visibilityState === "visible") router.refresh() }
    const id = window.setInterval(tick, everyMs)
    document.addEventListener("visibilitychange", tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [active, everyMs, router])
  return null
}

export function LiveEta({ etaIso, label, timezone, serverNow }: { etaIso: string; label: string; timezone: string; serverNow: string }) {
  // First paint uses the server's clock so server and client HTML match; then it follows the device clock.
  const [now, setNow] = useState(() => new Date(serverNow).getTime())
  useEffect(() => {
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const eta = new Date(etaIso)
  const clock = new Intl.DateTimeFormat("en-ZA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(eta)
  const mins = Math.round((eta.getTime() - now) / 60_000)
  const rel = mins > 1 ? `in about ${mins} min` : "any minute now"

  return (
    <div className={styles.eta}>
      <span className={styles.etaLabel}>{label}</span>
      <span className={styles.etaTime}>{clock}</span>
      <span className={styles.etaRel}>{rel}</span>
    </div>
  )
}
