"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export function AutoRefresh() {
  const router = useRouter()
  useEffect(() => {
    const t = setInterval(() => {
      // Don't redraw while someone is choosing a staff member.
      if (!document.hidden && document.activeElement?.tagName !== "SELECT") router.refresh()
    }, 30_000)
    return () => clearInterval(t)
  }, [router])
  return null
}
