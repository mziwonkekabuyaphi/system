"use client"

// COPY of app/admin/widget/WidgetPanel.tsx for the public demo: same screen, stand-in actions.

// Settings > Booking widget: loads the shop's widget settings and shows the form.
import { useEffect, useState } from "react"
import { getWidget } from "./demoActions"
import { WidgetForm } from "./WidgetForm"
import { WidgetPreview } from "./WidgetPreview"

export function WidgetPanel() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getWidget>> | null>(null)
  useEffect(() => {
    getWidget().then(setData, () => setData({ ok: false, error: "Couldn’t load. Refresh and try again." }))
  }, [])
  if (!data) return <p className="text-sm text-ink-muted">Loading…</p>
  if (!data.ok) return <p className="text-sm text-ink">{data.error}</p>
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <p className="text-sm text-ink-muted">Customers book on your own website. It doesn’t take payment yet: it stays closed while “Customers pay when they book” is on.</p>
      <WidgetForm enabled={data.enabled} websites={data.websites} snippet={data.snippet} />
      <WidgetPreview />
    </div>
  )
}
