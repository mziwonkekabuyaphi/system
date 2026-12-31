"use client"

// app/shisha/ScreenShowcase.tsx
//
// "See the screens": clickable, working mock-ups of the three screens a venue uses, so a visitor can see what the
// system looks like before signing up: the Counter (staff, at the till), the Floor POS (staff, on a phone at the
// table) and the TV Display (walk-ins). It is a demo with made-up sample data, nothing is sent anywhere.
//
// All three screens share ONE set of sessions, so it behaves like the real thing: tap "Refill" on the counter and
// the TV ring refills; "Send to counter" on the floor POS puts a request on the counter. The timer rules match the
// product: a session counts down from a stored time; at the refill warning (15 min, the default) it is "Refill due";
// at zero it is "Overdue"; a paused session keeps its time.

import { useEffect, useMemo, useState } from "react"
import { Monitor, Smartphone, Tv, Check, Pause, Play, Printer, RefreshCw } from "lucide-react"
import styles from "./showcase.module.css"

type State = "active" | "refill" | "expired" | "paused"
type Session = { id: number; code: string; station: string; flavour: string; left: number; paused: boolean; refills: number; price: number }
type Req = { id: number; station: string; flavour: string; price: number }

const SESSION = 60 * 60
const WARN = 15 * 60
const REFILL_PRICE = 40
const FLAVOURS: [string, number][] = [["Double Apple", 120], ["Mint", 110], ["Blueberry", 120], ["Watermelon", 120], ["Grape Mint", 130], ["Love 66", 140]]
const STATIONS = ["Terrace 1", "Terrace 2", "Lounge 1", "Lounge 2", "Inside 1", "Inside 2"]

const START: Session[] = [
  { id: 1, code: "H-01", station: "Terrace 1", flavour: "Double Apple", left: 41 * 60 + 12, paused: false, refills: 0, price: 120 },
  { id: 2, code: "H-02", station: "Lounge 1", flavour: "Mint", left: WARN + 25, paused: false, refills: 0, price: 110 },
  { id: 3, code: "H-03", station: "Inside 1", flavour: "Blueberry", left: 22 * 60 + 40, paused: true, refills: 1, price: 120 },
  { id: 4, code: "H-04", station: "Terrace 2", flavour: "Grape Mint", left: 9 * 60 + 3, paused: false, refills: 1, price: 130 },
]
const LABEL: Record<State, string> = { active: "In session", refill: "Refill due", expired: "Overdue", paused: "On hold" }

const stateOf = (s: Session): State => (s.paused ? "paused" : s.left <= 0 ? "expired" : s.left <= WARN ? "refill" : "active")
const clock = (sec: number) => { const s = Math.abs(Math.floor(sec)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` }
const rand = (n: number) => `R${n}`
const total = (s: Session) => s.price + s.refills * REFILL_PRICE

type Tab = "counter" | "floor" | "tv"
const TABS: { key: Tab; label: string; who: string; icon: typeof Monitor; blurb: string }[] = [
  { key: "counter", label: "Counter", who: "Staff · at the till", icon: Monitor, blurb: "Your till. Every running hookah as a tile with its own countdown. Tap one for its ticket, then refill, pause, end and print a receipt, or start a new session in a few taps." },
  { key: "floor", label: "Floor POS", who: "Staff · on a phone", icon: Smartphone, blurb: "Floor staff take the order at the table on a phone. It lands on the counter as a request, so you approve it with one tap and the session starts." },
  { key: "tv", label: "TV display", who: "Customers · on the wall", icon: Tv, blurb: "A screen for walk-ins. The hookah closest to running out takes centre stage, the rest sit in a live list, and the screen can rotate to your flavour menu." },
]

export function ScreenShowcase({ only }: { only?: Tab } = {}) {
  const [tab, setTab] = useState<Tab>(only ?? "counter")
  const [sessions, setSessions] = useState<Session[]>(START)
  const [reqs, setReqs] = useState<Req[]>([{ id: 100, station: "Lounge 2", flavour: "Watermelon", price: 120 }])
  const [sel, setSel] = useState<number>(2)
  const [nextId, setNextId] = useState(10)

  useEffect(() => {
    const t = setInterval(() => setSessions((ss) => ss.map((s) => (s.paused ? s : { ...s, left: s.left - 1 }))), 1000)
    return () => clearInterval(t)
  }, [])

  const patch = (id: number, f: (s: Session) => Session) => setSessions((ss) => ss.map((s) => (s.id === id ? f(s) : s)))
  const refill = (id: number) => patch(id, (s) => ({ ...s, left: SESSION, refills: s.refills + 1 }))
  const freeCodes = ["H-05", "H-06", "H-07", "H-08"].filter((c) => !sessions.some((s) => s.code === c))
  const approve = (r: Req) => {
    const code = freeCodes[0]
    if (!code) return
    const id = nextId
    setNextId(id + 1)
    setSessions((ss) => [...ss, { id, code, station: r.station, flavour: r.flavour, left: SESSION, paused: false, refills: 0, price: r.price }])
    setReqs((rs) => rs.filter((x) => x.id !== r.id))
    setSel(id)
  }
  const sendFromFloor = (station: string, flavour: string, price: number) => {
    const id = nextId
    setNextId(id + 1)
    setReqs((rs) => [...rs, { id, station, flavour, price }])
  }
  const end = (id: number) => { setSessions((ss) => ss.filter((s) => s.id !== id)); setSel(0) }

  const cur = TABS.find((t) => t.key === tab)!
  return (
    <div className={styles.showcase}>
      {!only && <div className={styles.tabs} role="tablist" aria-label="Choose a screen">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={styles.tab} data-on={tab === t.key} onClick={() => setTab(t.key)} type="button">
            <t.icon size={18} />
            <span><b>{t.label}</b><small>{t.who}</small></span>
          </button>
        ))}
      </div>}
      <p className={styles.blurb}>{cur.blurb}</p>

      {tab === "counter" && <Counter sessions={sessions} reqs={reqs} sel={sel} setSel={setSel} refill={refill} patch={patch} end={end} approve={approve} full={freeCodes.length === 0} />}
      {tab === "floor" && <Floor sessions={sessions} reqs={reqs} send={sendFromFloor} refill={refill} />}
      {tab === "tv" && <TvScreen sessions={sessions} freeCount={freeCodes.length} />}
      <p className={styles.note}>{only ? "DEMO · SAMPLE DATA" : "DEMO · SAMPLE DATA · THE THREE SCREENS SHARE THE SAME SESSIONS, SO TRY A REFILL ON THE COUNTER AND WATCH THE TV"}</p>
    </div>
  )
}

/* ---------------------------------------------------------------- Counter */
function Counter({ sessions, reqs, sel, setSel, refill, patch, end, approve, full }: {
  sessions: Session[]; reqs: Req[]; sel: number; setSel: (n: number) => void; refill: (id: number) => void
  patch: (id: number, f: (s: Session) => Session) => void; end: (id: number) => void; approve: (r: Req) => void; full: boolean
}) {
  const [pay, setPay] = useState("Card")
  const [ending, setEnding] = useState(false)
  const [printed, setPrinted] = useState(false)
  const s = sessions.find((x) => x.id === sel)
  const c = (st: State) => sessions.filter((x) => stateOf(x) === st).length
  useEffect(() => { setEnding(false); setPrinted(false) }, [sel])
  return (
    <div className={styles.winFrame}>
      <div className={styles.winBar}><i /><i /><i /><span>yourlounge · Admin · Shisha · Counter</span></div>
      <div className={styles.counter}>
        <div className={styles.cLeft}>
          <div className={styles.chips}>
            <span className={styles.chip}><b style={{ color: "#16a34a" }}>{c("active")}</b> Running</span>
            <span className={styles.chip}><b style={{ color: "#d97706" }}>{c("refill")}</b> Refill soon</span>
            <span className={styles.chip}><b style={{ color: "#dc2626" }}>{c("expired")}</b> Time&apos;s up</span>
            <span className={styles.chip}><b>{c("paused")}</b> Paused</span>
            <span className={styles.chip}><b>{Math.max(0, 8 - sessions.length)}</b> Hookahs free</span>
            <button type="button" className={styles.newBtn} onClick={() => setSel(0)}>+ New session</button>
          </div>
          {reqs.length > 0 && (
            <div className={styles.reqBox}>
              <h4>Requests <span>{reqs.length}</span></h4>
              {reqs.map((r) => (
                <div key={r.id} className={styles.reqRow}>
                  <div><b>{r.station} · {r.flavour}</b><small>Sent from a floor POS · {rand(r.price)}</small></div>
                  <button type="button" className={styles.okBtn} disabled={full} onClick={() => approve(r)}>Approve</button>
                </div>
              ))}
            </div>
          )}
          <div className={styles.tiles}>
            {sessions.map((x) => {
              const st = stateOf(x)
              return (
                <button type="button" key={x.id} className={styles.tile} data-s={st} data-sel={sel === x.id} onClick={() => setSel(x.id)}>
                  <span className={styles.tileTop}><b>{x.station}</b><em data-s={st}>{LABEL[st]}</em></span>
                  <small>{x.code} · {x.flavour}{x.refills ? ` · ${x.refills} refill${x.refills > 1 ? "s" : ""}` : ""}</small>
                  <strong>{st === "expired" ? `${clock(x.left)} over` : clock(x.left)}</strong>
                  <i className={styles.tbar}><u style={{ width: `${st === "expired" ? 100 : Math.min(100, (x.left / SESSION) * 100)}%` }} /></i>
                </button>
              )
            })}
            {STATIONS.filter((st) => !sessions.some((x) => x.station === st) && !reqs.some((r) => r.station === st)).map((st) => (
              <button type="button" key={st} className={styles.freeTile} onClick={() => setSel(0)}>
                <span className={styles.tileTop}><b>{st}</b><em className={styles.freePill}>Free</em></span>
                <small>No session</small>
                <span className={styles.tapStart}>Tap to start here</span>
              </button>
            ))}
          </div>
        </div>
        <aside className={styles.cRight}>
          {s ? (
            <>
              <div className={styles.tkHead}>
                <div><h4>{s.station}</h4><small>Hookah {s.code} · {s.flavour}</small></div>
                <em data-s={stateOf(s)} className={styles.badge}>{LABEL[stateOf(s)]}</em>
              </div>
              <div className={styles.tkTime} data-s={stateOf(s)}>
                <strong>{clock(s.left)}</strong><span>{stateOf(s) === "expired" ? "over time" : s.paused ? "paused" : "left on coal"}</span>
                <i className={styles.tbar}><u style={{ width: `${stateOf(s) === "expired" ? 100 : Math.min(100, (s.left / SESSION) * 100)}%` }} /></i>
              </div>
              <div className={styles.tkBtns}>
                <button type="button" className={styles.pri} disabled={s.paused} onClick={() => refill(s.id)}><RefreshCw size={14} /> Refill · {rand(REFILL_PRICE)}</button>
                <button type="button" onClick={() => patch(s.id, (x) => ({ ...x, paused: !x.paused }))}>{s.paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}</button>
                <button type="button" onClick={() => setEnding(!ending)}>End…</button>
                <button type="button" onClick={() => setPrinted(true)}><Printer size={14} /> {printed ? "Sent to printer" : "Receipt"}</button>
              </div>
              {ending && (
                <div className={styles.endBox}>
                  <p>Paid by</p>
                  <div className={styles.pays}>{["Card", "Cash", "EFT"].map((m) => <button type="button" key={m} data-on={pay === m} onClick={() => setPay(m)}>{m}</button>)}</div>
                  <button type="button" className={styles.pri} onClick={() => end(s.id)}>End session · {rand(total(s))}</button>
                </div>
              )}
              <div className={styles.lines}>
                <div><span>{s.flavour}</span><span>{rand(s.price)}</span></div>
                {s.refills > 0 && <div><span>Refill × {s.refills}</span><span>{rand(s.refills * REFILL_PRICE)}</span></div>}
                <div className={styles.tot}><span>Total</span><span>{rand(total(s))}</span></div>
              </div>
            </>
          ) : (
            <NewSession key={sessions.length} />
          )}
        </aside>
      </div>
    </div>
  )
}

function NewSession() {
  const [fl, setFl] = useState(0)
  const [pay, setPay] = useState("Card")
  const [started, setStarted] = useState(false)
  return (
    <>
      <h4 className={styles.nsTitle}>New session</h4>
      <p className={styles.lab}>Flavour</p>
      <div className={styles.fGrid}>{FLAVOURS.map(([n, p], i) => <button type="button" key={n} data-on={fl === i} onClick={() => { setFl(i); setStarted(false) }}><b>{n}</b><small>{rand(p)}</small></button>)}</div>
      <p className={styles.lab}>Hookah</p>
      <div className={styles.hookahPick}><b>H-05</b><small>Auto-assigned · or scan the hookah&apos;s QR</small></div>
      <p className={styles.lab}>Paid by</p>
      <div className={styles.pays}>{["Card", "Cash", "EFT"].map((m) => <button type="button" key={m} data-on={pay === m} onClick={() => setPay(m)}>{m}</button>)}</div>
      <button type="button" className={`${styles.pri} ${styles.wide}`} onClick={() => setStarted(true)}>
        {started ? <><Check size={15} /> Started on H-05 (demo)</> : `Start · ${rand(FLAVOURS[fl][1])}`}
      </button>
    </>
  )
}

/* ---------------------------------------------------------------- Floor POS */
function Floor({ sessions, reqs, send, refill }: { sessions: Session[]; reqs: Req[]; send: (st: string, f: string, p: number) => void; refill: (id: number) => void }) {
  const [view, setView] = useState<"floor" | "order">("floor")
  const [table, setTable] = useState("Lounge 2")
  const [fl, setFl] = useState(3)
  const [sent, setSent] = useState(false)
  const busy = useMemo(() => new Set(sessions.map((s) => s.station)), [sessions])
  const needs = sessions.filter((s) => ["refill", "expired"].includes(stateOf(s)))
  const running = sessions.filter((s) => !["refill", "expired"].includes(stateOf(s)))
  const free = STATIONS.filter((t) => !busy.has(t) && !reqs.some((r) => r.station === t))
  return (
    <div className={styles.phoneWrap}>
      <div className={styles.phone}>
        <div className={styles.notch} />
        {view === "floor" ? (
          <div className={styles.pBody}>
            <div className={styles.pHead}><h4>Floor</h4><button type="button" className={styles.pri} onClick={() => { setView("order"); setSent(false) }}>+ New order</button></div>
            <p className={styles.pSum}>{running.length} running · {needs.length} need you · {free.length} tables free</p>
            {needs.length > 0 && <h5 className={styles.pSec}>Needs you now</h5>}
            {needs.map((s) => (
              <div key={s.id} className={styles.pCard} data-s={stateOf(s)}>
                <span className={styles.tileTop}><b>{s.station}</b><em data-s={stateOf(s)}>{LABEL[stateOf(s)]}</em></span>
                <small>{s.flavour}</small>
                <div className={styles.pRow}><strong>{stateOf(s) === "expired" ? `${clock(s.left)} over` : clock(s.left)}</strong><button type="button" className={styles.pri} onClick={() => refill(s.id)}>Refill</button></div>
              </div>
            ))}
            {reqs.length > 0 && <h5 className={styles.pSec}>Waiting at the counter</h5>}
            {reqs.map((r) => <div key={r.id} className={styles.pCard} data-s="wait"><span className={styles.tileTop}><b>{r.station}</b><em data-s="wait">Sent</em></span><small>{r.flavour} · {rand(r.price)}</small></div>)}
            <h5 className={styles.pSec}>Running</h5>
            {running.map((s) => <div key={s.id} className={styles.pCard} data-s={stateOf(s)}><span className={styles.tileTop}><b>{s.station}</b><em data-s={stateOf(s)}>{LABEL[stateOf(s)]}</em></span><small>{s.flavour}</small><strong className={styles.pTime}>{clock(s.left)}</strong></div>)}
            {free.length > 0 && <><h5 className={styles.pSec}>Free tables</h5><div className={styles.pFree}>{free.map((t) => <button type="button" key={t} onClick={() => { setTable(t); setView("order"); setSent(false) }}>{t}</button>)}</div></>}
          </div>
        ) : (
          <div className={styles.pBody}>
            <div className={styles.pHead}><h4>New order</h4><button type="button" onClick={() => setView("floor")}>Close</button></div>
            <p className={styles.lab}>Table</p>
            <div className={styles.pFree}>{STATIONS.filter((t) => t === table || !busy.has(t)).map((t) => <button type="button" key={t} data-on={table === t} onClick={() => { setTable(t); setSent(false) }}>{t}</button>)}</div>
            <p className={styles.lab}>Flavour</p>
            <div className={styles.fGrid}>{FLAVOURS.map(([n, p], i) => <button type="button" key={n} data-on={fl === i} onClick={() => { setFl(i); setSent(false) }}><b>{n}</b><small>{rand(p)}</small></button>)}</div>
            <p className={styles.lab}>Customer cellphone (optional)</p>
            <div className={styles.fake}>082 000 0000</div>
            <button type="button" className={`${styles.pri} ${styles.wide}`} disabled={sent} onClick={() => { send(table, FLAVOURS[fl][0], FLAVOURS[fl][1]); setSent(true) }}>
              {sent ? <><Check size={15} /> Sent to the counter</> : `Send to counter · ${rand(FLAVOURS[fl][1])}`}
            </button>
            {sent && <p className={styles.sentNote}>Now open the Counter tab to approve it.</p>}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- TV */
const TV_STATUS: Record<State, string> = { active: "#3FA7D6", refill: "#D9A441", expired: "#E5533D", paused: "#9B7FC7" }

function TvScreen({ sessions, freeCount }: { sessions: Session[]; freeCount: number }) {
  const [screen, setScreen] = useState<"venue" | "board" | "menu">("venue")
  const sorted = [...sessions].sort((a, b) => (stateOf(a) === "expired" ? -1e9 : a.left) - (stateOf(b) === "expired" ? -1e9 : b.left))
  const hero = sorted.find((s) => !s.paused)
  const R = 92, C = 2 * Math.PI * R
  return (
    <div className={styles.tvWrap}>
      <div className={styles.tvPills} role="group" aria-label="TV screens">
        {([["venue", "Lounge"], ["board", "Board"], ["menu", "Menu board"]] as const).map(([k, l]) => <button type="button" key={k} data-on={screen === k} onClick={() => setScreen(k)}>{l}</button>)}
        <span>The TV can rotate through these automatically</span>
      </div>
      <div className={styles.tv}>
        <div className={styles.tvTop}><b>Your Lounge</b><span>Shisha status</span><time>{new Date().toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", hour12: false })}</time></div>
        {screen === "venue" && (
          <div className={styles.tvLounge}>
            <div className={styles.hero}>
              {hero ? (
                <>
                  <svg viewBox="0 0 220 220" className={styles.ring} aria-hidden>
                    <circle cx="110" cy="110" r={R} fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="14" />
                    <circle cx="110" cy="110" r={R} fill="none" stroke={TV_STATUS[stateOf(hero)]} strokeWidth="14" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, hero.left / SESSION)))} transform="rotate(-90 110 110)" />
                  </svg>
                  <div className={styles.heroTxt}>
                    <small>Next to refill</small>
                    <h3>{hero.station}</h3>
                    <strong style={{ color: TV_STATUS[stateOf(hero)] }}>{stateOf(hero) === "expired" ? "Time's up" : clock(hero.left)}</strong>
                    <span>{hero.flavour}</span>
                  </div>
                </>
              ) : <div className={styles.heroTxt}><h3>Welcome</h3></div>}
            </div>
            <ul className={styles.burn}>
              {sorted.map((s) => (
                <li key={s.id}>
                  <span><b>{s.station}</b><small>{s.flavour}</small></span>
                  <em style={{ color: TV_STATUS[stateOf(s)] }}>{stateOf(s) === "expired" ? "Overdue" : clock(s.left)}</em>
                  <i><u style={{ width: `${stateOf(s) === "expired" ? 100 : Math.min(100, (s.left / SESSION) * 100)}%`, background: TV_STATUS[stateOf(s)] }} /></i>
                </li>
              ))}
              <li className={styles.freeRow}><span><b>{freeCount} hookahs free</b><small>Ask staff to start your session</small></span></li>
            </ul>
          </div>
        )}
        {screen === "board" && (
          <div className={styles.tvBoard}>
            {sessions.map((s) => {
              const st = stateOf(s)
              return (
                <div key={s.id} className={styles.tvCard} style={{ borderColor: TV_STATUS[st] }}>
                  <small style={{ color: TV_STATUS[st] }}>{LABEL[st]}</small>
                  <b>{s.station}</b>
                  <strong>{st === "expired" ? "00:00" : clock(s.left)}</strong>
                  <span>{s.flavour}</span>
                  <i><u style={{ width: `${st === "expired" ? 0 : Math.min(100, (s.left / SESSION) * 100)}%`, background: TV_STATUS[st] }} /></i>
                </div>
              )
            })}
            {Array.from({ length: Math.max(0, Math.min(freeCount, 8 - sessions.length)) }).map((_, i) => (
              <div key={`f${i}`} className={styles.tvCard} style={{ borderColor: "#3E9B6E" }}><small style={{ color: "#3E9B6E" }}>Available</small><b>H-0{5 + i}</b><strong>Ready</strong></div>
            ))}
          </div>
        )}
        {screen === "menu" && (
          <div className={styles.tvMenu}>
            <h3>Flavours</h3>
            <div>{FLAVOURS.map(([n, p]) => <p key={n}><span>{n}</span><i /><b>{rand(p)}</b></p>)}</div>
            <p className={styles.tvFine}>Refill {rand(REFILL_PRICE)}</p>
          </div>
        )}
        <div className={styles.ticker}>Ask our staff to start your session</div>
      </div>
    </div>
  )
}
