"use client"

// The real Counter screen fed with sample data. No onQrPaid, so "Pay by QR" is never offered.

import { ShishaCounter } from "../../admin/shisha/ShishaCounter"
import { RequestsPanel } from "../../admin/shisha/ShishaManager"
import type { ShishaDemo } from "./demoState"

export function CounterDemo({ demo }: { demo: ShishaDemo }) {
  const { snap, occupiedDeviceIds } = demo
  return (
    <ShishaCounter
      snap={snap}
      timezone="Africa/Johannesburg"
      busy={false}
      noPrinter
      occupiedDeviceIds={occupiedDeviceIds}
      requestsSlot={
        snap.requests.length > 0 ? (
          <RequestsPanel
            embedded
            snap={snap}
            busy={false}
            occupiedDeviceIds={occupiedDeviceIds}
            onAccept={async (req, input) => demo.accept(req, input)}
            onReject={async (req, reason) => {
              demo.reject(req, reason)
              return true
            }}
          />
        ) : null
      }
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
