// The sample shop's last three monthly invoices, shared by Billing & Plans and Analytics.
import { dateKeyInTz } from "../../../admin/tz"

export function demoInvoices(tz: string) {
  const today = dateKeyInTz(new Date(), tz)
  return [
    { back: 3, visits: 398, status: "paid" },
    { back: 2, visits: 421, status: "paid" },
    { back: 1, visits: 447, status: "paid" },
  ].map(({ back, visits, status }) => {
    const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() - back)
    const start = d.toISOString().slice(0, 10)
    d.setUTCMonth(d.getUTCMonth() + 1, 0)
    return { id: `inv-${start}`, start, end: d.toISOString().slice(0, 10), visits, status }
  })
}
