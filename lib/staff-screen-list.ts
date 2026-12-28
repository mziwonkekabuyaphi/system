// The standalone screens a manager can tick for a staff member. Safe to import in the browser.
// Add a screen here when it is built, and check it on the server with findStaffAccess().
export const STAFF_SCREENS = [
  { key: "queue", label: "Live queue", path: "queue", about: "Call, finish and remove customers" },
  { key: "appointments", label: "Appointments", path: "appointments", about: "Today's bookings" },
  { key: "door", label: "Lounge door", path: "door", about: "Check people in and out" },
  { key: "floor", label: "Shisha floor", path: "floor", about: "Send orders, refills and closes to the counter" },
  { key: "counter", label: "Shisha counter", path: "counter", about: "Start and end sessions (asks for your PIN)" },
  { key: "boxoffice", label: "Box office", path: "boxoffice", about: "Sell event tickets (asks for your PIN)" },
  { key: "gate", label: "Gate scanner", path: "scan", about: "Scan event tickets" },
  { key: "checkin", label: "Booking check-in", path: "checkin", about: "Check in today's bookings" },
] as const

export type StaffScreen = (typeof STAFF_SCREENS)[number]["key"]

export const isStaffScreen = (value: unknown): value is StaffScreen => STAFF_SCREENS.some((s) => s.key === value)
