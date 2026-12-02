// components/site/AnnouncementBar.tsx
"use client"

import { useEffect, useState } from "react"

import { announcementKey, announcementState } from "@/lib/site/announcement"
import type { AnnouncementTone, SiteAnnouncement } from "@/lib/site/types"

const TONES: Record<AnnouncementTone, { bg: string; ink: string }> = {
  info: { bg: "#17181C", ink: "#FFFFFF" },
  warning: { bg: "#FBBF24", ink: "#1F1300" },
  success: { bg: "#15803D", ink: "#FFFFFF" },
}

/**
 * The notice strip at the very top of a landing page. The page is cached for a few minutes, so the server only
 * decides the first paint; once loaded the browser checks the dates again (in the shop's time zone), so an
 * announcement that ends tonight disappears tonight without anyone pressing Publish. A visitor who closes it
 * doesn't see it again during that visit (sessionStorage, nothing stored on our side); a changed message shows again.
 * In the owner's preview it always shows, with a note when visitors would not see it yet / any more.
 */
export function AnnouncementBar({ a, timezone, initiallyLive, preview }: { a: SiteAnnouncement; timezone: string; initiallyLive: boolean; preview: boolean }) {
  const [live, setLive] = useState(initiallyLive)
  const [closed, setClosed] = useState(false)
  const key = announcementKey(a)

  useEffect(() => {
    setLive(announcementState(a, timezone) === "live")
    if (!a.dismissible || preview) return
    try {
      if (sessionStorage.getItem(key) === "1") setClosed(true)
    } catch {
      /* storage blocked: the bar just shows */
    }
  }, [a, timezone, key, preview])

  if (!a.text || closed) return null
  if (!live && !preview) return null

  const t = TONES[a.tone]
  const state = announcementState(a, timezone)
  const note = preview && state !== "live" ? (state === "scheduled" ? `Preview only: starts ${a.startsOn}` : `Preview only: ended ${a.endsOn}`) : ""

  return (
    <div className="relative px-10 py-2.5 text-center text-sm font-medium" style={{ background: t.bg, color: t.ink }} role="note">
      {a.text}
      {a.linkUrl && a.linkLabel && (
        <a href={a.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="ml-2 font-bold underline underline-offset-4">
          {a.linkLabel}
        </a>
      )}
      {note && <span className="ml-2 rounded bg-black/25 px-1.5 py-0.5 text-xs font-semibold">{note}</span>}
      {a.dismissible && (
        <button
          type="button"
          aria-label="Close announcement"
          className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-lg leading-none opacity-80 hover:opacity-100"
          onClick={() => {
            setClosed(true)
            if (preview) return
            try {
              sessionStorage.setItem(key, "1")
            } catch {
              /* fine */
            }
          }}
        >
          ×
        </button>
      )}
    </div>
  )
}
