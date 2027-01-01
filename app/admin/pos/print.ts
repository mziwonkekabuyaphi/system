// app/admin/pos/print.ts
//
// Sends a till receipt to the local print agent (print-agent/server.js, route /print-sale).
// Only works in a browser on the PC the receipt printer is plugged into.

const PRINT_AGENT_URL = "http://127.0.0.1:4000"
const TIMEOUT_MS = 25_000 // the first print after an agent restart can be slow

export interface SaleReceipt {
  saleNumber: number
  lines: { name: string; quantity: number; unitText: string; totalText: string }[]
  totalText: string
  payments: { label: string; amountText: string }[]
  changeText?: string
  dateText: string
}

/** null = printed. Otherwise a message to show the cashier. The sale is already saved either way. */
export async function printSaleReceipt(receipt: SaleReceipt, shopName: string): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${PRINT_AGENT_URL}/print-sale`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      // A new jobId each time, so "Print receipt again" really prints again.
      body: JSON.stringify({ shopName, receipt: { ...receipt, jobId: crypto.randomUUID() } }),
    })
    if (res.ok) return null
    if (res.status === 404) return "The print program on this PC is out of date. Update server.js and restart it."
    return "The receipt didn't print. Check the printer."
  } catch {
    return controller.signal.aborted
      ? "The printer is taking long. Check it before printing again."
      : "Can't reach the print program. Check it is running on this PC."
  } finally {
    clearTimeout(timer)
  }
}
