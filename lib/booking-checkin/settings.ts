// Settings for the public booking check-in scanner. Stored as one jsonb value per shop.

export type CheckInSettings = {
  style: "classic" | "express"
  opensMinutes: number
  lateMinutes: number
  deskName: string
  allowManual: boolean
  allowAnyway: boolean
  sound: boolean
  vibrate: boolean
  successMs: number
  /** 0 = stays until tapped. */
  refusalMs: number
  camera: "back" | "front"
  showCounts: boolean
  showFeed: boolean
  showHolder: boolean
  requirePaired: boolean
  wording: Wording
}

export type Wording = {
  title: string
  scanButton: string
  successHeading: string
  successMessage: string
  alreadyHeading: string
  unpaidAdvice: string
}

export const DEFAULT_CHECKIN: CheckInSettings = {
  style: "classic",
  opensMinutes: 60,
  lateMinutes: 15,
  deskName: "Front Desk",
  allowManual: true,
  allowAnyway: true,
  sound: true,
  vibrate: true,
  successMs: 1200,
  refusalMs: 0,
  camera: "back",
  showCounts: true,
  showFeed: true,
  showHolder: true,
  requirePaired: true,
  wording: {
    title: "Booking check-in",
    scanButton: "Scan booking ticket",
    successHeading: "CHECKED IN",
    successMessage: "Please take a seat. {staff} will call you.",
    alreadyHeading: "ALREADY CHECKED IN",
    unpaidAdvice: "Ask the guest to pay at the desk.",
  },
}

/** Anything missing or wrong falls back to the default, so it is safe on stored and submitted values alike. */
export function cleanCheckIn(input: unknown): CheckInSettings {
  const d = DEFAULT_CHECKIN
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const w = (o.wording && typeof o.wording === "object" ? o.wording : {}) as Record<string, unknown>
  const flag = (k: keyof CheckInSettings) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (d[k] as boolean))
  const num = (k: keyof CheckInSettings, min: number, max: number) => {
    const n = o[k]
    return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : (d[k] as number)
  }
  const text = (v: unknown, fallback: string, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback)
  return {
    style: o.style === "express" ? "express" : "classic",
    opensMinutes: num("opensMinutes", 0, 1440),
    lateMinutes: num("lateMinutes", 0, 1440),
    deskName: text(o.deskName, d.deskName, 40),
    allowManual: flag("allowManual"),
    allowAnyway: flag("allowAnyway"),
    sound: flag("sound"),
    vibrate: flag("vibrate"),
    successMs: num("successMs", 400, 5000),
    refusalMs: num("refusalMs", 0, 10000),
    camera: o.camera === "front" ? "front" : "back",
    showCounts: flag("showCounts"),
    showFeed: flag("showFeed"),
    showHolder: flag("showHolder"),
    requirePaired: flag("requirePaired"),
    wording: Object.fromEntries(
      (Object.keys(d.wording) as (keyof Wording)[]).map((k) => [k, text(w[k], d.wording[k], k.endsWith("Heading") || k === "title" || k === "scanButton" ? 40 : 140)]),
    ) as Wording,
  }
}
