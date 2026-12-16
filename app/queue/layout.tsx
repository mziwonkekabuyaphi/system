// app/queue/layout.tsx
//
// Wraps every page of the ZozoQueue marketing site (/queue, /queue/how-it-works, /queue/pricing, /queue/live,
// /queue/docs/*). Metadata only: each page still renders its own QueueNav and QueueFooter, exactly as before.
// Pages with their own `metadata` keep their full titles (there is deliberately no title template).
// Public: nothing under /queue needs a login. (Staff screens live at /admin, the kiosk at /kiosk/{slug}.)

import type { ReactNode } from "react"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "ZozoQueue",
  description: "ZozoQueue booking and queue management",
}

export default function QueueLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
