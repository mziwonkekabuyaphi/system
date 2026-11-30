"use client"

// app/shisha/LiveBoardDemo.tsx
//
// The little working "floor board" in the hero. It is a demo, not live data, but it follows the same
// rules as the real Shisha tab: a session counts down from a start time; when what's left drops to the
// refill warning (15 minutes here, the default) the hookah turns "Refill due"; at zero it is "Overdue";
// a paused session keeps its time. Visitors can approve the WhatsApp request and tap Refill.

import { useEffect, useState } from "react"
import { MessageCircle } from "lucide-react"
import styles from "./shisha.module.css"

type State = "active" | "refill" | "expired" | "paused" | "free"
type Hookah = { code: string; flavour: string | null; station: string | null; left: number; paused: boolean; refills: number }

const SESSION = 60 * 60 // default session length: 60 minutes
const WARN = 15 * 60 // default refill warning: 15 minutes before time runs out

const START: Hookah[] = [
  { code: "H-01", flavour: "Double Apple", station: "Terrace", left: 38 * 60 + 12, paused: false, refills: 0 },
  { code: "H-02", flavour: "Mint", station: "Lounge", left: WARN + 4, paused: false, refills: 0 }, // flips to "Refill due" in 4 seconds
  { code: "H-03", flavour: "Blueberry", station: "Inside", left: 22 * 60 + 40, paused: true, refills: 1 },
  { code: "H-04", flavour: null, station: null, left: 0, paused: false, refills: 0 },
]

const LABEL: Record<State, string> = { active: "In session", refill: "Refill due", expired: "Overdue", paused: "On hold", free: "Available" }

function stateOf(h: Hookah): State {
  if (!h.flavour) return "free"
  if (h.paused) return "paused"
  if (h.left <= 0) return "expired"
  if (h.left <= WARN) return "refill"
  return "active"
}

function clock(sec: number): string {
  const s = Math.max(sec, 0)
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
}

export function LiveBoardDemo() {
  const [hookahs, setHookahs] = useState<Hookah[]>(START)
  const [approved, setApproved] = useState(false)

  useEffect(() => {
    const id = setInterval(() => {
      setHookahs((hs) => hs.map((h) => (h.flavour && !h.paused && h.left > 0 ? { ...h, left: h.left - 1 } : h)))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  const refill = (code: string) =>
    setHookahs((hs) => hs.map((h) => (h.code === code ? { ...h, left: SESSION, refills: h.refills + 1 } : h)))

  const approve = () => {
    setApproved(true)
    setHookahs((hs) => hs.map((h) => (h.code === "H-04" ? { ...h, flavour: "Watermelon", station: "Terrace", left: SESSION } : h)))
  }

  const states = hookahs.map(stateOf)
  const count = (s: State) => states.filter((x) => x === s).length

  return (
    <div className={styles.board} role="group" aria-label="Interactive demo of the Shisha floor board">
      <div className={styles.boardTop}>
        <div className={styles.boardTitle}>
          Today at the lounge <small>· 4 hookahs</small>
        </div>
        <span className={styles.live}><i /> LIVE</span>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}><span>In session</span><strong>{count("active") + count("paused")}</strong></div>
        <div className={styles.stat}><span>Needs attention</span><strong>{count("refill") + count("expired")}</strong></div>
        <div className={styles.stat}><span>Free</span><strong>{count("free")}</strong></div>
      </div>

      <div className={styles.hkGrid}>
        {hookahs.map((h, i) => {
          const s = states[i]
          return (
            <div key={h.code} className={styles.hk} data-s={s}>
              <div className={styles.hkTop}>
                <b>{h.code}</b>
                <span className={styles.tag}>{LABEL[s]}</span>
              </div>
              <div className={styles.hkTimer}>{s === "free" ? "Ready" : clock(h.left)}</div>
              <div className={styles.hkMeta}>{h.flavour ? `${h.flavour} · ${h.station}` : "Waiting for a customer"}</div>
              {h.flavour && (
                <div className={styles.hkBar}><i style={{ width: `${Math.min(100, (h.left / SESSION) * 100)}%` }} /></div>
              )}
              {(s === "refill" || s === "expired") && (
                <button type="button" className={styles.chip} onClick={() => refill(h.code)}>Refill now</button>
              )}
            </div>
          )
        })}
      </div>

      <div className={styles.req}>
        <span className={styles.reqIcon}><MessageCircle size={17} /></span>
        {approved ? (
          <>
            <div><strong>Zinhle · Watermelon</strong><small>Terrace · approved, confirmation sent</small></div>
            <span className={styles.reqDone}>✓ Started on H-04</span>
          </>
        ) : (
          <>
            <div><strong>Zinhle · Watermelon</strong><small>Terrace · new WhatsApp request</small></div>
            <button type="button" className={styles.reqBtn} onClick={approve}>Approve</button>
          </>
        )}
      </div>
      <p className={styles.demoNote}>DEMO · TAP “APPROVE” OR “REFILL NOW”</p>
    </div>
  )
}
