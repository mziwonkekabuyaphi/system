"use client"

// The real Floor POS (the waiter's phone screen). Orders, refills and closes go to the demo Counter.

import { useState } from "react"
import { ShishaFloorPos } from "../../admin/shisha/ShishaFloorPos"
import type { ShishaDemo } from "./demoState"

export function FloorDemo({ demo }: { demo: ShishaDemo }) {
  const [sent, setSent] = useState(false)
  const done = (ok: boolean) => {
    if (ok) setSent(true)
    return Promise.resolve(ok)
  }
  return (
    <div>
      <ShishaFloorPos
        snap={demo.snap}
        timezone="Africa/Johannesburg"
        busy={false}
        notice={sent ? { kind: "success", text: "Sent to the counter. Open Counter to accept it." } : null}
        onDismissNotice={() => setSent(false)}
        onOrder={(input) => done(demo.floorOrder(input))}
        onRefill={(s) => done(demo.floorRefill(s))}
        onEnd={(s, method) => done(demo.floorEnd(s, method))}
      />
    </div>
  )
}
