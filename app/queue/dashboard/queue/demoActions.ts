// Stand-ins for the queue server actions: everything stays in this browser tab.
import type { AdminQueueEntry, AdminQueueSettings } from "../../../admin/types"

export type AdminBookableService = { id: string; name: string; durationMinutes: number }
const SERVICES: AdminBookableService[] = [
  { id: "cut", name: "Haircut", durationMinutes: 30 },
  { id: "beard", name: "Beard trim", durationMinutes: 15 },
  { id: "braids", name: "Braids", durationMinutes: 120 },
  { id: "gel", name: "Gel set", durationMinutes: 60 },
]
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
let count = 0

function make(service: number, name: string | null, phone: string, waited: number, extra: Partial<AdminQueueEntry> = {}): AdminQueueEntry {
  const n = ++count
  const s = SERVICES[service]
  return {
    id: `q-${n}`, status: "waiting", joinedAt: ago(waited), calledAt: null, completedAt: null, source: "walk_in",
    ticketNumber: n, ticketLabel: `Q${String(n).padStart(3, "0")}`, bookingReference: null, bookingTicketLabel: null,
    serviceId: s?.id ?? null, serviceName: s?.name ?? "No specific service",
    customerName: name, customerPhone: phone, position: n, etaMinutes: null, runningLate: false,
    ...extra,
  } as AdminQueueEntry
}

function seed() {
  count = 0
  return [
    make(0, "Aiden K.", "+27 00 000 0011", 75, { status: "done", calledAt: ago(60), completedAt: ago(30) }),
    make(1, "Mandla R.", "+27 00 000 0012", 40, { status: "called", calledAt: ago(8) }),
    make(0, "Thabo M.", "+27 00 000 0013", 22),
    make(3, "Zinhle D.", "+27 00 000 0014", 15, { source: "booking", ticketNumber: null, ticketLabel: null, bookingTicketLabel: "B0007", runningLate: true }),
    make(2, "Ayanda T.", "+27 00 000 0015", 6),
  ]
}

let entries = seed()
export const getDemoQueue = () => timed(entries)
export const resetDemoQueue = () => void (entries = seed())

/** Rough wait estimate: the services of everyone ahead, added up. */
function timed(list: AdminQueueEntry[]) {
  let ahead = 0
  return list.map((e) => {
    if (e.status !== "waiting") return e
    const out = { ...e, etaMinutes: ahead }
    ahead += SERVICES.find((s) => s.id === e.serviceId)?.durationMinutes ?? 20
    return out
  })
}

const ok = { ok: true as const, error: "" }
const update = (id: string, change: Partial<AdminQueueEntry>) => {
  entries = entries.map((e) => (e.id === id ? { ...e, ...change } : e))
  return ok
}
export const refreshQueue = async () => ({ ...ok, entries: getDemoQueue() })
export const callQueueEntry = async (id: string) => update(id, { status: "called", calledAt: ago(0) })
export const markQueueEntryDone = async (id: string) => update(id, { status: "done", completedAt: ago(0) })
export const removeFromQueue = async (id: string) => {
  entries = entries.filter((e) => e.id !== id)
  return ok
}
export const getWalkInOptions = async () => ({ ...ok, services: SERVICES, requireServiceSelection: false })
export async function addWalkIn(input: { serviceId: string | null; phone: string; name: string }) {
  const entry = make(SERVICES.findIndex((s) => s.id === input.serviceId), input.name.trim() || null, input.phone.trim(), 0)
  entries = [...entries, entry]
  const waiting = getDemoQueue().filter((e) => e.status === "waiting")
  return { ...ok, ticketLabel: entry.ticketLabel!, position: waiting.length, etaMinutes: waiting.at(-1)?.etaMinutes ?? 0 }
}
export const updateQueueSettings = async (_value: AdminQueueSettings) => ({ success: true as const, error: "" })

export const DEMO_QUEUE_SETTINGS: AdminQueueSettings = {
  autoCallNext: false, maxQueueSize: null, notifyBeforeTurnPosition: 2, allowWalkinWhatsapp: true,
  allowWalkinKiosk: true, requireServiceSelection: false, defaultServiceDurationMinutes: 20, ticketNumberPrefix: "Q",
} as AdminQueueSettings
