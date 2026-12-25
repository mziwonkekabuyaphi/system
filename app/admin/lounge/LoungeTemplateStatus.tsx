// app/admin/lounge/LoungeTemplateStatus.tsx
//
// Shows whether the Lounge's WhatsApp templates are ready (they reach people outside WhatsApp's 24-hour window),
// and creates them as drafts. Submitting to Meta happens under Settings > WhatsApp messages.
"use client"

import { useEffect, useState } from "react"

import { loadLoungeTemplates, type LoungeTemplateState, type LoungeTemplateStatus as Status } from "./lounge-template-actions"
import { BTN_SMALL } from "./lounge-ui"

const TEXT: Record<LoungeTemplateState, string> = {
  missing: "Not created yet",
  draft: "Created, not sent to Meta yet",
  pending: "In review at Meta",
  approved: "Approved",
  rejected: "Rejected by Meta",
  paused: "Paused by Meta",
  disabled: "Disabled",
}

export function LoungeTemplateStatus({ keys }: { keys?: string[] }) {
  const [list, setList] = useState<Status[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    loadLoungeTemplates()
      .then((r) => {
        if (!alive) return
        if (r.ok) setList(r.templates)
        else setError(r.error)
      })
      .catch(() => alive && setError("Couldn't reach the server."))
    return () => {
      alive = false
    }
  }, [])

  async function create() {
    setBusy(true)
    setError(null)
    try {
      const r = await loadLoungeTemplates({ create: true })
      if (r.ok) setList(r.templates)
      else setError(r.error)
    } catch {
      setError("Couldn't reach the server.")
    } finally {
      setBusy(false)
    }
  }

  const shown = (list ?? []).filter((t) => !keys || keys.includes(t.key))
  if (!list) return <p className="text-xs text-ink-muted">{error ?? "Checking your WhatsApp templates…"}</p>
  const anyMissing = shown.some((t) => t.state === "missing")
  const anyNotApproved = shown.some((t) => t.state !== "approved")

  return (
    <div className="space-y-2 rounded-lg border border-line bg-card px-4 py-3">
      <p className="text-xs font-semibold text-ink-muted">WHATSAPP TEMPLATES</p>
      <ul className="space-y-1 text-sm">
        {shown.map((t) => (
          <li key={t.key} className="flex justify-between gap-3">
            <span className="text-ink">{t.label}</span>
            <span className={t.state === "approved" ? "text-success" : "text-ink-muted"}>{TEXT[t.state]}</span>
          </li>
        ))}
      </ul>
      {anyMissing && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void create()}>{busy ? "Creating…" : "Create the templates"}</button>}
      {!anyMissing && anyNotApproved && <p className="text-xs text-ink-muted">Open Settings, WhatsApp messages, review the wording and press Submit. Meta usually answers within minutes.</p>}
      {error && <p className="text-xs text-accent">{error}</p>}
    </div>
  )
}
