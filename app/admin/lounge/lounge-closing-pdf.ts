// app/admin/lounge/lounge-closing-pdf.ts
//
// The closing report as a one-page A4 PDF (pdf-lib, no fonts to load). Server-only: used by the download route.

import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib"

import { durationText, formatMoney, type NightSummary } from "./lounge-report"

export interface ClosingPdfInput {
  business: string
  closedAt: string
  timezone: string
  currency: string
  summary: NightSummary
  checklist: string[]
  checkedOut: number
  unpaidSessions: number
  uncleanPods: number
  note: string | null
}

/** The standard PDF fonts only draw Latin-1; anything else (emoji, other scripts) becomes "?" instead of crashing the render. */
const safe = (t: string): string =>
  t.replace(/[\u2013\u2014]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...").replace(/[^\x20-\x7e\u00a1-\u00ff]/g, "?")

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = []
  let line = ""
  for (const word of safe(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(next, size) <= width) line = next
    else {
      if (line) out.push(line)
      line = word
    }
  }
  if (line) out.push(line)
  return out
}

function when(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "full", timeStyle: "short" }).format(new Date(iso))
  } catch {
    return iso
  }
}

export async function renderClosingPdf(input: ClosingPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Lounge closing report ${input.closedAt.slice(0, 10)}`)
  const page = pdf.addPage([595.28, 841.89])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.1, 0.1, 0.1)
  const muted = rgb(0.4, 0.4, 0.4)
  const left = 50
  const right = 545
  let y = 790

  const text = (t: string, x: number, size = 10.5, font = regular, color = ink) => page.drawText(safe(t), { x, y, size, font, color })
  const row = (label: string, value: string, strong = false) => {
    text(label, left, 10.5, regular, muted)
    const f = strong ? bold : regular
    page.drawText(safe(value), { x: right - f.widthOfTextAtSize(safe(value), 10.5), y, size: 10.5, font: f, color: ink })
    y -= 17
  }
  const heading = (t: string) => {
    y -= 8
    text(t.toUpperCase(), left, 9, bold, muted)
    y -= 5
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) })
    y -= 16
  }

  text(input.business, left, 20, bold)
  y -= 22
  text("Closing report", left, 12, regular, muted)
  y -= 16
  text(when(input.closedAt, input.timezone), left, 10, regular, muted)
  y -= 12

  const n = input.summary
  const c = input.currency
  heading("Takings")
  row("Pod time", formatMoney(n.podTime, c))
  row("Hire items", formatMoney(n.hire, c))
  row("Total", formatMoney(n.total, c), true)
  row("Paid", formatMoney(n.paid, c))
  row(`Unpaid${n.unpaidCount > 0 ? ` (${n.unpaidCount} ${n.unpaidCount === 1 ? "bill" : "bills"})` : ""}`, formatMoney(n.unpaid, c))

  heading("The night")
  row("Sessions", String(n.sessions))
  row("Average session", n.sessions > 0 ? durationText(n.avgSessionMinutes) : "-")
  row("People let in", String(n.admitted))
  row("Refused at the door", String(n.refused))
  row("Guests", String(n.guests))
  row("Busiest hour", n.busiestHour ?? "-")

  if (n.topItems.length > 0) {
    heading("Top hire items")
    for (const i of n.topItems) row(`${i.name} x${i.qty}`, formatMoney(i.revenue, c))
  }

  heading("Closing")
  row("Checked out at closing", String(input.checkedOut))
  row("Unpaid bills left open", String(input.unpaidSessions))
  row("Pods left un-sanitised", String(input.uncleanPods))
  if (input.checklist.length > 0) {
    y -= 2
    text("Checklist ticked", left, 10.5, regular, muted)
    y -= 16
    for (const item of input.checklist) {
      for (const [i, line] of wrap(item, regular, 10.5, right - left - 16).entries()) {
        text(i === 0 ? `- ${line}` : `  ${line}`, left + 6)
        y -= 15
      }
    }
  }
  if (input.note) {
    y -= 4
    text("Note from staff", left, 10.5, regular, muted)
    y -= 16
    for (const line of wrap(input.note, regular, 10.5, right - left)) {
      text(line, left)
      y -= 15
    }
  }

  page.drawText(safe(`Covers ${when(n.windowStart, input.timezone)} to ${when(n.windowEnd, input.timezone)}`), { x: left, y: 40, size: 8, font: regular, color: muted })
  return pdf.save()
}
