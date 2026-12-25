"use client"

import { useState, type FormEvent } from "react"
import { pairStaffPhone } from "./actions"

export function PairForm({ slug }: { slug: string }) {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      const res = await pairStaffPhone(slug, code)
      if (res.ok) return window.location.replace(window.location.pathname) // drops ?pair=1
      setError(res.error)
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    setBusy(false)
  }

  return (
    <form className="st-card" onSubmit={submit}>
      <h2>Pair this phone</h2>
      <p>Ask your manager for your pairing code.</p>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        aria-label="Pairing code"
        placeholder="Pairing code"
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={12}
      />
      <button type="submit" disabled={busy || !code.trim()}>{busy ? "Pairing…" : "Pair this phone"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
