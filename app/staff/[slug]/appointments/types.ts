// What a staff phone is sent about each booking. No phone numbers.
export type StaffBooking = {
  id: string
  time: string
  end: string
  name: string
  service: string
  ticket: string
  /** Only filled when the person sees everyone's bookings. */
  staff: string
  state: "checked_in" | "confirmed" | "unpaid" | "unapproved" | "completed"
}
export type StaffDay = { everyone: boolean; date: string; bookings: StaffBooking[] }
export type DayReply = { ok: true; day: StaffDay } | { ok: false; error: string; signedOut?: boolean }
