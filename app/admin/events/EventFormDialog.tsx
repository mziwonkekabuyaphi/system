"use client"

// app/admin/events/EventFormDialog.tsx
//
// Create / edit an event. Same fields as the Rands "Create New Event" modal
// (name, start, end, location, banner, ticket tiers), except tiers are a list
// you can add to and remove from instead of three fixed ones; Early bird,
// General admission and VIP are one-tap presets that fill a row.

import { useEffect, useState } from "react"
import { ImagePicker } from "@/components/admin/ImagePicker"
import { loadEventFeatureAvailability, saveEvent, uploadEventBanner } from "./actions"
import { isoToLocalInput, localInputToIso } from "./format"
import type { EventSummary } from "./types"
import { BTN_GHOST, BTN_PRIMARY, FOCUS, INPUT, LABEL, Icon, Modal, WELL } from "./ui"

interface TierRow {
  key: string
  id?: string
  name: string
  price: string
  capacity: string
  entries: string
  active: boolean
  sold: number
  from: string
  until: string
  /** Has a seat map: capacity follows the seats. */
  seated: boolean
}

const PRESETS = [
  { name: "Early bird", icon: "clock" },
  { name: "General admission", icon: "users" },
  { name: "VIP", icon: "crown" },
] as const

let rowCounter = 0
const newRow = (over: Partial<TierRow> = {}): TierRow => ({
  key: `row-${(rowCounter += 1)}`,
  name: "",
  price: "",
  capacity: "",
  entries: "1",
  active: true,
  sold: 0,
  from: "",
  until: "",
  seated: false,
  ...over,
})

interface DayRow {
  key: string
  id?: string
  date: string
  from: string
  to: string
  label: string
  capacity: string
}
let dayKey = 0
const newDay = (p: Partial<DayRow> = {}): DayRow => ({ key: `d${++dayKey}`, date: "", from: "09:00", to: "17:00", label: "", capacity: "", ...p })

/** An end time at or before the start time means the day runs past midnight. */
function dayTimes(d: DayRow, timezone: string) {
  if (!d.date || !d.from || !d.to) return null
  const endDate = d.to > d.from ? d.date : new Date(Date.parse(`${d.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  const startsAt = localInputToIso(`${d.date}T${d.from}`, timezone)
  const endsAt = localInputToIso(`${endDate}T${d.to}`, timezone)
  return startsAt && endsAt ? { startsAt, endsAt } : null
}

export function EventFormDialog({
  event,
  timezone,
  onClose,
  onSaved,
}: {
  event: EventSummary | null
  timezone: string
  onClose: () => void
  onSaved: (eventId: string, message: string) => void
}) {
  const editing = event !== null
  const locked = editing && (event.status === "cancelled" || event.status === "ended")

  const [name, setName] = useState(event?.name ?? "")
  const [description, setDescription] = useState(event?.description ?? "")
  const [location, setLocation] = useState(event?.location ?? "")
  const [start, setStart] = useState(isoToLocalInput(event?.startTime ?? null, timezone))
  const [end, setEnd] = useState(isoToLocalInput(event?.endTime ?? null, timezone))
  const [onSale, setOnSale] = useState(event ? event.status === "active" : false)
  // Optional features exist only for shops that switched them on (Settings > Event settings).
  const [features, setFeatures] = useState({ seatingEnabled: false, attendeeNamesEnabled: false })
  const [reservedSeating, setReservedSeating] = useState(event?.reservedSeating ?? false)
  const [collectNames, setCollectNames] = useState(event?.collectAttendeeNames ?? false)
  useEffect(() => {
    let cancelled = false
    void loadEventFeatureAvailability().then((res) => {
      if (!cancelled && res.ok) setFeatures(res.data)
    })
    return () => { cancelled = true }
  }, [])
  const [tiers, setTiers] = useState<TierRow[]>(() =>
    event && event.ticketTypes.length > 0
      ? event.ticketTypes.map((t) =>
          newRow({
            id: t.id,
            name: t.name,
            price: String(t.price),
            capacity: String(t.capacity),
            entries: String(t.entriesAllowed),
            active: t.isActive,
            sold: t.sold,
            seated: t.seated,
            from: isoToLocalInput(t.salesStartsAt, timezone),
            until: isoToLocalInput(t.salesEndsAt, timezone),
          }),
        )
      : [newRow()],
  )
  const [multi, setMulti] = useState((event?.days.length ?? 0) > 0)
  const [days, setDays] = useState<DayRow[]>(() =>
    event?.days.length
      ? event.days.map((d) => {
          const from = isoToLocalInput(d.startsAt, timezone)
          return newDay({ id: d.id, date: from.slice(0, 10), from: from.slice(11, 16), to: isoToLocalInput(d.endsAt, timezone).slice(11, 16), label: d.label ?? "", capacity: String(d.capacity) })
        })
      : [newDay(), newDay()],
  )
  /** Tier row key -> chosen day keys. No entry = all days. */
  const [coverage, setCoverage] = useState<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = {}
    tiers.forEach((row, i) => {
      const t = event?.ticketTypes[i]
      if (t && !t.allDays) out[row.key] = t.dayIds.flatMap((id) => days.find((d) => d.id === id)?.key ?? [])
    })
    return out
  })
  const [confirm, setConfirm] = useState<{ warnings: string[]; askExtend: boolean } | null>(null)
  const patchDay = (key: string, patch: Partial<DayRow>) => setDays((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const [file, setFile] = useState<File | null>(null)
  const [thumb, setThumb] = useState<File | null>(null)
  /** A crop is open but not confirmed yet. */
  const [cropping, setCropping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)


  function patchTier(key: string, patch: Partial<TierRow>) {
    setTiers((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function addPreset(presetName: string) {
    setTiers((rows) => {
      if (rows.some((r) => r.name.trim().toLowerCase() === presetName.toLowerCase())) return rows
      const blank = rows.find((r) => !r.id && !r.name && !r.price && !r.capacity)
      if (blank) return rows.map((r) => (r === blank ? { ...r, name: presetName } : r))
      return [...rows, newRow({ name: presetName })]
    })
  }

  async function submit(answer?: { extendFull: boolean | null }) {
    setError(null)
    if (cropping) return setError("Finish the banner first: choose Use this crop, or Cancel.")
    let startIso = multi ? null : localInputToIso(start, timezone)
    let endIso = !multi && end ? localInputToIso(end, timezone) : null
    let sorted: Array<DayRow & { startsAt: string; endsAt: string }> = []
    if (multi) {
      for (const d of days) {
        const times = dayTimes(d, timezone)
        if (!times) return setError("Give every day a date, start time and end time.")
        if (d.capacity.trim() === "" || !Number.isInteger(Number(d.capacity)) || Number(d.capacity) < 0) return setError("Give every day a capacity.")
        sorted.push({ ...d, ...times })
      }
      if (sorted.length < 2) return setError("Add at least two days, or choose Single day.")
      sorted = sorted.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      startIso = sorted[0].startsAt
      endIso = sorted[sorted.length - 1].endsAt
    }
    if (!startIso) return setError("Choose a start date and time.")
    if (!multi && end && !endIso) return setError("The end time isn't a valid date.")

    const ticketTypes = tiers.map((t) => ({
      allDays: !multi || !coverage[t.key],
      dayIndexes: multi ? sorted.flatMap((d, i) => (coverage[t.key]?.includes(d.key) ? [i] : [])) : [],
      id: t.id,
      name: t.name,
      price: t.price.trim() === "" ? 0 : Number(t.price),
      capacity: t.capacity.trim() === "" ? 0 : Number(t.capacity),
      entriesAllowed: t.entries.trim() === "" ? 1 : Number(t.entries),
      isActive: t.active,
      salesStartsAt: t.from ? localInputToIso(t.from, timezone) : null,
      salesEndsAt: t.until ? localInputToIso(t.until, timezone) : null,
    }))

    setBusy(true)
    const res = await saveEvent({
      id: event?.id,
      name,
      description,
      location,
      startTime: startIso,
      endTime: endIso,
      status: onSale ? "active" : "draft",
      reservedSeating: features.seatingEnabled ? reservedSeating : undefined,
      collectAttendeeNames: features.attendeeNamesEnabled ? collectNames : undefined,
      ticketTypes,
      days: multi ? sorted.map((d) => ({ id: d.id, startsAt: d.startsAt, endsAt: d.endsAt, label: d.label, capacity: Number(d.capacity) })) : [],
      confirm: answer !== undefined,
      extendFull: answer?.extendFull,
    })
    if (!res.ok) {
      setBusy(false)
      return setError(res.error)
    }

    if (res.data.confirm) {
      setBusy(false)
      return setConfirm(res.data.confirm)
    }
    setConfirm(null)

    let message = editing ? "Event updated." : "Event created."
    if (file) {
      const body = new FormData()
      body.set("file", file)
      if (thumb) body.set("thumb", thumb)
      const up = await uploadEventBanner(res.data.id, body)
      // The event itself is saved; a failed banner shouldn't undo that.
      if (!up.ok) message = `${message} The banner didn't upload: ${up.error}`
    }
    setBusy(false)
    onSaved(res.data.id, message)
  }

  return (
    <Modal
      title={editing ? "Edit event" : "Create event"}
      size="lg"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className={BTN_GHOST} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={() => submit()} disabled={busy}>
            {busy ? "Saving…" : editing ? "Save changes" : "Create event"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={LABEL} htmlFor="ev-name">Event name</label>
          <input id="ev-name" className={INPUT} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>

        <div className="flex gap-4 text-sm" role="radiogroup" aria-label="Event length">
          {[false, true].map((m) => (
            <label key={String(m)} className="flex items-center gap-2">
              <input type="radio" checked={multi === m} onChange={() => setMulti(m)} /> {m ? "Multiple days" : "Single day"}
            </label>
          ))}
        </div>

        {!multi ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor="ev-start">Starts</label>
            <input id="ev-start" type="datetime-local" className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="ev-end">Ends (optional)</label>
            <input id="ev-end" type="datetime-local" className={INPUT} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        ) : (
          <div className="space-y-2">
            {days.map((d, i) => (
              <fieldset key={d.key} className={`${WELL} grid gap-2 p-3 sm:grid-cols-3`}>
                <label className={LABEL}>Date<input type="date" className={INPUT} value={d.date} onChange={(e) => patchDay(d.key, { date: e.target.value })} /></label>
                <label className={LABEL}>Starts<input type="time" className={INPUT} value={d.from} onChange={(e) => patchDay(d.key, { from: e.target.value })} /></label>
                <label className={LABEL}>Ends{d.to && d.from && d.to <= d.from ? " (next day)" : ""}<input type="time" className={INPUT} value={d.to} onChange={(e) => patchDay(d.key, { to: e.target.value })} /></label>
                <label className={`${LABEL} sm:col-span-2`}>Label (optional)<input className={INPUT} value={d.label} placeholder={`Day ${i + 1}: Workshops`} onChange={(e) => patchDay(d.key, { label: e.target.value })} /></label>
                <label className={LABEL}>Capacity<input type="number" min={0} className={INPUT} value={d.capacity} onChange={(e) => patchDay(d.key, { capacity: e.target.value })} /></label>
                {days.length > 2 && (
                  <button type="button" className={`${BTN_GHOST} sm:col-span-3`} onClick={() => setDays((rows) => rows.filter((r) => r.key !== d.key))}>
                    <Icon name="trash" /> Remove day
                  </button>
                )}
              </fieldset>
            ))}
            <button type="button" className={BTN_GHOST} onClick={() => setDays((rows) => [...rows, newDay()])}>
              <Icon name="plus" /> Add a day
            </button>
          </div>
        )}

        <div>
          <label className={LABEL} htmlFor="ev-loc">Location</label>
          <input id="ev-loc" className={INPUT} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Venue or address" />
        </div>

        <div>
          <label className={LABEL} htmlFor="ev-desc">Description (optional)</label>
          <textarea id="ev-desc" rows={2} className={INPUT} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <ImagePicker
          id="ev-banner"
          label="Banner"
          noun="banner"
          current={event?.imageUrl ?? null}
          onChange={(f, t) => { setFile(f); setThumb(t) }}
          onPendingChange={setCropping}
          hint="PNG, JPG or WebP, any size. We crop it to 16:9, the shape it has on your website, and shrink it for you."
        />

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-stone-800">Ticket tiers</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => addPreset(p.name)} className={`${BTN_GHOST} !px-3 !py-1`}>
                  <Icon name={p.icon} /> {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {tiers.map((t, i) => (
              <fieldset key={t.key} className={`${WELL} p-3`}>
                <legend className="sr-only">Tier {i + 1}</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.6fr_1fr_1fr_0.8fr]">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={LABEL} htmlFor={`${t.key}-n`}>Name</label>
                    <input id={`${t.key}-n`} className={INPUT} value={t.name} onChange={(e) => patchTier(t.key, { name: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor={`${t.key}-p`}>Price (R)</label>
                    <input id={`${t.key}-p`} type="number" min={0} step="0.01" inputMode="decimal" className={INPUT} value={t.price} onChange={(e) => patchTier(t.key, { price: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor={`${t.key}-c`}>Capacity</label>
                    <input id={`${t.key}-c`} type="number" min={t.sold} step={1} inputMode="numeric" className={INPUT} value={t.capacity} disabled={t.seated} title={t.seated ? "This section has a seat map: its capacity is the number of seats (see Seating)." : undefined} onChange={(e) => patchTier(t.key, { capacity: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor={`${t.key}-e`} title="How many times one ticket can be scanned in">Entries</label>
                    <input id={`${t.key}-e`} type="number" min={1} step={1} inputMode="numeric" className={INPUT} value={t.entries} onChange={(e) => patchTier(t.key, { entries: e.target.value })} />
                  </div>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className={LABEL} htmlFor={`${t.key}-from`}>Sales open (optional)</label>
                    <input id={`${t.key}-from`} type="datetime-local" className={INPUT} value={t.from} onChange={(e) => patchTier(t.key, { from: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor={`${t.key}-until`}>Sales close (optional)</label>
                    <input id={`${t.key}-until`} type="datetime-local" className={INPUT} value={t.until} min={t.from} onChange={(e) => patchTier(t.key, { until: e.target.value })} />
                  </div>
                </div>
                {multi && (
                  <div className="my-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={!coverage[t.key]} onChange={(e) => setCoverage(({ [t.key]: _, ...rest }) => (e.target.checked ? rest : { ...rest, [t.key]: [] }))} />
                      All days (full pass)
                    </label>
                    {coverage[t.key] && days.map((d, i) => (
                      <label key={d.key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={coverage[t.key].includes(d.key)}
                          onChange={(e) => setCoverage((c) => ({ ...c, [t.key]: e.target.checked ? [...c[t.key], d.key] : c[t.key].filter((k) => k !== d.key) }))}
                        />
                        {d.label || d.date || `Day ${i + 1}`}
                      </label>
                    ))}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-500">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={t.active} onChange={(e) => patchTier(t.key, { active: e.target.checked })} />
                    On sale{t.sold > 0 ? ` · ${t.sold} sold` : ""}
                  </label>
                  <button
                    type="button"
                    disabled={t.sold > 0 || tiers.length === 1}
                    title={t.sold > 0 ? "This tier has sold tickets. Switch it off instead." : undefined}
                    onClick={() => setTiers((rows) => rows.filter((r) => r.key !== t.key))}
                    className={`rounded-full px-2 py-1 text-red-600 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`}
                  >
                    <Icon name="trash" /> Remove
                  </button>
                </div>
              </fieldset>
            ))}
          </div>
          <button type="button" onClick={() => setTiers((rows) => [...rows, newRow()])} className={`${BTN_GHOST} mt-2`}>
            <Icon name="plus" /> Add a tier
          </button>
        </div>

        {!locked && features.seatingEnabled && (
          <label className={`${WELL} flex cursor-pointer items-start gap-3 p-3 text-sm`}>
            <input type="checkbox" className="mt-0.5" checked={reservedSeating} onChange={(e) => setReservedSeating(e.target.checked)} />
            <span>
              <span className="font-medium text-stone-800">Reserved seating</span>
              <span className="block text-xs text-stone-500">
                Customers get a seat number. Save the event, then use <strong>Seating</strong> to lay out each section (each ticket tier is a section). Leave it off for standing or open seating.
              </span>
            </span>
          </label>
        )}

        {!locked && features.attendeeNamesEnabled && (
          <label className={`${WELL} flex cursor-pointer items-start gap-3 p-3 text-sm`}>
            <input type="checkbox" className="mt-0.5" checked={collectNames} onChange={(e) => setCollectNames(e.target.checked)} />
            <span>
              <span className="font-medium text-stone-800">Ask for a name on each ticket</span>
              <span className="block text-xs text-stone-500">
                Buyers are asked on WhatsApp to name whoever will use each ticket (reply Ticket names). The name shows at the gate and in the attendee list. Leave it off if names don&apos;t matter.
              </span>
            </span>
          </label>
        )}

        {!locked && (
          <label className={`${WELL} flex cursor-pointer items-start gap-3 p-3 text-sm`}>
            <input type="checkbox" className="mt-0.5" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} />
            <span>
              <span className="font-medium text-stone-800">Put on sale</span>
              <span className="block text-xs text-stone-500">
                On sale events show on the public page and can be sold at the box office. Leave it off to keep this a draft.
              </span>
            </span>
          </label>
        )}

        {confirm && (
          <div role="alertdialog" className="space-y-2 rounded-xl bg-amber-500/10 px-3 py-3 text-sm text-stone-800">
            <p className="font-medium">Tickets already sold are affected. Nothing has been saved yet.</p>
            <ul className="list-disc pl-5">{confirm.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            <div className="flex flex-wrap gap-2">
              {confirm.askExtend ? (
                <>
                  <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => submit({ extendFull: true })}>Save: full passes get the new day</button>
                  <button type="button" className={BTN_GHOST} disabled={busy} onClick={() => submit({ extendFull: false })}>Save: sold passes stay as bought</button>
                </>
              ) : (
                <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => submit({ extendFull: null })}>Save anyway</button>
              )}
              <button type="button" className={BTN_GHOST} onClick={() => setConfirm(null)}>Go back</button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
