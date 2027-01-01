"use client"

// COPY of app/admin/widget/WidgetPreview.tsx for the public demo: same screen, stand-in actions.

// An example of the widget on a pretend website. Nothing here books anything.
// Keep the button and pop-up in step with public/widget.js and app/embed.
import { useState } from "react"

const FIELD = "rounded-lg border border-slate-300 px-3 py-2 text-slate-500"

export function WidgetPreview() {
  const [open, setOpen] = useState(true)
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-sm text-ink-muted">Example: how it looks on your website. Press the buttons to open and close it.</figcaption>
      <div className="overflow-hidden rounded-xl border border-line bg-white text-slate-900">
        <div className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500">www.your-website.co.za</div>
        <div className="relative h-[430px]">
          <div aria-hidden="true" className="space-y-3 p-4">
            <div className="h-5 w-1/2 rounded bg-slate-300" />
            <div className="h-24 rounded bg-slate-100" />
            <div className="h-3 w-4/5 rounded bg-slate-200" />
            <div className="h-3 w-3/5 rounded bg-slate-200" />
          </div>
          {open ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-3">
              <div className="w-full max-w-[280px] rounded-2xl bg-white p-4 text-sm">
                <button type="button" onClick={() => setOpen(false)} className="float-right font-semibold">Close</button>
                <p className="mb-3 text-lg font-bold">Your shop</p>
                <div className="grid gap-2">
                  {["Choose a service", "Choose a day", "Choose a time", "Your name", "Cellphone number"].map((label) => (
                    <div key={label} className={FIELD}>{label}</div>
                  ))}
                  <div className="rounded-lg bg-[#0b4938] px-3 py-2 text-center font-bold text-white">Book</div>
                </div>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setOpen(true)} className="absolute bottom-4 right-4 rounded-full bg-[#0b4938] px-5 py-3 font-bold text-white shadow-lg">Book now</button>
          )}
        </div>
      </div>
    </figure>
  )
}
