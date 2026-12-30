"use client"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import type { SeatRow } from "@/lib/services/event-extras"
import { chairPos, curveDrop } from "@/lib/services/seat-style"
import { holdSeats } from "./actions"

export default function Picker({ token, quantity, seats, mine, look }: { look: { colour: string; aisles: number[]; curve: number; shape: string }; token: string; quantity: number; seats: SeatRow[]; mine: string[] }) {
  const [picked, setPicked] = useState<string[]>(mine)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [busy, start] = useTransition()
  const router = useRouter()
  const rows = [...new Set(seats.map((s) => s.rowNo))].sort((a, b) => a - b).map((n) => seats.filter((s) => s.rowNo === n))

  const toggle = (id: string) => {
    setResult(null)
    // At the limit, a new tap drops the oldest choice.
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-quantity)))
  }
  const confirm = () => start(async () => {
    const res = await holdSeats(token, picked)
    setResult(res)
    if (!res.ok) { setPicked([]); router.refresh() }
  })
  const chosen = seats.filter((s) => picked.includes(s.id)).map((s) => look.shape === "tables" ? `T${s.rowLabel} seat ${s.seatLabel}` : `${s.rowLabel}${s.seatLabel}`).join(", ")

  return (
    <main style={{ minHeight: "100dvh", background: "#fff", color: "#14222b", fontFamily: "system-ui", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <h1 style={{ fontSize: 20, margin: 0 }}>Pick {quantity} seat{quantity > 1 ? "s" : ""}</h1>
      <div style={{ overflow: "auto", paddingBottom: 12 }}>
        <div style={{ width: "max-content", margin: "0 auto" }}>
          <div style={{ background: "#14222b", color: "#fff", textAlign: "center", borderRadius: 8, padding: 8, marginBottom: 16 }}>STAGE / FRONT</div>
          {look.shape === "tables" && (
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", width: 340 }}>
              {rows.map((chairs) => (
                <div key={chairs[0].rowNo} style={{ position: "relative", width: 170, height: 170 }}>
                  <b style={{ position: "absolute", left: 50, top: 50, width: 70, height: 70, borderRadius: 35, background: "#dde3e8", display: "grid", placeItems: "center" }}>T{chairs[0].rowLabel}</b>
                  {chairs.map((s, i) => {
                    const at = chairPos(i, chairs.length, 62)
                    const on = picked.includes(s.id)
                    return (
                      <button key={s.id} type="button" disabled={!s.available || busy} onClick={() => toggle(s.id)} aria-pressed={on}
                        aria-label={`Table ${s.rowLabel} seat ${s.seatLabel}${s.available ? "" : ", taken"}`}
                        style={{ position: "absolute", left: 85 + at.x - 15, top: 85 + at.y - 15, width: 30, height: 30, padding: 0, borderRadius: 15, fontWeight: 700, border: `2px solid ${on ? "#14803c" : s.available ? look.colour : "#c3cad0"}`, background: on ? "#14803c" : s.available ? "#fff" : "#c3cad0", color: on ? "#fff" : "#14222b" }}>
                        {s.seatLabel}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
          {look.shape !== "tables" && rows.map((row) => (
            <div key={row[0].rowNo} style={{ display: "flex", alignItems: "flex-start", gap: 4, marginBottom: 4, paddingBottom: look.curve * 16 }}>
              <b style={{ width: 28 }}>{row[0].rowLabel}</b>
              {row.map((s, i) => {
                const on = picked.includes(s.id)
                return (
                  <button key={s.id} type="button" disabled={!s.available || busy} onClick={() => toggle(s.id)} aria-pressed={on}
                    aria-label={`Row ${s.rowLabel} seat ${s.seatLabel}${s.available ? "" : ", taken"}`}
                    style={{ transform: `translateY(${curveDrop(i, row.length, look.curve, 16)}px)`, marginRight: look.aisles.includes(s.seatNo) ? 24 : 0, flexShrink: 0, width: 38, height: 38, borderRadius: 8, fontWeight: 700, border: `2px solid ${on ? "#14803c" : s.available ? look.colour : "#c3cad0"}`, background: on ? "#14803c" : s.available ? "#fff" : "#c3cad0", color: on ? "#fff" : "#14222b" }}>
                    {s.seatLabel}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: "sticky", bottom: 0, background: "#fff", paddingTop: 8, marginTop: "auto" }}>
        <p aria-live="polite" style={{ margin: "0 0 8px" }}>{result?.message ?? (chosen || "Tap a seat")}</p>
        <button type="button" onClick={confirm} disabled={busy || picked.length !== quantity}
          style={{ width: "100%", height: 48, border: 0, borderRadius: 10, background: "#05664f", color: "#fff", fontWeight: 700, opacity: picked.length === quantity ? 1 : 0.5 }}>
          {busy ? "Holding…" : "Confirm seats"}
        </button>
      </div>
    </main>
  )
}
