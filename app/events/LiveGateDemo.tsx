"use client"

// app/events/LiveGateDemo.tsx
//
// The little working "gate" in the hero. A demo, not live data, but it uses the same verdicts the real scanner shows
// (ACCESS GRANTED, ALREADY CHECKED IN, TICKET CANCELLED, WRONG EVENT) and the same rule: a ticket with one entry
// can only be scanned in once, so the second scan comes back as already checked in. The counts move like the
// scanner's live numbers do.

import { useState } from "react"
import styles from "./events.module.css"

type Result = "valid" | "duplicate" | "cancelled" | "wrong_event"

const TITLES: Record<Result, string> = {
  valid: "ACCESS GRANTED",
  duplicate: "ALREADY CHECKED IN",
  cancelled: "TICKET CANCELLED",
  wrong_event: "WRONG EVENT",
}

const SCANS: ReadonlyArray<{ id: string; label: string; sub: string }> = [
  { id: "ok", label: "Scan a good ticket", sub: "General entry · TKT-4F2A9C21" },
  { id: "again", label: "Scan it again", sub: "Same ticket, second try" },
  { id: "cancelled", label: "Scan a refunded ticket", sub: "TKT-9B13D7E0" },
  { id: "other", label: "Scan another night’s ticket", sub: "TKT-77C0AA12" },
]

export function LiveGateDemo() {
  const [inside, setInside] = useState(268)
  const [failed, setFailed] = useState(0)
  const [used, setUsed] = useState(false)
  const [shown, setShown] = useState<{ r: Result; sub: string } | null>(null)
  const SOLD = 412

  const scan = (id: string) => {
    if (id === "ok" || id === "again") {
      if (!used) {
        setUsed(true)
        setInside((n) => n + 1)
        setShown({ r: "valid", sub: "General entry · 1 of 1 entries used" })
      } else {
        setFailed((n) => n + 1)
        setShown({ r: "duplicate", sub: "All entries on this ticket are used" })
      }
    } else if (id === "cancelled") {
      setFailed((n) => n + 1)
      setShown({ r: "cancelled", sub: "Ticket was cancelled or refunded" })
    } else {
      setFailed((n) => n + 1)
      setShown({ r: "wrong_event", sub: "This ticket is for another event" })
    }
  }

  return (
    <div className={styles.board} role="group" aria-label="Interactive demo of the ZozoEvents gate scanner">
      <div className={styles.boardTop}>
        <div className={styles.boardTitle}>Friday Sessions<small>Main Gate · Express scanner</small></div>
        <span className={styles.live}><i /> LIVE</span>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}><span>Sold</span><strong>{SOLD}</strong></div>
        <div className={styles.stat}><span>Inside</span><strong>{inside}</strong></div>
        <div className={styles.stat}><span>Refused</span><strong>{failed}</strong></div>
      </div>

      <div className={styles.finder} aria-live="polite">
        {shown ? (
          <button type="button" className={styles.verdict} data-r={shown.r} onClick={() => setShown(null)} aria-label="Dismiss result and scan next" style={{ border: 0, cursor: "pointer", font: "inherit" }}>
            <b>{TITLES[shown.r]}</b>
            <small>{shown.sub}</small>
          </button>
        ) : (
          <>
            <span className={styles.sweep} />
            <span className={styles.finderHint}>Point the camera at a ticket</span>
          </>
        )}
      </div>

      <div className={styles.scanRow}>
        {SCANS.map((s) => (
          <button key={s.id} type="button" className={styles.scanBtn} onClick={() => scan(s.id)}>
            {s.label}
            <small>{s.sub}</small>
          </button>
        ))}
      </div>
      <div className={styles.demoNote}>DEMO · TRY THE FOUR SCANS</div>
    </div>
  )
}
