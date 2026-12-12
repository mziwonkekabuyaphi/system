// lib/site/ticket-cart.ts
//
// The ticket cart on an Events landing page. A visitor picks ticket types and quantities for one event; the page turns that
// into a WhatsApp message, and the WhatsApp bot (lib/services/event-tickets.ts) reads the same message back.
// Building and reading live in this ONE file so the two can never drift apart:
//
//   Hi, I'd like to buy tickets for Friday Night:
//   2 x VIP (R300 each)
//   1 x General (R100 each)
//   Total: R700
//
// Pure functions, no React, no database: safe to import from the browser, the server and the bot.

/** Most tickets in one cart. Matches the bot's per-purchase default (MAX_PER_PURCHASE in event-tickets.ts); the bot trims further if the shop's own limit is lower. */
export const CART_MAX_TICKETS = 10

export interface CartLine {
  name: string
  qty: number
  /** 0 = free. */
  price: number
}

/**
 * The WhatsApp message for a cart. `fmt` formats a price in the shop's currency (the page passes its own money()).
 * Empty lines (qty < 1) are skipped; returns "" when nothing is picked.
 */
export function buildTicketMessage(eventName: string, lines: readonly CartLine[], fmt: (amount: number) => string): string {
  const picked = lines.filter((l) => l.qty >= 1)
  if (picked.length === 0) return ""
  const total = picked.reduce((n, l) => n + l.qty * l.price, 0)
  return [
    `Hi, I'd like to buy tickets for ${eventName}:`,
    ...picked.map((l) => `${l.qty} x ${l.name} (${l.price > 0 ? `${fmt(l.price)} each` : "free"})`),
    ...(total > 0 ? [`Total: ${fmt(total)}`] : []),
  ].join("\n")
}

export interface ParsedCart {
  eventName: string
  lines: { name: string; qty: number }[]
}

const HEADER = /\bbuy tickets for\s+(.+?)\s*[:.]?\s*$/i
const LINE = /^\s*(\d{1,2})\s*[x\u00d7]\s*(.+?)\s*$/i
/** The "(R300 each)" / "(free)" tail the page adds. Only that exact shape is stripped, so a ticket called "VIP (front row)" keeps its name. */
const PRICE_TAIL = /\s*\((?:free|[^()]*\beach)\)\s*$/i

/** Reads a cart message back. Returns null for anything that isn't one (including the older one-line "I'd like tickets for X"). */
export function parseTicketMessage(text: string): ParsedCart | null {
  const rows = text.split(/\r?\n/).map((r) => r.trim()).filter(Boolean)
  let eventName = ""
  const lines: { name: string; qty: number }[] = []
  for (const row of rows) {
    if (!eventName) {
      const h = HEADER.exec(row)
      if (h) eventName = h[1].trim()
      continue
    }
    const m = LINE.exec(row)
    if (!m) continue
    const qty = Number(m[1])
    const name = m[2].replace(PRICE_TAIL, "").trim()
    if (qty < 1 || !name) continue
    const same = lines.find((l) => l.name.toLowerCase() === name.toLowerCase())
    if (same) same.qty += qty
    else lines.push({ name, qty })
  }
  return eventName && lines.length > 0 ? { eventName, lines } : null
}

/** For matching names typed on a page against the shop's own: case, spacing and punctuation don't matter. */
export const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** Fast check used by the intent router before any AI call: "buy tickets for ..." followed by at least one "N x ..." line. */
export const TICKET_CART_HINT = /\bbuy tickets for\b[\s\S]*\n\s*\d{1,2}\s*[x\u00d7]\s*\S/i
