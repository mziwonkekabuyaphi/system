"use client"

// components/site/CopyCode.tsx: the offer code as a coupon that copies itself when tapped.

import { useState } from "react"
import { Check, Copy } from "lucide-react"

export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // The code is on screen, so the customer can still type it.
    }
  }
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full border-2 border-dashed border-current px-3.5 py-1 text-xs font-bold tracking-wider">
      <span aria-live="polite">{copied ? "Copied" : `Use code ${code}`}</span>
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  )
}
