"use client"

// Stands in for the real button, which signs in with Meta. The demo never contacts Meta.
import { useState } from "react"

export function ConnectWhatsAppButton({ label = "Connect WhatsApp", className }: { label?: string; className?: string; config?: unknown; confirmMessage?: string; onConnected?: () => void }) {
  const [asked, setAsked] = useState(false)
  return (
    <div className="space-y-2">
      <button type="button" className={className} onClick={() => setAsked(true)}>{label}</button>
      {asked && <p role="status" className="text-sm text-stone-600">Connecting a number is switched off in the demo.</p>}
    </div>
  )
}
