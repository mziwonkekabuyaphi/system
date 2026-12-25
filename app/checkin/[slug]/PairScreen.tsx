"use client"

import { useState, type FormEvent } from "react"
import { pairPhone } from "./actions"

export function PairScreen({ slug, name }: { slug: string; name: string }) {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      const res = await pairPhone(slug, code)
      if (res.ok) return window.location.replace(window.location.pathname)
      setError(res.error)
    } catch {
      setError("Couldn't reach the server. Try again.")
    }
    setBusy(false)
  }

  return (
    <form className="ci-pair" onSubmit={submit}>
      <h1>{name}</h1>
      <p>Pair this phone for booking check-in. A manager can get a code in Booking rules, Scanner.</p>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Pairing code" placeholder="Pairing code" autoComplete="off" maxLength={12} />
      <button type="submit" className="ci-primary" disabled={busy || !code.trim()}>{busy ? "Pairing…" : "Pair this phone"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
