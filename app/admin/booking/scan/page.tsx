// app/admin/booking/scan/page.tsx
// Staff booking check-in. app/admin/layout.tsx requires a signed-in team member;
// each action also requires bookings.manage.
import type { Metadata } from "next"
import { BookingScanner } from "./BookingScanner"

export const metadata: Metadata = { title: "Check in a booking" }

export default function BookingScanPage() {
  return <BookingScanner />
}
