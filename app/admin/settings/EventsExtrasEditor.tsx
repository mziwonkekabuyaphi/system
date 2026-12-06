// app/admin/settings/EventsExtrasEditor.tsx
"use client"

import type { EventsEditorFacts } from "@/lib/site/load-site"
import { MAX_EVENT_PHOTOS, MAX_LINEUP, type SiteContent } from "@/lib/site/types"
import { Block, Field, Rows } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Events extras" (Events & Tables template only): countdown, line-up, add to calendar, waitlist, venue directions
// and past events. They use the shop's real events (`facts`), so a line-up entry can be tied to one of them and the past-events
// flyers come straight from the events you've already run. Everything typed is cleaned again on the server (sanitizeContent),
// so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const warn = (text: string) => <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>

function PhotoPicker({ url, label, onChange, upload, busy }: { url: string; label: string; onChange: (url: string) => void; upload: (file: File) => Promise<string | null>; busy: boolean }) {
  return url ? (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={label} className="h-12 w-12 shrink-0 rounded-lg object-cover" />
      <button type="button" className={secondaryButtonClass} onClick={() => onChange("")}>Remove photo</button>
    </div>
  ) : (
    <input
      type="file"
      accept="image/png,image/jpeg,image/webp"
      disabled={busy}
      aria-label={label}
      onChange={async (e) => {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (!file) return
        const next = await upload(file)
        if (next) onChange(next)
      }}
    />
  )
}

export function EventsExtrasCard({ c, set, facts, uploadPhoto, busy }: {
  c: SiteContent
  set: Setter
  facts: EventsEditorFacts | null
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const noWa = !c.whatsappNumber
  const upcoming = facts?.upcoming ?? []
  const fmtDate = (iso: string) => { try { return new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short" }).format(new Date(iso)) } catch { return "" } }

  return (
    <SettingsCard title="Events extras" description="Built from the events you’ve created, so what visitors see always matches your listings.">
      <Block title="Countdown to the next event" hint="A card at the top with a live timer (“3 days 04 hrs…”). It says “Happening now” while the event is on and disappears when it’s over." on={c.show.countdown} onChange={(v) => flip("countdown", v)}>
        {upcoming.length === 0 && warn("You have no upcoming events right now, so the countdown stays hidden until you add one.")}
      </Block>

      <Block title="Line-up and artists" hint={`Up to ${MAX_LINEUP} acts. Tie an act to one event, or leave it on “Every event” for residents. The page shows the acts for your next event.`} on={c.show.lineup} onChange={(v) => flip("lineup", v)}>
        <Rows
          items={c.lineup}
          max={MAX_LINEUP}
          blank={{ name: "", role: "", photoUrl: "", eventId: "" }}
          addLabel="Add an act"
          onChange={(v) => set("lineup", v)}
          render={(a, upd) => (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <input aria-label="Name" className={inputClass} maxLength={40} placeholder="Name, e.g. DJ Thandi" value={a.name} onChange={(e) => upd({ ...a, name: e.target.value })} />
                <input aria-label="Role or set time" className={inputClass} maxLength={40} placeholder="e.g. Headliner · 23:00" value={a.role} onChange={(e) => upd({ ...a, role: e.target.value })} />
              </div>
              <select aria-label="Which event" className={inputClass} value={a.eventId} onChange={(e) => upd({ ...a, eventId: e.target.value })}>
                <option value="">Every event</option>
                {upcoming.map((ev) => <option key={ev.id} value={ev.id}>{ev.name} · {fmtDate(ev.startTime)}</option>)}
                {a.eventId && !upcoming.some((ev) => ev.id === a.eventId) && <option value={a.eventId}>Another event (not coming up)</option>}
              </select>
              <PhotoPicker url={a.photoUrl} label={`Photo of ${a.name || "this act"}`} onChange={(photoUrl) => upd({ ...a, photoUrl })} upload={uploadPhoto} busy={busy} />
            </>
          )}
        />
      </Block>

      <Block title="Add to calendar" hint="Under each event: “Add to calendar” (a file that opens in the phone’s calendar) and a Google Calendar link. The file works once your page is published." on={c.show.calendar} onChange={(v) => flip("calendar", v)}>
        <p className="text-xs text-ink-muted">If you haven’t set an end time on an event, the calendar entry runs for 4 hours.</p>
      </Block>

      <Block title="Waitlist on sold-out events" hint="When every ticket for an event is gone, the page shows a “Join the waitlist” button that opens WhatsApp." on={c.show.waitlist} onChange={(v) => flip("waitlist", v)}>
        {warn("You manage the waitlist yourself in WhatsApp: the system doesn’t keep the list or message people when tickets come back. Only switch this on if you’ll look after it.")}
        {noWa && warn("Add your WhatsApp number under “Opening hours and address” above, or the button stays hidden.")}
      </Block>

      <Block title="Venue directions and how to get there" hint="Shows where the next event is (from the event itself), a Get directions button, a map, and your own notes about parking and drop-off." on={c.show.venue} onChange={(v) => flip("venue", v)}>
        <Field label={`How to get there (${c.directions.length} of 500)`}>
          <textarea className={inputClass} rows={4} maxLength={500} placeholder="Secure parking behind the building. E-hailing drop-off at the main gate. Enter through the blue door." value={c.directions} onChange={(e) => set("directions", e.target.value)} />
        </Field>
        <p className="text-xs text-ink-muted">The place comes from each event’s location. If an event has none, your business address is used.</p>
      </Block>

      <Block title="Past events" hint="Show the nights you’ve already run. Flyers come straight from your finished events, and you can add photos from the night." on={c.show.pastEvents} onChange={(v) => flip("pastEvents", v)}>
        <p className="text-sm text-ink">
          {facts ? `${facts.pastWithPictures} finished event${facts.pastWithPictures === 1 ? "" : "s"} with a flyer will show automatically.` : "Finished events with a flyer will show automatically."}
        </p>
        <Rows
          items={c.eventPhotos}
          max={MAX_EVENT_PHOTOS}
          blank={{ url: "", caption: "" }}
          addLabel="Add a photo"
          onChange={(v) => set("eventPhotos", v)}
          render={(ph, upd) => (
            <>
              <PhotoPicker url={ph.url} label="Photo from a past event" onChange={(url) => upd({ ...ph, url })} upload={uploadPhoto} busy={busy} />
              <input aria-label="Caption" className={inputClass} maxLength={80} placeholder="Caption, e.g. New Year’s Eve 2026 (optional)" value={ph.caption} onChange={(e) => upd({ ...ph, caption: e.target.value })} />
            </>
          )}
        />
        <p className="text-xs text-ink-muted">Only post photos you’re allowed to share.</p>
      </Block>
    </SettingsCard>
  )
}
