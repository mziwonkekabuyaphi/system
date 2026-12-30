"use client"

// app/queue/ScannerDemo.tsx
//
// Try the booking check-in screen. Headings, notes and result colours follow app/checkin/[slug];
// keep them in step with actions.ts and lib/booking-checkin/settings.ts.
import { useState } from "react"
import { useIndustry } from "./IndustryContext"
import s from "./scannerDemo.module.css"

const TICKETS = [
  { key: "On time", tone: "good", heading: "CHECKED IN", note: "Please take a seat. Thabo will call you." },
  { key: "Scanned twice", tone: "bad", heading: "ALREADY CHECKED IN", note: "Checked in at 14:22." },
  { key: "Too early", tone: "warn", heading: "TOO EARLY", note: "Check-in opens at 13:30." },
  { key: "Not paid", tone: "bad", heading: "PAYMENT NOT RECEIVED", note: "Ask the guest to pay at the desk." },
]

export function ScannerDemo() {
  const { industry } = useIndustry()
  const [picked, setPicked] = useState<number | null>(null)
  const t = picked === null ? null : TICKETS[picked]

  return (
    <div className={s.root}>
      <div className={s.picks} role="group" aria-label="Choose a ticket to scan">
        {TICKETS.map((x, i) => (
          <button key={x.key} type="button" aria-pressed={picked === i} onClick={() => setPicked(i)}>{x.key}</button>
        ))}
      </div>
      <div className={s.phone}>
        <div className={s.screen} data-tone={t?.tone} aria-live="polite">
          {t ? (
            <>
              <strong>{t.heading}</strong>
              <b>{industry.customer}</b>
              <span>{industry.picked} with Thabo at 14:30</span>
              <span>{t.note}</span>
              {t.tone === "warn" && <em>Check in anyway</em>}
              <button type="button" onClick={() => setPicked(null)}>Scan next</button>
            </>
          ) : (
            <>
              <b className={s.shop}>{industry.shop}</b>
              <span>Booking check-in, Front Desk</span>
              <div className={s.finder} aria-hidden="true" />
              <span>Choose a ticket to scan it.</span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
