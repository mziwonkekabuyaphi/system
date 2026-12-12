// components/site/SignupForm.tsx
"use client"

import { useState } from "react"

import { consentText, normalizePhone, privacyLine } from "@/lib/site/signup"
import type { Palette } from "./shared-sections"

type State = { kind: "idle" } | { kind: "sending" } | { kind: "done" } | { kind: "error"; message: string }

/**
 * "Join our list": a WhatsApp number, an optional first name and an UNTICKED consent box (the visitor has to tick it themselves).
 * The consent sentence and the privacy line come from lib/site/signup.ts, the same text the server stores with the sign-up. A hidden
 * field catches bots (people never see it, and it is named so browsers don't auto-fill it). After a good sign-up the visitor is
 * only ever told "you're on the list", the same message whether or not the number was already there. In the owner's preview the
 * form can't be sent (the page isn't published yet).
 */
export function SignupForm({ slug, shopName, intro, buttonLabel, p, accent, accentInk, dark, preview }: {
  slug: string
  shopName: string
  intro: string
  buttonLabel: string
  p: Palette
  accent: string
  accentInk: string
  dark: boolean
  preview: boolean
}) {
  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  const [agreed, setAgreed] = useState(false)
  const [trap, setTrap] = useState("")
  const [state, setState] = useState<State>({ kind: "idle" })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (preview || state.kind === "sending") return
    if (!normalizePhone(phone)) return setState({ kind: "error", message: "That number doesn’t look right. Please include your area code, for example 082 123 4567." })
    if (!agreed) return setState({ kind: "error", message: "Please tick the box so we know you’re happy to hear from us." })
    setState({ kind: "sending" })
    try {
      const res = await fetch("/api/site/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, phone, name, consent: agreed, website: trap }),
      })
      if (res.ok) return setState({ kind: "done" })
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      setState({
        kind: "error",
        message:
          body?.error === "phone" ? "That number doesn’t look right. Please include your area code, for example 082 123 4567."
          : body?.error === "consent" ? "Please tick the box so we know you’re happy to hear from us."
          : body?.error === "busy" ? "Too many tries just now. Please wait a few minutes and try again."
          : "Something went wrong. Please try again in a moment.",
      })
    } catch {
      setState({ kind: "error", message: "We couldn’t reach the server. Please check your connection and try again." })
    }
  }

  const field = "w-full rounded-xl border px-3.5 py-3 text-base outline-none"
  const style = { background: p.soft, borderColor: p.line, color: p.ink, colorScheme: dark ? "dark" : "light" } as const
  const label = "mb-1 block text-sm font-semibold"

  if (state.kind === "done") {
    return (
      <div role="status" className="rounded-2xl border p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
        <p className="text-lg font-bold">You’re on the list.</p>
        <p className="mt-1 text-[15px]" style={{ color: p.muted }}>{shopName} will message you on WhatsApp with news and offers. Reply STOP to any message to opt out.</p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 sm:p-6" style={{ background: p.card, borderColor: p.line, boxShadow: p.shadow }}>
      <p className="text-[16px] sm:col-span-2" style={{ color: p.muted }}>{intro}</p>
      <label className="block">
        <span className={label}>Your WhatsApp number</span>
        <input className={field} style={style} type="tel" inputMode="tel" autoComplete="tel" required placeholder="082 123 4567" value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="block">
        <span className={label}>Your first name (optional)</span>
        <input className={field} style={style} autoComplete="given-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>

      {/* Bot trap: invisible and unreachable for people and screen readers. */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
        <label>Leave this empty<input type="text" name="contact_me_by_fax_only" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
      </div>

      <label className="flex items-start gap-3 sm:col-span-2">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span className="text-[15px] leading-snug">{consentText(shopName)}</span>
      </label>

      <div className="sm:col-span-2">
        <button type="submit" disabled={preview || state.kind === "sending"} className="block w-full rounded-xl py-3.5 text-center text-base font-extrabold disabled:opacity-60" style={{ background: accent, color: accentInk }}>
          {state.kind === "sending" ? "Joining…" : buttonLabel}
        </button>
        <p role="alert" className="mt-2 min-h-5 text-sm font-semibold" style={{ color: p.ink }}>{state.kind === "error" ? state.message : ""}</p>
        {preview && <p className="text-xs" style={{ color: p.muted }}>This is your preview: sign-ups start working once your page is published.</p>}
        <p className="mt-1 text-xs" style={{ color: p.muted }}>{privacyLine(shopName)}</p>
      </div>
    </form>
  )
}
