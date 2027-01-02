// Stand-ins for the Inbox and Customers server actions. Nothing is sent: it all stays in this browser tab.
import type { AdminCustomer } from "../../../admin/actions"
import type { AdminConversationSummary, AdminInboxStats, AdminMessage } from "../../../admin/types"

export type { AdminCustomer }
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
type Chat = { id: string; phone: string; name: string; aiState: AdminConversationSummary["aiState"]; messages: AdminMessage[] }

export function chat(n: number, name: string, aiState: Chat["aiState"], lines: [AdminMessage["direction"], string, number][]): Chat {
  return {
    id: `c-${n}`,
    phone: `+27 00 000 00${20 + n}`,
    name,
    aiState,
    messages: lines.map(([direction, text, min], i) => ({ id: `m-${n}-${i}`, direction, text, createdAt: ago(min) })),
  }
}

const seedChats = () => [
  chat(1, "Zinhle D.", "handoff", [
    ["incoming", "Hi, can I bring my daughter for a gel set too?", 9],
    ["outgoing", "Let me get someone from the shop to help with that.", 8],
    ["incoming", "Thanks!", 3],
  ]),
  chat(2, "Mzonke B.", "active", [
    ["incoming", "Is Saturday at 10:30 open?", 52],
    ["outgoing", "Yes, 10:30 is open. Shall I book it for you?", 51],
    ["incoming", "Saturday at 10:30 works", 50],
  ]),
  chat(3, "Mr Dlamini", "active", [
    ["incoming", "Do you do school cuts?", 300],
    ["outgoing", "We do. A kids cut is R90.", 299],
  ]),
  chat(4, "Lerato M.", "resolved", [
    ["incoming", "Thank you, loved the cut", 2900],
    ["outgoing", "Great to hear. See you next time!", 2890],
  ]),
]
const seedCustomers = (): AdminCustomer[] =>
  seed().map((c, i) => ({
    id: c.id, name: c.name, phone: c.phone, email: i === 1 ? "mzonke@example.com" : null,
    bookingCount: 4 - i, queueCount: i, latestBookingAt: ago((i + 1) * 1440),
  }))

let seed = seedChats
let chats = seed()
let customers = seedCustomers()
export const resetDemoInbox = () => {
  chats = seed()
  customers = seedCustomers()
}
/** Lets another demo (Shisha) bring its own conversations. Call with nothing to restore these. */
export const setDemoInboxSeed = (next: () => Chat[] = seedChats) => {
  seed = next
  resetDemoInbox()
}

export const getDemoConversations = (): AdminConversationSummary[] =>
  chats.map((c) => {
    const last = c.messages[c.messages.length - 1]
    return {
      id: c.id, phone: c.phone, customerName: c.name, aiState: c.aiState, messageCount: c.messages.length,
      lastMessagePreview: last?.text ?? null, lastMessageAt: last?.createdAt ?? null,
    }
  })

export function getDemoInboxStats(): AdminInboxStats {
  return {
    totalConversations: chats.length,
    aiActiveCount: chats.filter((c) => c.aiState === "active").length,
    needsHumanCount: chats.filter((c) => c.aiState === "handoff").length,
    volumeByDay: Array.from({ length: 7 }, (_, i) => ({
      date: ago((6 - i) * 1440).slice(0, 10),
      incoming: [6, 9, 4, 11, 8, 13, 7][i],
      outgoing: [5, 10, 4, 12, 7, 14, 6][i],
    })),
    topCustomers: getDemoConversations().map((c) => ({ name: c.customerName!, phone: c.phone, messageCount: c.messageCount })),
  }
}

const done = { success: true as const, error: "" }
export const getConversationThread = async (id: string) => ({ ...done, messages: chats.find((c) => c.id === id)?.messages ?? [] })
export async function sendAgentMessage(id: string, _phone: string, body: string) {
  chats = chats.map((c) =>
    c.id === id ? { ...c, messages: [...c.messages, { id: `sent-${Date.now()}`, direction: "outgoing" as const, text: body, createdAt: ago(0) }] } : c,
  )
  return done
}
export async function setConversationAiState(phone: string, action: "pause" | "resume" | "resolve") {
  const aiState = action === "pause" ? ("paused" as const) : action === "resume" ? ("active" as const) : ("resolved" as const)
  chats = chats.map((c) => (c.phone === phone ? { ...c, aiState } : c))
  return done
}

const ok = { ok: true as const, error: "" }
export const loadCustomers = async () => ({ ...ok, customers })
export async function deleteCustomer(id: string) {
  customers = customers.filter((c) => c.id !== id)
  return ok
}
export async function updateCustomerEmail(id: string, email: string) {
  customers = customers.map((c) => (c.id === id ? { ...c, email: email.trim() || null } : c))
  return ok
}
