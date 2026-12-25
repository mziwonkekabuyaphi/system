// app/admin/shisha/ShishaTip.tsx
//
// Tip picker shown on every "End session" screen (counter, Sessions page, accepting a close request).
// It owns only what the person is typing; the parent gets the result through onChange and decides what
// to do with it. The server re-checks everything (amount, method, tips switched on), so this file only
// has to be convenient.
"use client"

import { useEffect, useRef, useState } from "react"

import {
  PAYMENT_METHODS,
  TIP_MAX,
  TIP_PERCENT_PRESETS,
  paymentMethodLabel,
  type ShishaTipInput,
} from "./shisha-types"

type Choice = "none" | "custom" | `${number}`

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100

/** What the parent keeps: the tip to send (null = no tip) and whether the typed amount can be sent. */
export interface TipState {
  tip: ShishaTipInput | null
  valid: boolean
}

export const NO_TIP: TipState = { tip: null, valid: true }

const CHIP =
  "min-h-[40px] rounded-lg border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
const CHIP_OFF = "border-line-strong bg-card text-ink hover:bg-tint"
const CHIP_ON = "border-ink bg-ink text-card"
const FIELD =
  "h-10 w-full rounded-lg border border-line-strong bg-card px-3 text-sm text-ink outline-none focus:border-ink"

export function TipPicker({
  base,
  currency,
  sessionMethod,
  disabled = false,
  onChange,
}: {
  /** What the customer owes (session total). The percentage buttons are worked out from this. */
  base: number
  currency: string
  /** How the session was / is being paid. The tip follows it unless staff pick another method. */
  sessionMethod: string | null
  disabled?: boolean
  onChange: (state: TipState) => void
}) {
  const [choice, setChoice] = useState<Choice>("none")
  const [custom, setCustom] = useState("")
  const [method, setMethod] = useState<string>("")

  // Always call the latest onChange without re-running the effect when the parent re-renders.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const customNumber = Number(custom.replace(",", "."))
  const customValid = custom.trim() !== "" && Number.isFinite(customNumber) && customNumber > 0 && customNumber <= TIP_MAX

  let amount = 0
  let valid = true
  if (choice === "custom") {
    valid = custom.trim() === "" || customValid
    amount = customValid ? round2(customNumber) : 0
  } else if (choice !== "none") {
    amount = round2((base * Number(choice)) / 100)
  }

  // The tip follows the session's payment method until staff pick another one for the tip itself.
  const effectiveMethod = method || sessionMethod || PAYMENT_METHODS[0].value
  useEffect(() => {
    onChangeRef.current(
      amount > 0 && valid
        ? { tip: { amount, method: effectiveMethod }, valid: true }
        : { tip: null, valid },
    )
  }, [amount, valid, effectiveMethod])

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Tip (optional)</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={choice === "none"}
          onClick={() => setChoice("none")}
          className={`${CHIP} ${choice === "none" ? CHIP_ON : CHIP_OFF}`}
        >
          No tip
        </button>
        {TIP_PERCENT_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled || base <= 0}
            aria-pressed={choice === String(p)}
            onClick={() => setChoice(String(p) as Choice)}
            className={`${CHIP} ${choice === String(p) ? CHIP_ON : CHIP_OFF}`}
          >
            {p}% · {formatMoney(round2((base * p) / 100), currency)}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          aria-pressed={choice === "custom"}
          onClick={() => setChoice("custom")}
          className={`${CHIP} ${choice === "custom" ? CHIP_ON : CHIP_OFF}`}
        >
          Other
        </button>
      </div>

      {choice === "custom" && (
        <label className="block space-y-1 text-sm">
          <span className="text-ink-muted">Tip amount</span>
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            disabled={disabled}
            className={FIELD}
            autoFocus
          />
          {!valid && <span className="text-xs text-accent">Enter an amount above 0.</span>}
        </label>
      )}

      {amount > 0 && valid && (
        <label className="block space-y-1 text-sm">
          <span className="text-ink-muted">
            Tip of {formatMoney(amount, currency)} paid by
            {!method && sessionMethod ? ` (same as the session: ${paymentMethodLabel(sessionMethod)})` : ""}
          </span>
          <select
            value={effectiveMethod}
            onChange={(e) => setMethod(e.target.value)}
            disabled={disabled}
            className={FIELD}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
