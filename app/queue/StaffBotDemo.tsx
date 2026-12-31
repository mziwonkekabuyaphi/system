"use client"

// app/queue/StaffBotDemo.tsx
//
// An interactive mock of the staff area of the WhatsApp bot (Growth and Business): a staff member checks their
// shifts, asks a colleague to swap, the colleague accepts, and the manager approves. It follows
// lib/services/staff-bot.ts (My shifts, Ask for a swap, Swaps for me, Approvals). Names, dates and times are made up.

import { useIndustry } from "./IndustryContext"
import { useState } from "react"
import styles from "./liveExtras.module.css"
import { PhoneFrame } from "./PhoneFrame"

type Who = "staff" | "colleague" | "manager"
type Stage = "idle" | "shifts" | "pickShift" | "pickColleague" | "asked" | "accepted" | "approved"

const SHIFTS = ["Tue 8 Dec 08:00-16:00", "Thu 10 Dec 12:00-20:00"]
const WHO_LABEL: Record<Who, string> = { staff: "Lerato (staff)", colleague: "Thabo (colleague)", manager: "Naledi (manager)" }

export function StaffBotDemo() {
  const { industry } = useIndustry()
  const [who, setWho] = useState<Who>("staff")
  const [stage, setStage] = useState<Stage>("idle")
  const [shift, setShift] = useState(SHIFTS[1])

  const reset = () => {
    setStage("idle")
    setWho("staff")
  }

  // What the visitor can tap, depending on who is looking at their phone.
  const options: Array<{ label: string; run: () => void }> = []
  if (who === "staff") {
    if (stage === "idle" || stage === "approved") {
      options.push({ label: "📅 My shifts", run: () => setStage("shifts") })
      options.push({ label: "🔁 Ask for a swap", run: () => setStage("pickShift") })
    } else if (stage === "shifts") {
      options.push({ label: "🔁 Ask for a swap", run: () => setStage("pickShift") })
    } else if (stage === "pickShift") {
      SHIFTS.forEach((s) => options.push({ label: s, run: () => { setShift(s); setStage("pickColleague") } }))
    } else if (stage === "pickColleague") {
      options.push({ label: "Thabo · just cover my shift", run: () => setStage("asked") })
    }
  }
  if (who === "colleague" && stage === "asked") {
    options.push({ label: "Accept", run: () => setStage("accepted") })
  }
  if (who === "manager" && stage === "accepted") {
    options.push({ label: "Approve", run: () => setStage("approved") })
  }

  return (
    <div className={styles.pair}>
      <div className={styles.card}>
        <span className={styles.cardTitle}>The staff area, on WhatsApp</span>
        <span className={styles.cardSub}>
          Staff message your shop&rsquo;s number. The bot knows them from their verified phone number, so they only
          see their own shifts. Pick whose phone you are looking at, and tap through a shift swap.
        </span>

        <span className={styles.group}>Whose phone</span>
        <div className={styles.row} role="group" aria-label="Whose phone">
          {(Object.keys(WHO_LABEL) as Who[]).map((w) => (
            <button key={w} type="button" className={styles.pill} aria-pressed={who === w} onClick={() => setWho(w)}>
              {WHO_LABEL[w]}
            </button>
          ))}
        </div>

        <span className={styles.group}>What staff can do</span>
        <span className={styles.optText}>📅 My shifts · 🔁 Ask for a swap · 📥 Swaps for me · 📤 My requests · ✅ Approvals (managers)</span>

        <span className={styles.group}>Alerts they get without asking</span>
        <span className={styles.optText}>Shifts published · Shifts changed · Swap asked · Swap decided · Pay processed</span>
        <span className={styles.hint}>
          Staff add their number once and reply YES to confirm it. Rotas, swaps and this bot come with Growth and
          Business, and need a connected WhatsApp number.
        </span>
        <div className={styles.row} style={{ marginTop: 12 }}>
          <button type="button" className={styles.ghostBtn} onClick={reset}>Start again</button>
        </div>
      </div>

      <div className={styles.phoneWrap}>
        <PhoneFrame title={`${industry.shop} · ${who === "staff" ? "Staff" : "alert"}`} initial={industry.initial}>
          <div className={styles.chat} aria-live="polite">
            {who === "staff" && (
              <>
                {stage === "idle" && <span className={styles.bubble}>Hi Lerato! You’re in the staff area. What would you like to do?</span>}
                {stage === "shifts" && (
                  <>
                    <span className={`${styles.bubble} ${styles.me}`}>📅 My shifts</span>
                    <span className={styles.bubble}>Your next shifts: {SHIFTS[0]}, {SHIFTS[1]}.</span>
                  </>
                )}
                {stage === "pickShift" && <span className={styles.bubble}>Which shift do you want to swap?</span>}
                {stage === "pickColleague" && (
                  <>
                    <span className={`${styles.bubble} ${styles.me}`}>{shift}</span>
                    <span className={styles.bubble}>Who could take it?</span>
                  </>
                )}
                {stage === "asked" && <span className={`${styles.bubble} ${styles.system}`}>Swap asked. Thabo has been messaged.</span>}
                {stage === "accepted" && <span className={`${styles.bubble} ${styles.system}`}>Thabo accepted. Waiting for manager approval.</span>}
                {stage === "approved" && <span className={`${styles.bubble} ${styles.ok}`}>✓ Approved. {shift} is now Thabo’s.</span>}
              </>
            )}
            {who === "colleague" && (
              <>
                {stage === "asked" && <span className={styles.bubble}>Lerato asked you to cover {shift}. Accept?</span>}
                {stage === "accepted" && <span className={`${styles.bubble} ${styles.system}`}>You accepted. It now needs manager approval.</span>}
                {stage === "approved" && <span className={`${styles.bubble} ${styles.ok}`}>The swap was approved. You now work {shift}.</span>}
                {(stage === "idle" || stage === "shifts" || stage === "pickShift" || stage === "pickColleague") && (
                  <span className={`${styles.bubble} ${styles.system}`}>Nothing for you yet.</span>
                )}
              </>
            )}
            {who === "manager" && (
              <>
                {stage === "accepted" && <span className={styles.bubble}>Approval needed: Lerato ⇄ Thabo, {shift}. Approve?</span>}
                {stage === "approved" && <span className={`${styles.bubble} ${styles.ok}`}>✓ You approved the swap.</span>}
                {stage !== "accepted" && stage !== "approved" && <span className={`${styles.bubble} ${styles.system}`}>No swaps waiting for you.</span>}
              </>
            )}
            {options.length > 0 && (
              <span className={styles.chips}>
                {options.map((o) => (
                  <button key={o.label} type="button" className={styles.chipBtn} onClick={o.run}>{o.label}</button>
                ))}
              </span>
            )}
          </div>
        </PhoneFrame>
        <span className={styles.fine}>An example chat. Names, shifts and times are made up.</span>
      </div>
    </div>
  )
}
