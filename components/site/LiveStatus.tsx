// components/site/LiveStatus.tsx
"use client"

import { useEffect, useState } from "react"

import type { SiteStatusResponse } from "@/app/api/site/status/route"
import type { Palette } from "./booking-sections"

/**
 * "Open now" and "N waiting" pills for the Booking & Queue page. The page is cached, so this asks
 * /api/site/status after it loads and again every minute while the tab is visible. Until the first answer
 * (or if it fails) nothing is drawn, so the page never shows a wrong or half-loaded state.
 */
export function LiveStatus({ slug, p, showOpen, showQueue }: { slug: string; p: Palette; showOpen: boolean; showQueue: boolean }) {
  const [data, setData] = useState<SiteStatusResponse | null>(null)

  useEffect(() => {
    if (!showOpen && !showQueue) return
    let stopped = false
    async function load() {
      if (document.visibilityState === "hidden") return
      try {
        const res = await fetch(`/api/site/status?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
        if (res.ok && !stopped) setData((await res.json()) as SiteStatusResponse)
      } catch {
        /* offline or blocked: keep whatever is shown */
      }
    }
    void load()
    const id = window.setInterval(load, 60_000)
    document.addEventListener("visibilitychange", load)
    return () => {
      stopped = true
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", load)
    }
  }, [slug, showOpen, showQueue])

  const open = showOpen ? data?.open : null
  const queue = showQueue ? data?.queue : null
  const pills: { key: string; dot: string; text: string }[] = []

  if (open?.state === "open") pills.push({ key: "open", dot: "#22C55E", text: `Open now · closes ${open.closesAt}` })
  else if (open?.state === "closed") {
    pills.push({ key: "open", dot: "#EF4444", text: open.opensAt ? `Closed · opens ${open.opensOn === "today" ? "today at" : open.opensOn === "tomorrow" ? "tomorrow at" : `${open.opensOn} at`} ${open.opensAt}` : "Closed right now" })
  }
  if (queue) {
    const line =
      queue.waiting === 0 && queue.estimatedWaitMinutes === 0
        ? "No queue right now · walk straight in"
        : `${queue.waiting} ${queue.waiting === 1 ? "person" : "people"} waiting${queue.estimatedWaitMinutes > 0 ? ` · about ${queue.estimatedWaitMinutes} min` : ""}`
    pills.push({ key: "queue", dot: queue.estimatedWaitMinutes > 30 ? "#F59E0B" : "#22C55E", text: line })
  }
  if (pills.length === 0) return null

  return (
    <div className="mb-5 flex flex-wrap gap-2" aria-live="polite">
      {pills.map((x) => (
        <span key={x.key} className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold" style={{ background: p.card, borderColor: p.line, color: p.ink }}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.dot }} aria-hidden />
          {x.text}
        </span>
      ))}
    </div>
  )
}
