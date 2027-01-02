"use client"

// Sample data and stand-in actions shared by Counter and Floor POS, so a floor request lands on the counter.
// Everything stays in this browser tab.

import { useState } from "react"
import type { HistoryRow } from "../../admin/shisha/shisha-history-types"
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

// Six sessions already closed today, so the day starts with money in it (with the 3 live ones: 9, R1 580).
const seedClosed = (): HistoryRow[] =>
  [180, 160, 170, 190, 180, 190].map((total, i) => {
    const flavourName = ({ 180: "Double apple", 160: "Mint", 170: "Blueberry", 190: "Watermelon mint" } as Record<number, string>)[total]
    const at = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString()
    return {
      id: `c${i}`, startedAt: at(100 + i * 25), endedAt: at(40 + i * 25), status: "completed", customerName: null,
      customerPhone: null, flavourName, deviceCode: `H${(i % 5) + 1}`, stationName: STATIONS[i % 5], refillCount: 0,
      refillTotal: 0, total, tip: i % 3 === 0 ? 20 : 0, tipMethod: i % 3 === 0 ? "cash" : null, tipStaffName: i % 3 === 0 ? "Sipho" : null,
      paymentMethod: ["card", "cash", "card", "eft"][i % 4],
    }
  })

export function useShishaDemo() {
  const [closed, setClosed] = useState(seedClosed)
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
      deviceId: input.deviceId,
      deviceCode: snap.devices.find((x) => x.id === input.deviceId)?.deviceCode ?? "",
      customerPhone: input.customerPhone || null,
      paymentMethod: input.paymentMethod ?? null,
      remainingSeconds: snap.settings.coalDurationMinutes * 60,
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
      paused: false, lastRefillTime: now(), remainingSeconds: snap.settings.coalDurationMinutes * 60, refillCount: c.refillCount + 1,
      refillTotal: c.refillTotal + c.refillPrice, totalAmount: c.totalAmount + c.refillPrice,
    }))
    setSnap((p) => ({ ...p, today: { ...p.today, revenue: p.today.revenue + s.refillPrice } }))
  }
  function end(s: ShishaSession, method?: string | null, tip?: { amount: number; method?: string | null } | null) {
    const paidBy = s.paymentMethod ?? method ?? null
    setClosed((rows) => [
      {
        id: s.id, startedAt: s.startTime, endedAt: now(), status: "completed", customerName: s.customerName,
        customerPhone: s.customerPhone, flavourName: s.flavourName, deviceCode: s.deviceCode, stationName: s.stationName,
        refillCount: s.refillCount, refillTotal: s.refillTotal, total: s.totalAmount, tip: tip?.amount ?? 0,
        tipMethod: tip ? (tip.method ?? paidBy) : null, tipStaffName: tip ? "Sipho" : null, paymentMethod: paidBy,
      },
      ...rows.filter((r) => r.id !== s.id),
    ])
    setSnap((p) => ({ ...p, sessions: p.sessions.filter((x) => x.id !== s.id) }))
  }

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
        locationId: input.locationId || snap.stations.find((x) => x.name === req.stationName)?.id || "",
        customerPhone: req.customerPhone ?? "",
        paymentMethod: input.paymentMethod ?? req.floorPayment,
      })
      if (!ok) return false
    } else if (s) {
      if (req.requestType === "maintenance") refill(s)
      else end(s, input.paymentMethod ?? req.floorPayment)
    }
    answer(req.id, "approved")
    return true
  }

  return {
    closed, snap, setSnap, occupiedDeviceIds, start, pause, resume, refill, end, accept,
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
