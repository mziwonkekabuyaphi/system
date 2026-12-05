// components/site/Scheduled.tsx
"use client"

import { useEffect, useState, type ReactNode } from "react"

import { describeSchedule, scheduleState, type SiteSchedule } from "@/lib/site/schedule"

/**
 * Shows its content only while the owner's schedule says so (dates and/or weekdays, in the shop's time zone).
 * The landing page is cached for a few minutes, so the server only decides the first paint; once loaded the browser
 * checks again, which means "Friday to Sunday only" switches itself on and off without anyone pressing Publish.
 * In the owner's preview the content always shows, with a small "Preview only" note when visitors wouldn't see it now.
 */
export function Scheduled({ schedule, timezone, initiallyLive, preview, what, children }: {
  schedule: SiteSchedule
  timezone: string
  initiallyLive: boolean
  preview: boolean
  /** What it is, for the preview note ("offer banner", "gift voucher card"...). */
  what: string
  children: ReactNode
}) {
  const [live, setLive] = useState(initiallyLive)
  const key = JSON.stringify(schedule)

  useEffect(() => {
    setLive(scheduleState(schedule, timezone) === "live")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `schedule`
  }, [key, timezone])

  if (!live && !preview) return null
  return (
    <>
      {children}
      {!live && preview && (
        <p className="bg-black/80 px-3 py-1 text-center text-xs font-semibold text-white" role="note">
          Preview only: this {what} isn’t showing to visitors right now ({describeSchedule(schedule)}).
        </p>
      )}
    </>
  )
}
