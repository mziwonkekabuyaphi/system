// lib/site/ics.ts
//
// "Add to calendar" for an event: a standard .ics file (RFC 5545) and a Google Calendar link. Pure functions: no I/O, no clock of their
// own unless you pass one. Text from the shop is escaped the way the standard requires and stripped of control characters, lines
// are folded at 75 bytes and end in CRLF, so every calendar app (Apple, Google, Outlook) opens the file.

export const DEFAULT_EVENT_MINUTES = 240

export interface IcsEvent {
  id: string
  name: string
  description?: string | null
  location?: string | null
  start: Date
  /** null = the shop didn't set an end time: we add DEFAULT_EVENT_MINUTES (4 hours). */
  end?: Date | null
  /** Multi-day: one calendar entry per day. */
  days?: Array<{ start: Date; end: Date; label?: string | null }>
}

/** Calendar times are written in UTC: 20260108T180000Z. */
export function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
}

const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")

/** Escapes a TEXT value: backslash, semicolon, comma and line breaks. */
export function icsEscape(v: string): string {
  return clean(v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n")
}

/** Folds a line to at most 75 bytes per physical line (continuation lines start with a space), never splitting a character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const out: string[] = []
  let cur = ""
  let bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // a continuation line spends one byte on its leading space
    if (bytes + b > limit) {
      out.push(cur)
      cur = ""
      bytes = 0
    }
    cur += ch
    bytes += b
  }
  out.push(cur)
  return out.join("\r\n ")
}

export function eventEnd(e: IcsEvent): Date {
  return e.end && e.end.getTime() > e.start.getTime() ? e.end : new Date(e.start.getTime() + DEFAULT_EVENT_MINUTES * 60_000)
}

function vevent(e: IcsEvent, now: Date): string[] {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${clean(e.id).replace(/[^A-Za-z0-9_-]/g, "")}@zozoweb`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(eventEnd(e))}`,
    `SUMMARY:${icsEscape(e.name)}`,
  ]
  if (e.location?.trim()) lines.push(`LOCATION:${icsEscape(e.location.trim())}`)
  if (e.description?.trim()) lines.push(`DESCRIPTION:${icsEscape(e.description.trim())}`)
  lines.push("END:VEVENT")
  return lines
}

export function buildIcs(e: IcsEvent, now: Date = new Date()): string {
  const sessions: IcsEvent[] = e.days?.length
    ? e.days.map((d, i) => ({ ...e, days: undefined, id: `${e.id}-${i + 1}`, name: d.label ? `${e.name} · ${d.label}` : e.name, start: d.start, end: d.end }))
    : [e]
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ZozoWeb//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...sessions.flatMap((s) => vevent(s, now)), "END:VCALENDAR"]
  return lines.map(foldLine).join("\r\n") + "\r\n"
}

/** Opens Google Calendar with the event filled in. Every value is URL-encoded. */
export function googleCalendarUrl(e: IcsEvent): string {
  const q = new URLSearchParams({ action: "TEMPLATE", text: clean(e.name), dates: `${icsDate(e.start)}/${icsDate(eventEnd(e))}` })
  if (e.location?.trim()) q.set("location", clean(e.location.trim()))
  if (e.description?.trim()) q.set("details", clean(e.description.trim()).slice(0, 800))
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

/** A file name that is safe in every browser: letters, digits and dashes only. */
export function icsFileName(name: string): string {
  const base = clean(name).normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)
  return `${base || "event"}.ics`
}
