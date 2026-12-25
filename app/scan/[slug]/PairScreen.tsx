"use client"

// Shown instead of the scanner on a phone that isn't paired, when the shop only allows paired phones.

import { useState, type CSSProperties } from "react"
import { pairScannerDevice } from "./actions"
import { ScanHeader } from "./ScanHeader"
import type { ScanTenant } from "./types"

export function PairScreen({ slug, tenant }: { slug: string; tenant: ScanTenant }) {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pair() {
    setBusy(true)
    setError(null)
    try {
      const res = await pairScannerDevice(slug, code)
      if (res.ok) return window.location.replace(window.location.pathname) // drops ?pair=1
      setError(res.error)
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    setBusy(false)
  }

  return (
    <div className="ndi-scan" style={tenant.brandVars as CSSProperties}>
      <ScanHeader name={tenant.name} logoUrl={tenant.logoUrl} sync={null} />
      <div className="unavailable">
        <div className="unavailable-card">
          <i className="fa-solid fa-mobile-screen" aria-hidden="true" />
          <h2>Pair this phone</h2>
          <p>Ask a manager for a pairing code (Settings &gt; Event settings).</p>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && !busy && void pair()}
            placeholder="Pairing code"
            aria-label="Pairing code"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={12}
            style={{ width: "100%", marginTop: 16, padding: 12, fontSize: 22, letterSpacing: "0.2em", textAlign: "center", borderRadius: 10, border: "1px solid #cbd5e1", color: "#0f172a", background: "#fff" }}
          />
          <button
            type="button"
            onClick={() => void pair()}
            disabled={busy || !code.trim()}
            style={{ width: "100%", marginTop: 10, padding: 14, fontSize: 16, fontWeight: 700, borderRadius: 10, border: 0, background: "var(--brand, #1f2937)", color: "#fff", opacity: busy || !code.trim() ? 0.5 : 1 }}
          >
            {busy ? "Pairing…" : "Pair this phone"}
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </div>
  )
}
