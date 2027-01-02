"use client"

import { useState } from "react"

import { btn, inputCls } from "../orders/ui"
import type { RecentSale } from "./types"

export function VoidForm({
  sale,
  amount,
  busy,
  onCancel,
  onConfirm,
}: {
  sale: RecentSale
  amount: string
  busy: boolean
  onCancel: () => void
  onConfirm: (reason: string, restock: boolean) => void
}) {
  const [reason, setReason] = useState("")
  const [restock, setRestock] = useState(true)

  return (
    <div className="w-full basis-full space-y-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4">
      <input
        className={inputCls}
        placeholder="Why is this sale being voided?"
        aria-label="Reason"
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {sale.hasProducts && (
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={restock}
            onChange={(e) => setRestock(e.target.checked)}
          />
          <span>
            Put the products back in stock
            <span className="mt-0.5 block text-xs text-admin-text/55">
              Untick if they are damaged, not returned, or already counted in a stock take.
            </span>
          </span>
        </label>
      )}
      <p className="text-xs text-admin-text/60">Give back {amount} yourself. Voiding doesn’t refund the card or EFT payment.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className={btn.danger}
          disabled={busy || reason.trim().length < 3}
          onClick={() => onConfirm(reason, sale.hasProducts && restock)}
        >
          {busy ? "Voiding…" : `Void sale #${sale.number}`}
        </button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={onCancel}>
          Keep sale
        </button>
      </div>
    </div>
  )
}
