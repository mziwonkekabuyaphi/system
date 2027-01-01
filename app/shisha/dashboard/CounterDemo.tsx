"use client"

// The real Counter screen fed with sample data. Every action changes this tab's memory only.
// No onQrPaid, so "Pay by QR" is never offered and no server action is called.

import { useState } from "react"
import { ShishaCounter } from "../../admin/shisha/ShishaCounter"
import { liveRemainingSeconds, type ShishaSession, type ShishaSnapshot } from "../../admin/shisha/shisha-types"

const HOUR = 3600
const STATIONS = ["Table 1", "Table 2", "Table 3", "VIP booth", "Patio"]
const flavour = (id: string, name: string, price: number): ShishaSnapshot["flavours"][number] => ({
  id, name, price, currentPrice: price, discountPercent: 0, trackStock: false, stockGrams: 0,
  gramsPerSession: 20, tinGrams: null, costPerTin: null, lowStockGrams: 0, refillPrice: 40, isAvailable: true,
})

// minutesAgo staggers the timers, so the board shows a running, a refill and a time's-up hookah.
function session(id: string, device: number, flavourName: string, station: string, total: number, minutesAgo: number): ShishaSession {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString()
  return {
    id, customerId: null, customerName: null, customerPhone: null, deviceId: `d${device}`, deviceCode: `H${device}`,
    productId: null, flavourName, locationId: station ? `s${STATIONS.indexOf(station) + 1}` : null, stationName: station || null, startTime: at, lastRefillTime: at,
    remainingSeconds: HOUR, totalAmount: total, refillTotal: 0, refillPrice: 40, refillCount: 0, paused: false,
    paymentMethod: "card",
  }
}

const seed = (): ShishaSnapshot => ({
  shopName: "Mzido’s Lounge",
  settings: { coalDurationMinutes: 60, refillThresholdMinutes: 15, requireStation: true, tipsEnabled: true, refillReminderEnabled: false, businessDayStartHour: 6 },
  currency: "ZAR",
  stations: STATIONS.map((name, i) => ({ id: `s${i + 1}`, name, isActive: true })),
  flavours: [flavour("f1", "Double apple", 180), flavour("f2", "Mint", 160), flavour("f3", "Blueberry", 170), flavour("f4", "Watermelon mint", 190)],
  devices: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `d${n}`, deviceCode: `H${n}`, deviceName: null, locationId: null, status: n === 6 ? ("maintenance" as const) : ("available" as const) })),
  sessions: [session("a", 1, "Double apple", "Table 1", 180, 12), session("b", 2, "Mint", "VIP booth", 160, 50), session("c", 3, "Blueberry", "Patio", 170, 63)],
  requests: [],
  happyHour: null,
  today: { sessions: 9, revenue: 1580 },
  usage: null,
})

export function CounterDemo() {
  const [snap, setSnap] = useState(seed)

  const change = (id: string, next: (s: ShishaSession) => Partial<ShishaSession>) =>
    setSnap((p) => ({ ...p, sessions: p.sessions.map((s) => (s.id === id ? { ...s, ...next(s) } : s)) }))
  const now = () => new Date().toISOString()

  return (
    <ShishaCounter
      snap={snap}
      timezone="Africa/Johannesburg"
      busy={false}
      noPrinter
      occupiedDeviceIds={new Set(snap.sessions.flatMap((s) => (s.deviceId ? [s.deviceId] : [])))}
      onStart={async (input) => {
        const f = snap.flavours.find((x) => x.id === input.productId)
        if (!f) return false
        const station = snap.stations.find((x) => x.id === input.locationId)?.name ?? ""
        const made: ShishaSession = {
          ...session(crypto.randomUUID(), Number(input.deviceId.slice(1)), f.name, station, f.currentPrice, 0),
          customerPhone: input.customerPhone || null,
          paymentMethod: input.paymentMethod,
        }
        setSnap((p) => ({
          ...p,
          sessions: [...p.sessions, made],
          today: { sessions: p.today.sessions + 1, revenue: p.today.revenue + f.currentPrice },
        }))
        return true
      }}
      onPause={(s) => change(s.id, (c) => ({ paused: true, remainingSeconds: liveRemainingSeconds(c, Date.now()) }))}
      onResume={(s) => change(s.id, () => ({ paused: false, lastRefillTime: now() }))}
      onRefill={(s) => {
        change(s.id, (c) => ({
          paused: false, lastRefillTime: now(), remainingSeconds: HOUR, refillCount: c.refillCount + 1,
          refillTotal: c.refillTotal + c.refillPrice, totalAmount: c.totalAmount + c.refillPrice,
        }))
        setSnap((p) => ({ ...p, today: { ...p.today, revenue: p.today.revenue + s.refillPrice } }))
      }}
      onEnd={async (s) => {
        setSnap((p) => ({ ...p, sessions: p.sessions.filter((x) => x.id !== s.id) }))
        return true
      }}
    />
  )
}
