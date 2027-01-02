"use client"

// app/lounge/LiveFloorDemo.tsx
//
// The little working "floor" in the hero. A demo, not live data, but it follows the same rules as the real Floor tab:
// a session counts down from a start time; when what's left drops to the warning time (15 minutes, the default) the
// pod flashes; at zero the session ends and the pod goes to "Needs cleaning" and can't take anyone new until it has
// been sanitised. Visitors can check a member in at the door, seat them in the free pod, and sanitise the pod.
// Names are shown as initials, like the real floor screen does when names are switched off.

import { useEffect, useState } from "react"
import { DoorOpen } from "lucide-react"
import styles from "./lounge.module.css"

type State = "running" | "warn" | "cleaning" | "free" | "out"
type Pod = { code: string; zone: string; who: string | null; left: number; cleaning: boolean; out: boolean }

const SESSION = 120 * 60 // default session: 120 minutes
const WARN = 15 * 60 // default warning: 15 minutes before time is up

const START: Pod[] = [
  { code: "P1", zone: "Quiet zone", who: "T.M.", left: 74 * 60 + 12, cleaning: false, out: false },
  { code: "P2", zone: "Quiet zone", who: "A.N.", left: WARN + 4, cleaning: false, out: false }, // flips to the warning in 4 seconds
  { code: "P3", zone: "Main floor", who: null, left: 0, cleaning: true, out: false },
  { code: "P4", zone: "Main floor", who: null, left: 0, cleaning: false, out: false },
]

const LABEL: Record<State, string> = { running: "In session", warn: "Time nearly up", cleaning: "Needs cleaning", free: "Free", out: "Out of service" }

function stateOf(p: Pod): State {
  if (p.out) return "out"
  if (p.who) return p.left <= WARN ? "warn" : "running"
  return p.cleaning ? "cleaning" : "free"
}

function clock(sec: number): string {
  const s = Math.max(sec, 0)
  return `${String(Math.floor(s / 3600)).padStart(1, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
}

export function LiveFloorDemo() {
  const [pods, setPods] = useState<Pod[]>(START)
  const [inside, setInside] = useState(false) // has the visitor checked the member in yet?
  const [seated, setSeated] = useState(false)

  useEffect(() => {
    const id = setInterval(() => {
      setPods((ps) =>
        ps.map((p) => {
          if (!p.who) return p
          if (p.left <= 1) return { ...p, who: null, left: 0, cleaning: true } // time up: session ends, pod needs cleaning
          return { ...p, left: p.left - 1 }
        }),
      )
    }, 1000)
    return () => clearInterval(id)
  }, [])

  const states = pods.map(stateOf)
  const count = (s: State) => states.filter((x) => x === s).length

  const sanitise = (code: string) => setPods((ps) => ps.map((p) => (p.code === code ? { ...p, cleaning: false } : p)))
  const seat = (code: string) => {
    setSeated(true)
    setPods((ps) => ps.map((p) => (p.code === code ? { ...p, who: "S.D.", left: SESSION } : p)))
  }

  return (
    <div className={styles.board} role="group" aria-label="Interactive demo of the ZozoShisha Lounge floor">
      <div className={styles.boardTop}>
        <div className={styles.boardTitle}>Tonight on the floor <small>· 4 pods</small></div>
        <span className={styles.live}><i /> LIVE</span>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}><span>In session</span><strong>{count("running") + count("warn")}</strong></div>
        <div className={styles.stat}><span>Free</span><strong>{count("free")}</strong></div>
        <div className={styles.stat}><span>To clean</span><strong>{count("cleaning")}</strong></div>
      </div>

      <div className={styles.podGrid}>
        {pods.map((p, i) => {
          const s = states[i]
          return (
            <div key={p.code} className={styles.pod} data-s={s}>
              <div className={styles.podTop}><b>{p.code}</b><span className={styles.tag}>{LABEL[s]}</span></div>
              <div className={styles.podTimer}>{p.who ? clock(p.left) : s === "free" ? "Ready" : s === "cleaning" ? "Not ready" : "Closed"}</div>
              <div className={styles.podMeta}>{p.who ? `${p.who} · ${p.zone}` : p.zone}</div>
              {p.who && <div className={styles.podBar}><i style={{ width: `${Math.min((p.left / SESSION) * 100, 100)}%` }} /></div>}
              {s === "cleaning" && <button type="button" className={styles.chip} onClick={() => sanitise(p.code)}>Mark sanitised</button>}
              {s === "free" && inside && !seated && <button type="button" className={styles.chip} onClick={() => seat(p.code)}>Start session</button>}
            </div>
          )
        })}
      </div>

      <div className={styles.door}>
        <span className={styles.doorIcon}><DoorOpen size={17} /></span>
        <div><strong>At the door: S. Dlamini</strong><small>{inside ? "ID checked, membership active, rules signed" : "Member ID scanned. All checks passed."}</small></div>
        {inside ? <span className={styles.doorDone}>{seated ? "Seated" : "Inside"}</span> : <button type="button" className={styles.doorBtn} onClick={() => setInside(true)}>Check in</button>}
      </div>
      <div className={styles.demoNote}>DEMO · TRY CHECK IN, THEN START A SESSION</div>
    </div>
  )
}
