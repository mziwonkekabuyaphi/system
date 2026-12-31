// app/admin/shisha/CounterQrDialog.tsx
// The QR the customer scans. Checks every 3 seconds, and starts the session once the payment is confirmed.
"use client"

import { useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
import { cancelCounterQr, counterQrStatus } from "./qr-actions"

const BTN = "min-h-[44px] rounded-xl border border-line-strong bg-card px-4 text-sm font-medium text-ink hover:bg-tint disabled:opacity-50"

export function CounterQrDialog({ requestId, url, amount, testMode, onPaid, onClose }: {
  requestId: string
  url: string
  amount: string
  testMode: boolean
  onPaid: () => void
  onClose: () => void
}) {
  const [image, setImage] = useState("")
  const [error, setError] = useState("")
  const [cancelling, setCancelling] = useState(false)
  const done = useRef(false)
  const paid = useRef(onPaid)
  paid.current = onPaid

  useEffect(() => {
    QRCode.toDataURL(url, { width: 280, margin: 2 })
      .then(setImage)
      .catch(() => setError("Couldn't draw the QR code. Cancel and try again."))
  }, [url])

  useEffect(() => {
    const t = setInterval(async () => {
      const status = await counterQrStatus(requestId).catch(() => null)
      if (done.current || status !== "paid") return
      done.current = true
      clearInterval(t)
      paid.current()
    }, 3000)
    return () => clearInterval(t)
  }, [requestId])

  async function cancel() {
    setCancelling(true)
    const result = await cancelCounterQr(requestId).catch(() => ({ ok: false as const, error: "Couldn't cancel. Please try again." }))
    setCancelling(false)
    if (!result.ok) return setError(result.error)
    done.current = true
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Pay by QR">
      <div className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-card p-5 text-center text-ink">
        <p className="text-2xl font-semibold tabular-nums">{amount}</p>
        {testMode && <p className="text-sm font-semibold text-warn">Test mode: no real money moves.</p>}
        {image && <img src={image} alt="QR code to pay" className="mx-auto rounded-lg bg-white" width={280} height={280} />}
        <p className="text-sm text-ink-muted">Ask the customer to scan with their phone camera. Waiting for payment…</p>
        {error && <p role="alert" className="text-sm text-accent">{error}</p>}
        <div className="flex justify-center gap-2">
          <button type="button" className={BTN} onClick={() => void cancel()} disabled={cancelling}>Cancel payment</button>
          <button type="button" className={BTN} onClick={onClose}>Close, keep waiting</button>
        </div>
      </div>
    </div>
  )
}
