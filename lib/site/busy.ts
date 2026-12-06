// lib/site/busy.ts
//
// "Is it busy right now?" for the Shisha page. The Shisha module tracks hookah devices, stations and live sessions, not seating
// tables or reservations, so the only honest live signal is how many hookahs are free. This uses the counter's own rule
// (app/admin/shisha/ShishaCounter.tsx): a hookah is available when it is not in maintenance and has no live session.
// Only a level ever leaves the server, never a count, name or customer detail.

export type BusyLevel = "quiet" | "busy" | "full"
export interface SiteBusy { level: BusyLevel }

/** Words for each level, in the same plain style as the other live pills. */
export const BUSY_TEXT: Record<BusyLevel, string> = {
  quiet: "Quiet right now · hookahs free",
  busy: "Getting busy · few hookahs free",
  full: "Busy · every hookah is in use right now",
}
export const BUSY_DOT: Record<BusyLevel, string> = { quiet: "#22C55E", busy: "#F59E0B", full: "#EF4444" }

export interface DeviceRow { id: string; status: string | null; archived: boolean }

/** free / total over the hookahs that can serve customers (not archived, not in maintenance). */
export function countFreeDevices(devices: readonly DeviceRow[], liveDeviceIds: ReadonlySet<string>): { free: number; total: number } {
  const serving = devices.filter((d) => !d.archived && d.status !== "maintenance")
  return { total: serving.length, free: serving.filter((d) => !liveDeviceIds.has(d.id)).length }
}

/** null = no hookahs set up, so there is nothing true to say. Otherwise: none free = full, a quarter or less free = busy. */
export function busyLevel(free: number, total: number): BusyLevel | null {
  if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0) return null
  if (free <= 0) return "full"
  return free / total <= 0.25 ? "busy" : "quiet"
}
