// lib/site/ticket-cart.ts
//
// The ticket cart on an Events landing page. A visitor picks ticket types and quantities for one event; the page turns that
// into a WhatsApp message, and the WhatsApp bot (lib/services/event-tickets.ts) reads the same message back.
// Building and reading live in this ONE file so the two can never drift apart:
//
//   Hi, I'd like to buy tickets for Friday Night:
//   2 x VIP (R300 each)
//   2 x Stalls (R100 each) [Row B: 5, 6]
//   Total: R900
//
// A section with a seat map adds the chosen seats in square brackets at the end of its line.
//
// Pure functions, no React, no database: safe to import from the browser, the server and the bot.

/** Most tickets in one cart. Matches the bot's per-purchase default (MAX_PER_PURCHASE in event-tickets.ts); the bot trims further if the shop's own limit is lower. */
export const CART_MAX_TICKETS = 10

/** One seat picked on the page: the row and seat labels exactly as the seat map shows them. */
export interface CartSeat {
  row: string
  seat: string
}

export interface CartLine {
  name: string
  qty: number
  /** 0 = free. */
  price: number
  /** Reserved seating: the seats picked for this line (qty equals their number). */
  seats?: readonly CartSeat[]
}

/** [{B,5},{B,6},{C,2}] -> "Row B: 5, 6; Row C: 2". */
export function formatCartSeats(seats: readonly CartSeat[]): string {
  const byRow = new Map<string, string[]>()
  for (const s of seats) byRow.set(s.row, [...(byRow.get(s.row) ?? []), s.seat])
  return [...byRow.entries()].map(([row, list]) => `Row ${row}: ${list.join(", ")}`).join("; ")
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
    ...picked.map((l) => `${l.qty} x ${l.name} (${l.price > 0 ? `${fmt(l.price)} each` : "free"})${l.seats && l.seats.length > 0 ? ` [${formatCartSeats(l.seats)}]` : ""}`),
    ...(total > 0 ? [`Total: ${fmt(total)}`] : []),
  ].join("\n")
}

export interface ParsedCart {
  eventName: string
  lines: { name: string; qty: number; seats?: CartSeat[] }[]
}

/** The "[Row B: 5, 6]" tail. Only that exact shape is read as seats, so a ticket called "Balcony [front]" keeps its name. */
const SEAT_TAIL = /\s*\[\s*(Row\s+[^\[\]:]+:[^\[\]]+)\]\s*$/i

function parseSeats(text: string): CartSeat[] {
  const out: CartSeat[] = []
  for (const part of text.split(";")) {
    const m = /^\s*Row\s+(.+?)\s*:\s*(.+)$/i.exec(part)
    if (!m) continue
    for (const seat of m[2].split(",")) {
      const s = seat.trim()
      if (s && out.length < 50) out.push({ row: m[1].trim(), seat: s })
    }
  }
  return out
}

const HEADER = /\bbuy tickets for\s+(.+?)\s*[:.]?\s*$/i
const LINE = /^\s*(\d{1,2})\s*[x\u00d7]\s*(.+?)\s*$/i
/** The "(R300 each)" / "(free)" tail the page adds. Only that exact shape is stripped, so a ticket called "VIP (front row)" keeps its name. */
const PRICE_TAIL = /\s*\((?:free|[^()]*\beach)\)\s*$/i

/** Reads a cart message back. Returns null for anything that isn't one (including the older one-line "I'd like tickets for X"). */
export function parseTicketMessage(text: string): ParsedCart | null {
  const rows = text.split(/\r?\n/).map((r) => r.trim()).filter(Boolean)
  let eventName = ""
  const lines: { name: string; qty: number; seats?: CartSeat[] }[] = []
  for (const row of rows) {
    if (!eventName) {
      const h = HEADER.exec(row)
      if (h) eventName = h[1].trim()
      continue
    }
    const m = LINE.exec(row)
    if (!m) continue
    const qty = Number(m[1])
    const seatMatch = SEAT_TAIL.exec(m[2])
    const seats = seatMatch ? parseSeats(seatMatch[1]) : []
    const name = (seatMatch ? m[2].slice(0, seatMatch.index) : m[2]).replace(PRICE_TAIL, "").trim()
    if (qty < 1 || !name) continue
    const same = lines.find((l) => l.name.toLowerCase() === name.toLowerCase())
    if (same) {
      same.qty += qty
      if (seats.length > 0) same.seats = [...(same.seats ?? []), ...seats]
    } else lines.push({ name, qty, ...(seats.length > 0 ? { seats } : {}) })
  }
  return eventName && lines.length > 0 ? { eventName, lines } : null
}

/** For matching names typed on a page against the shop's own: case, spacing and punctuation don't matter. */
export const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** Fast check used by the intent router before any AI call: "buy tickets for ..." followed by at least one "N x ..." line. */
export const TICKET_CART_HINT = /\bbuy tickets for\b[\s\S]*\n\s*\d{1,2}\s*[x\u00d7]\s*\S/i
