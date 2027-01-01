"use client"

// The real Sessions screen, on the same sample data as Counter and Floor POS.

import { SessionsPanel } from "../../admin/shisha/ShishaManager"
import type { ShishaDemo } from "./demoState"

export function SessionsDemo({ demo }: { demo: ShishaDemo }) {
  return (
    <SessionsPanel
      snap={demo.snap}
      timezone="Africa/Johannesburg"
      canOperate
      busy={false}
      occupiedDeviceIds={demo.occupiedDeviceIds}
      onStart={async (input) => demo.start(input)}
      onPause={demo.pause}
      onResume={demo.resume}
      onRefill={demo.refill}
      onEnd={async (s, method, tip) => {
        demo.end(s, method, tip)
        return true
      }}
    />
  )
}
