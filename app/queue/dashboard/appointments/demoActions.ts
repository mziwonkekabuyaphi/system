// Stand-ins for app/admin/actions.ts: same names and results, but everything stays in this browser tab.
import { useSyncExternalStore } from "react"
import { addDaysKey, dateKeyInTz, formatDateShort } from "../../../admin/tz"
import type { AdminBooking } from "../../../admin/types"

export const TZ = "Africa/Johannesburg"
const SERVICES = [
  { id: "cut", name: "Haircut", durationMinutes: 30 },
  { id: "beard", name: "Beard trim", durationMinutes: 15 },
  { id: "braids", name: "Braids", durationMinutes: 120 },
  { id: "gel", name: "Gel set", durationMinutes: 60 },
]
const STAFF = ["Sipho", "Thandi", "Lwazi"]
const today = () => dateKeyInTz(new Date(), TZ)
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+02:00`).toISOString()

let count = 0
function make(day: string, time: string, service: number, name: string | null, phone: string, status: AdminBooking["status"] = "confirmed"): AdminBooking {
  const s = SERVICES[service]
  const n = ++count
  const staff = n % STAFF.length
  return {
    id: `demo-${n}`,
    serviceId: s.id,
    staffId: `staff-${staff}`,
    startTime: at(day, time),
    endTime: new Date(Date.parse(at(day, time)) + s.durationMinutes * 60_000).toISOString(),
    status,
    bookingReference: `DEMO${String(n).padStart(3, "0")}`,
    ticketLabel: `B${String(n).padStart(4, "0")}`,
    serviceName: s.name,
    staffName: STAFF[staff],
    customerName: name,
    customerPhone: phone,
  }
}

function seed() {
  count = 0
  const d = today()
  return [
    make(d, "09:00", 0, "Lerato M.", "+27 00 000 0001", "completed"),
    make(d, "11:30", 2, "Naledi P.", "+27 00 000 0002"),
    make(d, "15:00", 3, "Chloe A.", "+27 00 000 0003"),
    make(d, "17:30", 1, "Sizwe N.", "+27 00 000 0004"),
    make(addDaysKey(d, 1), "10:00", 0, "Mandla R.", "+27 00 000 0005", "pending_approval"),
    make(addDaysKey(d, 2), "14:00", 3, "Zinhle D.", "+27 00 000 0006"),
  ]
}

let bookings = seed()
const listeners = new Set<() => void>()
const emit = (next: AdminBooking[]) => {
  bookings = next
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useDemoBookings = () => useSyncExternalStore(subscribe, () => bookings, () => bookings)
export const getDemoBookings = () => bookings
export const resetDemoBookings = () => emit(seed())

function setStatus(id: string, status: AdminBooking["status"]) {
  emit(bookings.map((b) => (b.id === id ? { ...b, status } : b)))
  return { ok: true as const, error: "", paid: false }
}
export const cancelBooking = async (id: string) => setStatus(id, "cancelled")
export const declineBooking = async (id: string) => setStatus(id, "cancelled")
export const approveBooking = async (id: string) => setStatus(id, "confirmed")
export const completeBooking = async (id: string) => setStatus(id, "completed")

export const getAdminBookableServices = async () => ({ ok: true as const, services: SERVICES, error: "" })
export const getAdminRecurringAllowed = async () => true
export const getAdminBookingDates = async () => ({
  ok: true as const,
  error: "",
  dates: Array.from({ length: 14 }, (_, i) => {
    const date = addDaysKey(today(), i)
    return { date, label: i === 0 ? "Today" : formatDateShort(date) }
  }),
})
export const getAdminBookingSlots = async (serviceId: string, date: string) => {
  const taken = new Set(bookings.filter((b) => b.status !== "cancelled").map((b) => b.startTime))
  const slots = ["09:00", "09:30", "10:00", "11:00", "12:00", "13:30", "14:30", "15:30", "16:00", "17:00"]
    .map((label) => ({ start: at(date, label), label }))
    .filter((s) => !taken.has(s.start) && Date.parse(s.start) > Date.now())
  return { ok: true as const, error: "", slots: serviceId ? slots : [] }
}

export async function createAdminBooking(input: {
  serviceId: string
  dateISO: string
  slotStart: string
  phone: string
  name?: string
  repeat?: { everyDays: 7 | 14; count: number }
}) {
  const service = Math.max(0, SERVICES.findIndex((s) => s.id === input.serviceId))
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(input.slotStart))
  const made = Array.from({ length: input.repeat?.count ?? 1 }, (_, i) =>
    make(addDaysKey(input.dateISO, i * (input.repeat?.everyDays ?? 0)), time, service, input.name?.trim() || null, input.phone),
  )
  emit([...bookings, ...made].sort((a, b) => a.startTime.localeCompare(b.startTime)))
  return {
    ok: true as const,
    error: "",
    bookingReference: made[0].bookingReference,
    ticketLabel: made[0].ticketLabel,
    startTime: made[0].startTime,
    created: made.length,
    skipped: [] as { dateISO: string; reason: string }[],
  }
}
