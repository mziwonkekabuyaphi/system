"use client"

// The live demo looks like the real admin, so the marketing top bar and footer stay off it.

import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

export function HideOnDemo({ children }: { children: ReactNode }) {
  return usePathname() === "/shisha/dashboard" ? null : <>{children}</>
}
