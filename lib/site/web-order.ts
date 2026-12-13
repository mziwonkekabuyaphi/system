// lib/site/web-order.ts
//
// The one definition of the message the shop website's cart sends to WhatsApp, and how the ordering assistant reads it back.
// The page WRITES it (webOrderMessage) and the bot READS it (parseWebOrder), so the two can't drift apart.
// It is plain text the customer can see and edit, so nothing in it is trusted: the bot looks every item up again and takes
// prices, stock, delivery fees and payment options from the database. No AI is needed to read it.

export type WebOrderMethod = "collection" | "delivery" | "dine_in"
export type WebOrderPay = "card" | "cash" | "wallet"

export interface WebOrder {
  lines: { name: string; qty: number }[]
  method: WebOrderMethod | null
  area: string
  address: string
  table: string
  pay: WebOrderPay | null
}

export const WEB_ORDER_HEADING = "Web order"
export const WEB_ORDER_MAX_LINES = 25
export const WEB_ORDER_MAX_QTY = 50

const oneLine = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max)

export function webOrderMessage(o: WebOrder): string {
  const out = [`🛒 ${WEB_ORDER_HEADING}`]
  for (const l of o.lines.slice(0, WEB_ORDER_MAX_LINES)) out.push(`${l.qty} x ${oneLine(l.name, 80)}`)
  if (o.method === "collection") out.push("Collect")
  if (o.method === "delivery") out.push(`Delivery: ${oneLine(o.area, 60)}`, `Address: ${oneLine(o.address, 200)}`)
  if (o.method === "dine_in") out.push(`Table: ${oneLine(o.table, 20)}`)
  if (o.pay) out.push(`Pay: ${o.pay}`)
  return out.join("\n")
}

/** null = not a website order (the message is then handled like any other). */
export function parseWebOrder(text: string | null | undefined): WebOrder | null {
  const rows = String(text ?? "").slice(0, 3000).split(/\r?\n/).map((r) => r.trim()).filter(Boolean)
  if (rows.length < 2 || !new RegExp(`^(?:🛒\\s*)?${WEB_ORDER_HEADING}$`, "iu").test(rows[0])) return null

  const order: WebOrder = { lines: [], method: null, area: "", address: "", table: "", pay: null }
  for (const row of rows.slice(1)) {
    let m: RegExpMatchArray | null
    if ((m = row.match(/^(\d{1,3})\s*[x×]\s+(.+)$/i))) {
      const qty = Number(m[1])
      if (qty > 0 && order.lines.length < WEB_ORDER_MAX_LINES) order.lines.push({ name: oneLine(m[2], 80), qty })
    } else if (/^collect(ion)?$/i.test(row)) order.method = "collection"
    else if ((m = row.match(/^delivery:\s*(.*)$/i))) { order.method = "delivery"; order.area = oneLine(m[1], 60) }
    else if ((m = row.match(/^address:\s*(.*)$/i))) order.address = oneLine(m[1], 300)
    else if ((m = row.match(/^table:\s*(.*)$/i))) { order.method = "dine_in"; order.table = oneLine(m[1], 20) }
    else if ((m = row.match(/^pay:\s*(card|cash|wallet)$/i))) order.pay = m[1].toLowerCase() as WebOrderPay
  }
  return order.lines.length > 0 ? order : null
}

/** wa.me link for a cart. Not waLink(): that one cuts messages at 300 characters, which would drop items from a big order. */
export function webOrderLink(number: string, o: WebOrder): string | null {
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(webOrderMessage(o))}` : null
}
