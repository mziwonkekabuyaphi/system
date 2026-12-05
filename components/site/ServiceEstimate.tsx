// components/site/ServiceEstimate.tsx
"use client"

import { useEffect, useState } from "react"

import { estimateText } from "@/lib/site/estimates"
import { fetchSiteStatus } from "./status-client"

/**
 * "Join now: about 20 min wait, done in about 50 min", under a service. The wait is the live queue's (the page itself is cached,
 * so it's asked for after load and every minute while the tab is visible); the "done in" adds this service's own length.
 * Until the first answer, or if there is none, it stays blank, so the page never shows a wrong or half-loaded number.
 */
export function ServiceEstimate({ slug, durationMinutes, color }: { slug: string; durationMinutes: number; color: string }) {
  const [wait, setWait] = useState<number | null>(null)

  useEffect(() => {
    let stopped = false
    async function load() {
      if (document.visibilityState === "hidden") return
      const data = await fetchSiteStatus(slug)
      if (!stopped && data?.queue) setWait(data.queue.estimatedWaitMinutes)
    }
    void load()
    const id = window.setInterval(load, 60_000)
    document.addEventListener("visibilitychange", load)
    return () => {
      stopped = true
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", load)
    }
  }, [slug])

  return (
    <span className="block min-h-5 w-full text-sm" style={{ color }} aria-live="polite">
      {wait === null ? "" : estimateText(wait, durationMinutes)}
    </span>
  )
}
