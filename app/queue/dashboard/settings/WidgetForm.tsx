"use client"

// COPY of app/admin/widget/WidgetForm.tsx for the public demo: same screen, stand-in actions.

import { useState } from "react"
import { saveWidget } from "./demoActions"

export function WidgetForm({ enabled, websites, snippet }: { enabled: boolean; websites: string; snippet: string }) {
  const [on, setOn] = useState(enabled)
  const [text, setText] = useState(websites)
  const [message, setMessage] = useState("")
  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2 text-ink">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Widget is on
      </label>
      <label className="text-sm text-ink-muted">
        Your website addresses, one per line (up to 5). Add the www version too if you use it.
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} className="mt-1 block w-full rounded-lg border border-line-strong bg-transparent p-3 text-ink" />
      </label>
      <button type="button" className="rounded-lg bg-primary px-4 py-3 text-on-primary" onClick={async () => setMessage((await saveWidget(on, text)).message)}>Save</button>
      {message && <p role="status" className="text-sm text-ink">{message}</p>}
      <p className="text-sm text-ink-muted">Paste this into your website, just before the closing body tag:</p>
      <code className="block break-all rounded-lg border border-line p-3 text-sm text-ink">{snippet}</code>
    </div>
  )
}
