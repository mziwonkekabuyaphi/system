// components/site/events-extras.tsx
//
// Events only: the countdown card, the line-up, the "Add to calendar" links, the venue / directions section and the past-events
// gallery. Same rules as shared-sections.tsx: only already-sanitised content in, text rendered through React (escaped), https
// pictures only, and a section the owner switched on but left empty draws nothing.

import { googleCalendarUrl } from "@/lib/site/ics"
import type { PublishedSite, SiteEvent } from "@/lib/site/load-site"
import { responsiveImage } from "@/lib/images/variants"
import { directionsUrl, mapEmbedUrl, sameVenue } from "@/lib/site/maps"
import { Countdown } from "./Countdown"
import { onColor } from "./parts"
import { EVENTS_PALETTE, SectionHeading, type Palette } from "./shared-sections"

/** Every section takes the palette of the look the page is drawn in; the original Events look is the default. */
type Look = { accent: string; display: string; p?: Palette }

const fmt = (iso: string, timezone: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-ZA", { ...o, timeZone: timezone }).format(new Date(iso))

/** The "next up" card with a live timer (see ./Countdown). Needs an upcoming event. */
export function CountdownSection({ site, accent, p = EVENTS_PALETTE }: Omit<Look, "display"> & { site: PublishedSite }) {
  const next = site.events[0]
  if (!site.content.show.countdown || !next) return null
  const start = Date.parse(next.startTime)
  if (!Number.isFinite(start)) return null
  const end = next.endTime ? Date.parse(next.endTime) : NaN
  return (
    <Countdown
      name={next.name}
      whenText={fmt(next.startTime, site.timezone, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })}
      where={next.location}
      startMs={start}
      endMs={Number.isFinite(end) ? end : null}
      p={p}
      accent={accent}
      accentInk={onColor(accent)}
    />
  )
}

/**
 * The line-up for the NEXT event: acts the owner tied to that event, plus acts with no event chosen (residents, every-night acts).
 * Acts tied to a later event appear when that event becomes the next one.
 */
export function LineupSection({ site, accent, display, p = EVENTS_PALETTE, heading = "Line-up" }: Look & { site: PublishedSite; heading?: string }) {
  const c = site.content
  const next = site.events[0]
  const acts = c.lineup.filter((a) => a.eventId === "" || (next && a.eventId === next.id))
  if (!c.show.lineup || acts.length === 0) return null
  const tied = next && acts.some((a) => a.eventId === next.id)
  return (
    <section className="mt-14 scroll-mt-6" id="lineup" aria-labelledby="lineup-h">
      <SectionHeading id="lineup-h" p={p} display={display}>{heading}</SectionHeading>
      {tied && next && <p className="-mt-2 mb-5 text-sm" style={{ color: p.muted }}>For {next.name}, {fmt(next.startTime, site.timezone, { weekday: "long", day: "numeric", month: "long" })}</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {acts.map((a, i) => (
          <li key={i} className="flex items-center gap-4 rounded-2xl border p-4" style={{ background: p.card, borderColor: p.line }}>
            {a.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.photoUrl} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-full object-cover" />
            ) : (
              <span aria-hidden className="grid h-16 w-16 shrink-0 place-items-center rounded-full text-xl font-extrabold" style={{ background: accent, color: onColor(accent) }}>{a.name.slice(0, 1).toUpperCase()}</span>
            )}
            <span>
              <b className="block text-lg">{a.name}</b>
              {a.role && <span className="text-sm" style={{ color: p.muted }}>{a.role}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Add to calendar" (a .ics file the browser hands to the phone's calendar) and a Google Calendar link, under an event. */
export function CalendarLinks({ site, event, p = EVENTS_PALETTE }: { site: PublishedSite; event: SiteEvent; p?: Palette }) {
  if (!site.content.show.calendar) return null
  const start = new Date(event.startTime)
  if (Number.isNaN(start.getTime())) return null
  const end = event.endTime ? new Date(event.endTime) : null
  const google = googleCalendarUrl({ id: event.id, name: event.name, description: event.description, location: event.location, start, end: end && !Number.isNaN(end.getTime()) ? end : null })
  const link = "underline underline-offset-4 hover:opacity-70"
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: p.muted }}>
      <a href={`/api/site/ics?slug=${encodeURIComponent(site.slug)}&event=${encodeURIComponent(event.id)}`} className={link}>
        Add to calendar<span className="sr-only"> ({event.name})</span>
      </a>
      <a href={google} target="_blank" rel="noopener noreferrer" className={link}>
        Google Calendar<span className="sr-only"> ({event.name})</span>
      </a>
    </p>
  )
}

/**
 * Where the next event is and how to get there: its real location from the event, a Get directions button, a map (unless the
 * "Find us" map already shows the very same place), and the owner's own words about parking, drop-off and landmarks.
 */
export function VenueSection({ site, accent, display, p = EVENTS_PALETTE, heading = "Getting there" }: Look & { site: PublishedSite; heading?: string }) {
  const c = site.content
  if (!c.show.venue) return null
  const next = site.events[0]
  const place = next?.location?.trim() || c.address.trim()
  const how = c.directions.trim()
  if (!place && !how) return null
  const duplicateMap = Boolean(c.show.map && c.address && place && sameVenue(place, c.address))
  const on = onColor(accent)
  return (
    <section className="mt-14 scroll-mt-6" id="venue" aria-labelledby="venue-h">
      <SectionHeading id="venue-h" p={p} display={display}>{heading}</SectionHeading>
      <div className="rounded-2xl border p-6" style={{ background: p.card, borderColor: p.line }}>
        {place && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-lg font-semibold">{next?.location?.trim() ? <><span className="block text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: p.muted }}>{next.name}</span>{place}</> : place}</p>
            <a href={directionsUrl(place)} target="_blank" rel="noopener noreferrer" className="inline-block rounded-xl px-5 py-3 text-sm font-bold" style={{ background: accent, color: on }}>
              Get directions<span className="sr-only"> to {place}</span>
            </a>
          </div>
        )}
        {how && <p className={`whitespace-pre-line text-[16px] leading-relaxed ${place ? "mt-4 border-t pt-4" : ""}`} style={{ color: p.muted, borderColor: p.soft }}>{how}</p>}
        {place && !duplicateMap && (
          <div className="mt-5 overflow-hidden rounded-xl border" style={{ borderColor: p.line }}>
            <iframe title={`Map: ${place}`} src={mapEmbedUrl(place)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="block h-64 w-full border-0 sm:h-80" />
          </div>
        )}
      </div>
    </section>
  )
}

/** Nights that already happened: flyers pulled live from the shop's finished events, plus photos the owner uploaded. */
export function PastEventsSection({ site, display, p = EVENTS_PALETTE, heading = "Past events" }: Omit<Look, "accent"> & { site: PublishedSite; heading?: string }) {
  const c = site.content
  if (!c.show.pastEvents) return null
  const nights = site.pastEvents
  const photos = c.eventPhotos
  if (nights.length === 0 && photos.length === 0) return null
  return (
    <section className="mt-14 scroll-mt-6" id="past" aria-labelledby="past-h">
      <SectionHeading id="past-h" p={p} display={display}>{heading}</SectionHeading>
      {nights.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {nights.map((n) => (
            <li key={n.id}>
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...responsiveImage(n.imageUrl)} alt={`Flyer: ${n.name}`} sizes="(min-width: 1024px) 18rem, (min-width: 480px) 50vw, 100vw" loading="lazy" className="aspect-video w-full rounded-xl object-cover" />
                <figcaption className="mt-2 text-sm">
                  <b className="block">{n.name}</b>
                  <span style={{ color: p.muted }}>{fmt(n.startTime, site.timezone, { month: "long", year: "numeric" })}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
      {photos.length > 0 && (
        <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${nights.length > 0 ? "mt-8" : ""}`}>
          {photos.map((ph, i) => (
            <li key={i}>
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt={ph.caption || "Photo from a past event"} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
                {ph.caption && <figcaption className="mt-1.5 text-sm" style={{ color: p.muted }}>{ph.caption}</figcaption>}
              </figure>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
