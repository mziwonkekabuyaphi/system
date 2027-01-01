"use client"

// Sample data and stand-in actions shared by Counter and Floor POS, so a floor request lands on the counter.
// Everything stays in this browser tab.

import { useState } from "react"
import {
  liveRemainingSeconds,
  type ShishaRequest,
  type ShishaSession,
  type ShishaSnapshot,
} from "../../admin/shisha/shisha-types"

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

export function useShishaDemo() {
  const [snap, setSnap] = useState(seed)
  const occupiedDeviceIds = new Set(snap.sessions.flatMap((s) => (s.deviceId ? [s.deviceId] : [])))

  const change = (id: string, next: (s: ShishaSession) => Partial<ShishaSession>) =>
    setSnap((p) => ({ ...p, sessions: p.sessions.map((s) => (s.id === id ? { ...s, ...next(s) } : s)) }))
  const now = () => new Date().toISOString()

  function start(input: { productId: string; deviceId: string; locationId: string; customerPhone: string; paymentMethod?: string | null }) {
    const f = snap.flavours.find((x) => x.id === input.productId)
    if (!f || !input.deviceId) return false
    const station = snap.stations.find((x) => x.id === input.locationId)?.name ?? ""
    const made: ShishaSession = {
      ...session(crypto.randomUUID(), Number(input.deviceId.slice(1)), f.name, station, f.currentPrice, 0),
      customerPhone: input.customerPhone || null,
      paymentMethod: input.paymentMethod ?? null,
    }
    setSnap((p) => ({
      ...p,
      sessions: [...p.sessions, made],
      today: { sessions: p.today.sessions + 1, revenue: p.today.revenue + f.currentPrice },
    }))
    return true
  }

  const pause = (s: ShishaSession) => change(s.id, (c) => ({ paused: true, remainingSeconds: liveRemainingSeconds(c, Date.now()) }))
  const resume = (s: ShishaSession) => change(s.id, () => ({ paused: false, lastRefillTime: now() }))
  function refill(s: ShishaSession) {
    change(s.id, (c) => ({
      paused: false, lastRefillTime: now(), remainingSeconds: HOUR, refillCount: c.refillCount + 1,
      refillTotal: c.refillTotal + c.refillPrice, totalAmount: c.totalAmount + c.refillPrice,
    }))
    setSnap((p) => ({ ...p, today: { ...p.today, revenue: p.today.revenue + s.refillPrice } }))
  }
  const end = (id: string) => setSnap((p) => ({ ...p, sessions: p.sessions.filter((x) => x.id !== id) }))

  // ---- Floor POS: files a request; the counter accepts or rejects it ----
  function file(requestType: "order_session" | "maintenance" | "end_session", d: Partial<ShishaRequest>) {
    const req: ShishaRequest = {
      id: crypto.randomUUID(), status: "pending", requestType, customerId: null, customerName: null, customerPhone: null,
      stationName: null, flavourName: null, deviceCode: null, quotedAmount: null, currentAmount: null, sessionId: null,
      sessionLive: false, sessionPaused: false, sessionPaymentMethod: null, flavourIssue: null, issueLabel: null,
      source: "floor", floorStaff: "Sipho", floorPayment: null, createdAt: now(), ...d,
    }
    setSnap((p) => ({
      ...p,
      requests: [...p.requests, req],
      floorRecent: [
        {
          id: req.id, sessionId: req.sessionId, requestType, status: "pending" as const, stationName: req.stationName,
          flavourName: req.flavourName, deviceCode: req.deviceCode, staffName: req.floorStaff,
          rejectionReason: null, createdAt: req.createdAt, respondedAt: null,
        },
        ...(p.floorRecent ?? []),
      ],
    }))
    return true
  }

  const about = (s: ShishaSession) => ({
    sessionId: s.id, sessionLive: true, sessionPaused: s.paused, sessionPaymentMethod: s.paymentMethod,
    stationName: s.stationName, flavourName: s.flavourName, deviceCode: s.deviceCode,
  })

  function answer(id: string, status: "approved" | "rejected", reason: string | null = null) {
    setSnap((p) => ({
      ...p,
      requests: p.requests.filter((r) => r.id !== id),
      floorRecent: (p.floorRecent ?? []).map((r) => (r.id === id ? { ...r, status, rejectionReason: reason, respondedAt: now() } : r)),
    }))
  }

  function accept(req: ShishaRequest, input: { deviceId?: string | null; locationId?: string | null; paymentMethod?: string | null }) {
    const s = snap.sessions.find((x) => x.id === req.sessionId)
    if (req.requestType === "order_session") {
      const ok = start({
        productId: snap.flavours.find((f) => f.name === req.flavourName)?.id ?? "",
        deviceId: input.deviceId ?? "",
        locationId: input.locationId || `s${STATIONS.indexOf(req.stationName ?? "") + 1}`,
        customerPhone: req.customerPhone ?? "",
        paymentMethod: input.paymentMethod ?? req.floorPayment,
      })
      if (!ok) return false
    } else if (s) {
      if (req.requestType === "maintenance") refill(s)
      else end(s.id)
    }
    answer(req.id, "approved")
    return true
  }

  return {
    snap, occupiedDeviceIds, start, pause, resume, refill, end, accept,
    reject: (req: ShishaRequest, reason: string) => answer(req.id, "rejected", reason),
    floorOrder: (i: { productId: string; locationId: string; customerPhone: string; paymentMethod: string }) => {
      const f = snap.flavours.find((x) => x.id === i.productId)
      return file("order_session", {
        flavourName: f?.name ?? null, currentAmount: f?.currentPrice ?? null, quotedAmount: f?.currentPrice ?? null,
        stationName: snap.stations.find((x) => x.id === i.locationId)?.name ?? null,
        customerPhone: i.customerPhone || null, floorPayment: i.paymentMethod || null,
      })
    },
    floorRefill: (s: ShishaSession) => file("maintenance", { ...about(s), currentAmount: s.refillPrice }),
    floorEnd: (s: ShishaSession, method: string | null) =>
      file("end_session", { ...about(s), currentAmount: s.totalAmount, floorPayment: method }),
  }
}

export type ShishaDemo = ReturnType<typeof useShishaDemo>
