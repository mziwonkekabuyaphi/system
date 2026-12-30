// lib/whatsapp/seat-map-render.ts
// Seat map picture for WhatsApp: PURE renderer (satori + resvg), no database or network.
import { chairPos } from "@/lib/services/seat-style"
import satori from "satori"
import { Resvg } from "@resvg/resvg-js"
import fs from "fs"
import path from "path"

export interface MapSeat { id: string; rowNo: number; rowLabel: string; seatNo: number; seatLabel: string; available: boolean }

type Node = { type: string; props: Record<string, unknown> }
const div = (style: Record<string, unknown>, children?: Node[] | string): Node => ({ type: "div", props: { style: { display: "flex", ...style }, children } })
const centre = { alignItems: "center", justifyContent: "center" }
const font = (file: string) => fs.readFileSync(path.join(process.cwd(), "lib/whatsapp/fonts", file))

export async function renderSeatMapPng(seats: MapSeat[], highlight: string[], look: { colour: string; aisles: number[]; curve?: number; shape?: string } = { colour: "#1d5fa8", aisles: [] }): Promise<Buffer> {
  const picked = new Set(highlight)
  const rows = new Map<number, MapSeat[]>()
  for (const s of seats) rows.set(s.rowNo, [...(rows.get(s.rowNo) ?? []), s])
  const sorted = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r.sort((a, b) => a.seatNo - b.seatNo))
  const widest = Math.max(1, ...sorted.map((r) => r.length))
  const size = Math.max(16, Math.min(64, Math.floor(920 / widest) - 6))
  const width = Math.max(720, widest * (size + 6) + look.aisles.length * size + 140)
  const depth = Math.round((look.curve ?? 0) * size * 0.5)
  const height = 230 + sorted.length * (size + 10) + depth

  const seat = (s: MapSeat, i: number, row: MapSeat[]) => {
    const t = row.length < 2 ? 1 : (i / (row.length - 1)) * 2 - 1
    const mine = picked.has(s.id)
    return div(
      { ...centre, width: size, height: size, marginTop: Math.round(depth * (1 - t * t)), marginBottom: 0, marginLeft: 3, marginRight: look.aisles.includes(s.seatNo) ? 3 + size : 3, borderRadius: size / 4, fontSize: Math.round(size * 0.42), fontWeight: 700,
        background: mine ? "#14803c" : s.available ? "#ffffff" : "#c3cad0",
        border: `2px solid ${mine ? "#14803c" : s.available ? look.colour : "#c3cad0"}`,
        color: mine ? "#ffffff" : s.available ? "#14222b" : "#6b767e" },
      s.seatLabel,
    )
  }
  const rowName = (label: string) => div({ ...centre, width: 56, fontSize: 22, fontWeight: 700 }, label)
  const key = (colour: string, border: string, label: string) =>
    div({ alignItems: "center", margin: "0 16px" }, [div({ width: 24, height: 24, borderRadius: 6, background: colour, border: `2px solid ${border}`, marginRight: 8 }), div({ fontSize: 22 }, label)])

  const tables = look.shape === "tables"
  const perLine = Math.min(3, sorted.length)
  const cell = 250
  const table = (chairs: MapSeat[]) =>
    div({ position: "relative", width: cell, height: cell }, [
      div({ ...centre, position: "absolute", left: 65, top: 65, width: 120, height: 120, borderRadius: 60, background: "#dde3e8", fontSize: 24, fontWeight: 700 }, `T${chairs[0].rowLabel}`),
      ...chairs.map((s, i) => {
        const at = chairPos(i, chairs.length, 92)
        const mine = picked.has(s.id)
        return div(
          { ...centre, position: "absolute", left: 125 + at.x - 22, top: 125 + at.y - 22, width: 44, height: 44, borderRadius: 22, fontSize: 18, fontWeight: 700,
            background: mine ? "#14803c" : s.available ? "#ffffff" : "#c3cad0", border: `3px solid ${mine ? "#14803c" : s.available ? look.colour : "#c3cad0"}`, color: mine ? "#ffffff" : "#14222b" },
          s.seatLabel,
        )
      }),
    ])
  const finalWidth = tables ? Math.max(720, perLine * cell + 80) : width
  const finalHeight = tables ? 230 + Math.ceil(sorted.length / perLine) * cell : height
  const body = tables
    ? [div({ flexWrap: "wrap", justifyContent: "center", width: perLine * cell }, sorted.map(table))]
    : sorted.map((r) => div({ alignItems: "flex-start", height: size + depth, marginBottom: 10 - depth }, [rowName(r[0].rowLabel), ...r.map(seat), rowName(r[0].rowLabel)]))

  const tree = div({ flexDirection: "column", alignItems: "center", width: finalWidth, height: finalHeight, padding: 32, background: "#f4f6f8", color: "#14222b", fontFamily: "Inter" }, [
    div({ ...centre, width: Math.round(finalWidth * 0.65), height: 56, marginBottom: 32, borderRadius: 12, background: "#14222b", color: "#ffffff", fontSize: 24, fontWeight: 700 }, "STAGE / FRONT"),
    ...body,
    div({ marginTop: 24 + depth }, [
      ...(picked.size > 0 ? [key("#14803c", "#14803c", "Suggested")] : []),
      key("#ffffff", look.colour, "Free"),
      key("#c3cad0", "#c3cad0", "Taken"),
    ]),
  ])

  const svg = await satori(tree as never, { width: finalWidth, height: finalHeight, fonts: [
    { name: "Inter", data: font("Inter-Regular.woff"), weight: 400, style: "normal" },
    { name: "Inter", data: font("Inter-Bold.woff"), weight: 700, style: "normal" },
  ] })
  return Buffer.from(new Resvg(svg).render().asPng())
}
