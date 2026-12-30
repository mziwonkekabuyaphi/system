"use client"

// app/queue/LocationsDemo.tsx
//
// An interactive mock of Settings > Locations (Business plan): switch between branches, give a branch its own
// opening hours, add another branch, and see the archive rules. Every name, number and time is made up.

import { useIndustry } from "./IndustryContext"
import { useState } from "react"
import styles from "./liveExtras.module.css"

interface Branch {
  id: string
  name: string
  slug: string
  isDefault: boolean
  staff: string[]
  waiting: Array<[string, string]>
  ownHours: boolean
}

const SHOP_HOURS = "Mon – Fri 08:00 – 18:00 · Sat 08:00 – 14:00"
const OWN_HOURS = "Mon – Sat 09:00 – 20:00 · Sun 10:00 – 16:00"

const START: Branch[] = [
  { id: "sandton", name: "Sandton branch", slug: "sandton", isDefault: true, staff: ["Thabo", "Lerato"], waiting: [["B014", "Sipho M."], ["B015", "Naledi P."]], ownHours: false },
]

const MORE: Array<Omit<Branch, "isDefault" | "ownHours">> = [
  { id: "rosebank", name: "Rosebank branch", slug: "rosebank", staff: ["Jaco"], waiting: [] },
  { id: "fourways", name: "Fourways branch", slug: "fourways", staff: ["Zanele", "Pieter"], waiting: [["B003", "Amanda K."]] },
]

export function LocationsDemo() {
  const { industry } = useIndustry()
  const [branches, setBranches] = useState<Branch[]>(START)
  const [activeId, setActiveId] = useState("sandton")
  const [archived, setArchived] = useState<string[]>([])
  const [note, setNote] = useState("")

  const active = branches.find((b) => b.id === activeId) ?? branches[0]
  const nextToAdd = MORE.find((m) => !branches.some((b) => b.id === m.id))

  function addBranch() {
    if (!nextToAdd) return
    setBranches((bs) => [...bs, { ...nextToAdd, isDefault: false, ownHours: false }])
    setActiveId(nextToAdd.id)
    setArchived((a) => a.filter((id) => id !== nextToAdd.id))
    setNote("")
  }

  function toggleHours() {
    setBranches((bs) => bs.map((b) => (b.id === active.id ? { ...b, ownHours: !b.ownHours } : b)))
  }

  function makeDefault() {
    setBranches((bs) => bs.map((b) => ({ ...b, isDefault: b.id === active.id })))
    setNote(`${active.name} is now the default. Customers who don’t pick a branch go here.`)
  }

  function archive() {
    if (active.isDefault) return setNote("Make another location the default first, then you can archive this one.")
    if (active.waiting.length > 0) return setNote("People are still waiting here, so this branch can’t be archived yet.")
    const rest = branches.filter((b) => b.id !== active.id)
    setBranches(rest)
    setArchived((a) => [...a, active.id])
    setActiveId(rest[0].id)
    setNote(`${active.name} is archived. It’s hidden from customers and staff, its history is kept, and you can restore it.`)
  }

  function restore(id: string) {
    const m = MORE.find((x) => x.id === id)
    if (!m) return
    setBranches((bs) => [...bs, { ...m, isDefault: false, ownHours: false }])
    setArchived((a) => a.filter((x) => x !== id))
    setActiveId(id)
    setNote("")
  }

  return (
    <div className={styles.pair}>
      <div className={styles.card}>
        <span className={styles.cardTitle}>Settings · Locations</span>
        <span className={styles.cardSub}>Each location has its own queue, bookings, staff and opening hours.</span>

        <span className={styles.group}>Your locations</span>
        <div className={styles.row} role="tablist" aria-label="Locations">
          {branches.map((b) => (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={b.id === active.id}
              className={styles.pill}
              aria-pressed={b.id === active.id}
              onClick={() => {
                setActiveId(b.id)
                setNote("")
              }}
            >
              {b.name}
              {b.isDefault ? " · default" : ""}
            </button>
          ))}
          {nextToAdd && (
            <button type="button" className={styles.ghostBtn} onClick={addBranch}>+ Add a branch</button>
          )}
        </div>

        <span className={styles.group}>Who works at {active.name}</span>
        <div className={styles.row}>
          {active.staff.map((s) => (
            <span key={s} className={styles.pill} aria-pressed="true">{s}</span>
          ))}
        </div>
        <span className={styles.hint}>Only these people can take appointments at this branch.</span>

        <span className={styles.group}>Opening hours</span>
        <button type="button" className={styles.switchRow} role="switch" aria-checked={active.ownHours} onClick={toggleHours}>
          <span className={styles.switchBox} data-on={active.ownHours} aria-hidden="true"><i /></span>
          <span>
            <span className={styles.optTitle}>This branch has its own opening hours</span>
            <span className={styles.optText}>{active.ownHours ? OWN_HOURS : `Follows the shop’s hours: ${SHOP_HOURS}`}</span>
          </span>
        </button>

        <span className={styles.group}>Manage</span>
        <div className={styles.row}>
          {!active.isDefault && <button type="button" className={styles.ghostBtn} onClick={makeDefault}>Make default</button>}
          <button type="button" className={styles.ghostBtn} onClick={archive}>Archive this branch</button>
        </div>
        {note && <span className={styles.hint} role="status">{note}</span>}
        {archived.length > 0 && (
          <div className={styles.row} style={{ marginTop: 10 }}>
            {archived.map((id) => (
              <button key={id} type="button" className={styles.ghostBtn} onClick={() => restore(id)}>
                Restore {MORE.find((m) => m.id === id)?.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.phoneWrap}>
        <div className={styles.browser}>
          <div className={styles.browserBar}>
            <span className={styles.browserDots} aria-hidden="true"><i /><i /><i /></span>
            <span className={styles.browserUrl}>…/kiosk/{industry.id}?loc={active.slug}</span>
            <span className={styles.browserState} data-live="true">Live</span>
          </div>
          <div className={styles.site}>
            <span className={styles.siteName}>{industry.shop} · {active.name}</span>
            <span className={styles.siteKicker}>This branch&rsquo;s own queue</span>
            {active.waiting.length > 0 ? (
              <span className={styles.siteList}>
                {active.waiting.map(([n, who], i) => (
                  <span key={n} className={styles.siteRow}><span>{n} · {who}</span><b>{i === 0 ? "Next up" : "Waiting"}</b></span>
                ))}
              </span>
            ) : (
              <span className={styles.siteList}>
                <span className={styles.siteRow}><span>Nobody waiting</span><b>Walk-ins welcome</b></span>
              </span>
            )}
            <span className={styles.siteBtns}>
              <span className={styles.siteBtn} style={{ background: "#F59E0B" }}>Join the queue</span>
              <span className={`${styles.siteBtn} ${styles.siteBtnGhost}`} style={{ borderColor: "#F59E0B" }}>Book a time</span>
            </span>
          </div>
        </div>
        <span className={styles.fine}>
          Every branch has its own kiosk and waiting-area TV links. An example. Names, numbers and times are made up.
        </span>
      </div>
    </div>
  )
}
