// components/site/OfferPopup.tsx
"use client"

import { useEffect, useRef } from "react"

import { scheduleState } from "@/lib/site/schedule"
import type { SitePopup } from "@/lib/site/types"
import type { Palette } from "./shared-sections"

const REPEAT_AFTER_MS = 7 * 24 * 3_600_000

/** A short stable id for "the visitor already saw THIS offer", so a changed offer shows again. */
function popupKey(p: SitePopup): string {
  let h = 5381
  const s = `${p.title}|${p.text}|${p.code}`
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return `zw_popup_${h.toString(36)}`
}

/**
 * The welcome offer. It uses the browser's own <dialog> (focus stays inside it, Esc closes it, the page behind can't be
 * clicked), opens once after the owner's delay, and is remembered for a week on that device (localStorage, a timestamp
 * only, nothing about the visitor). It never opens while the schedule says it shouldn't. In the owner's preview it opens
 * after a moment every time, without being remembered, so they can see it.
 */
export function OfferPopup({ popup, href, timezone, preview, p, accent, accentInk }: {
  popup: SitePopup
  /** wa.me link with the message ready, or "" when the shop has no WhatsApp number. */
  href: string
  timezone: string
  preview: boolean
  p: Palette
  accent: string
  accentInk: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const key = popupKey(popup)
  const schedKey = JSON.stringify(popup.schedule)

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (!preview) {
      if (scheduleState(popup.schedule, timezone) !== "live") return
      try {
        const seen = Number(localStorage.getItem(key))
        if (seen && Date.now() - seen < REPEAT_AFTER_MS) return
      } catch {
        /* storage blocked: it just shows */
      }
    }
    const t = window.setTimeout(() => {
      if (!dlg.isConnected || dlg.open) return
      try {
        dlg.showModal()
      } catch {
        return
      }
      if (!preview) {
        try {
          localStorage.setItem(key, String(Date.now()))
        } catch {
          /* fine */
        }
      }
    }, (preview ? 1.5 : popup.delaySeconds) * 1000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `schedKey` stands for `popup.schedule`
  }, [key, schedKey, popup.delaySeconds, timezone, preview])

  const close = () => ref.current?.close()
  return (
    <dialog
      ref={ref}
      aria-labelledby="zw-popup-title"
      onClick={(e) => { if (e.target === ref.current) close() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-0 shadow-2xl backdrop:bg-black/60"
      style={{ background: p.card, color: p.ink, borderColor: p.line }}
    >
      <div className="relative p-6 sm:p-7">
        <button type="button" aria-label="Close" onClick={close} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-xl leading-none opacity-70 hover:opacity-100" style={{ color: p.ink }}>×</button>
        {popup.title && <h2 id="zw-popup-title" className="pr-8 text-2xl font-bold tracking-tight">{popup.title}</h2>}
        {popup.text && <p className="mt-2 text-[16px] leading-relaxed" style={{ color: p.muted }}>{popup.text}</p>}
        {popup.code && (
          <p className="mt-4">
            <span className="inline-block rounded-lg border-2 border-dashed px-3 py-1.5 font-mono text-sm font-bold tracking-widest" style={{ borderColor: p.line }}>Use code {popup.code}</span>
          </p>
        )}
        <div className="mt-6 grid gap-2">
          {href ? (
            <a href={href} autoFocus onClick={close} className="block rounded-xl px-5 py-3.5 text-center text-[15px] font-bold" style={{ background: accent, color: accentInk }}>
              {popup.buttonLabel || "Claim on WhatsApp"}
            </a>
          ) : (
            <button type="button" autoFocus onClick={close} className="block rounded-xl px-5 py-3.5 text-center text-[15px] font-bold" style={{ background: accent, color: accentInk }}>Got it</button>
          )}
          {href && <button type="button" onClick={close} className="rounded-xl px-5 py-2.5 text-sm font-medium opacity-80 hover:opacity-100">No thanks</button>}
        </div>
      </div>
    </dialog>
  )
}
