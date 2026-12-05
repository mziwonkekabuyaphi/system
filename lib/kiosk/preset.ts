// lib/kiosk/preset.ts
//
// The landing page's "Book" / "Join queue" buttons open /web?service=ID&mode=booking (one service), and a bundle opens
// /web?services=ID1,ID2&mode=booking (several). This turns those URL parameters into a checked preset for KioskApp.
// Every id must be one of the services this shop really offers and the count must fit the shop's limit, otherwise there is no
// preset and the customer just sees the normal welcome screen. Nothing from the URL reaches the page unchecked.

export type PresetMode = "booking" | "queue"
export interface ResolvedPreset { id: string; ids: string[]; mode: PresetMode }

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

export function resolvePreset(
  params: { service?: string | string[]; services?: string | string[]; mode?: string | string[] },
  offered: readonly { id: string }[],
  maxBooking: number,
  maxQueue: number,
): ResolvedPreset | undefined {
  const m = first(params.mode)
  if (m !== "booking" && m !== "queue") return undefined
  const raw = (first(params.services) ?? first(params.service) ?? "").slice(0, 400)
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))]
  if (ids.length === 0 || ids.length > 5) return undefined
  if (!ids.every((id) => offered.some((s) => s.id === id))) return undefined
  if (ids.length > Math.max(1, m === "queue" ? maxQueue : maxBooking)) return undefined
  return { id: ids[0], ids, mode: m }
}
