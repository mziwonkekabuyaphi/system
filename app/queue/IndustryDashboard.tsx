"use client"

// app/queue/IndustryDashboard.tsx
//
// "What you see" on an industry page: the same Live Queue and Appointments screens as the product
// pages, showing that industry's example shop and services.

import { useState } from "react"
import styles from "./demo.module.css"
import own from "./salonDiary.module.css"
import { useIndustry } from "./IndustryContext"
import { SalonQueueDemo } from "./SalonQueueDemo"
import { SalonDiaryDemo } from "./SalonDiaryDemo"

const TABS = [["queue", "Live queue"], ["appointments", "Appointments"]] as const

export function IndustryDashboard() {
  const { industry } = useIndustry()
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("queue")

  return (
    <div style={{ marginTop: 24 }}>
      <div className={own.tabs} role="group" aria-label="Dashboard screens">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} className={own.tab} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "queue" ? <SalonQueueDemo shop={{ name: industry.shop, initial: industry.initial, services: industry.services }} /> : <SalonDiaryDemo shop={{ name: industry.shop, initial: industry.initial, services: industry.services }} />}
      <div className={styles.dashFine} style={{ marginTop: 12 }}>
        An example dashboard. Names, numbers and times are made up. <a href={`/queue/dashboard?industry=${industry.id}`}>Try the full dashboard</a>.
      </div>
    </div>
  )
}
