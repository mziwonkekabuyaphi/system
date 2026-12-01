// lib/whatsapp/name-gate.ts
/**
 * Name gate for Book Now / Join Queue.
 * ------------------------------------------------------------------
 * A customer must give their name BEFORE a booking or queue ticket is
 * created. reply.ts already creates a phone-only tenant_customers row on
 * every inbound message (ensureCustomer), so "registered" here just means
 * tenant_customers.full_name is set (checkRegistrationGate()).
 *
 * Flow:
 *   1. withNameGate() wraps the booking/queue entry handlers in
 *      action-router.ts. Name on file -> the real handler runs untouched.
 *      If the shop switched off require_customer_name for that entry (booking_settings for book,
 *      queue_settings for queue), the handler runs untouched too.
 *   2. No name -> we ask for it and park the customer in NAME_STATE,
 *      remembering what they wanted: the typed text ("book me a haircut
 *      tomorrow 5pm") or just "book" / "queue" for a menu tap.
 *   3. nameStateService saves the name, then REPLAYS the request:
 *      the original typed text goes back through bookingService.handleBooking()
 *      (so the AI shortcut still skips ahead), a menu tap starts the flow.
 *
 * Deliberately independent of lib/services/registration.ts (its
 * handleState signature doesn't match StatefulService and its resume
 * can't replay WhatsApp list replies).
 */

import type { ActionResult } from "@/lib/types/action"
import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ConversationState } from "@/lib/services/state"
import type { RoutedIntent } from "@/lib/whatsapp/intent-router"
import type { IntentService, StatefulService } from "@/lib/whatsapp/action-router"
import { bookingService } from "@/lib/services/booking"
import { queueService } from "@/lib/services/queue"
import { checkRegistrationGate, continueRegistration } from "@/lib/services/tenant-customer"
import { readRequireCustomerName } from "@/lib/services/customer-name-setting"
import { ASK_NAME, NAME_STATE } from "@/lib/whatsapp/name-gate-copy"

export { NAME_STATE }

type GatedEntry = "book" | "queue"
type Handler = IntentService["handle"]

interface NameStateData {
  entry?: GatedEntry
  /** The customer's own typed request, replayed once the name is saved. */
  originalText?: string
  /** Set when createBooking() refused for a missing name at the confirm step: the booking state to resume. */
  resumeConfirm?: ConversationState
}

const NEEDS_TYPING = "Please *type* your name as a message. Tapping a button won't work here.\n\n"
const SAVE_FAILED = "Sorry, I couldn't save that. Please type your name again."

const ENTRY_RUNNERS: Record<GatedEntry, (tenantId: string, phone: string) => Promise<ActionResult>> = {
  book: (tenantId, phone) => bookingService.startBookingFlow(tenantId, undefined, phone),
  queue: (tenantId, phone) => queueService.startQueueFlow(tenantId, phone),
}

function typedText(message: IncomingMessage): string {
  return message.interactiveId ? "" : (message.text ?? message.contentSummary ?? "").trim()
}

/** Wraps a booking/queue entry handler: no name on file -> ask for it first. */
export function withNameGate(entry: GatedEntry, handler: Handler): Handler {
  return async (tenantId, intent, message) => {
    // Booking Rules / Queue rules > "Ask customers for their name": off = no name needed for that entry.
    if (!(await readRequireCustomerName(tenantId, entry))) return handler(tenantId, intent, message)

    const gate = await checkRegistrationGate(tenantId, message.from)
    if (gate.allowed) return handler(tenantId, intent, message)

    const originalText = typedText(message)
    const data: NameStateData = { entry, ...(originalText ? { originalText } : {}) }
    return { reply: ASK_NAME, buttons: [], nextState: { state: NAME_STATE, data } }
  }
}

/** Same gate for the one place the router starts the queue directly (queue-only shops). */
export async function nameGateOrNull(
  tenantId: string,
  entry: GatedEntry,
  message: IncomingMessage,
): Promise<ActionResult | null> {
  if (!(await readRequireCustomerName(tenantId, entry))) return null
  const gate = await checkRegistrationGate(tenantId, message.from)
  if (gate.allowed) return null
  const originalText = typedText(message)
  const data: NameStateData = { entry, ...(originalText ? { originalText } : {}) }
  return { reply: ASK_NAME, buttons: [], nextState: { state: NAME_STATE, data } }
}

export const nameStateService: StatefulService = {
  async handleState(tenantId, state, message) {
    if (state.state !== NAME_STATE) return null

    // A button/list tap, image or voice note is not a name.
    if (message.type !== "text" || message.interactiveId) {
      return { reply: NEEDS_TYPING + ASK_NAME, buttons: [], nextState: state }
    }

    const name = (message.text ?? message.contentSummary ?? "").trim()
    if (!name) return { reply: ASK_NAME, buttons: [], nextState: state }

    try {
      // The tenant_customers row already exists (reply.ts ensureCustomer).
      await continueRegistration(tenantId, message.from, "name", name)
    } catch (error) {
      const msg = error instanceof Error ? error.message : ""
      // assertPlausibleName()'s message is written for customers; anything else is a DB/internal error.
      if (msg.includes("look like a name")) return { reply: msg, buttons: [], nextState: state }
      console.error("[name-gate] Failed to save customer name", { tenantId, error })
      return { reply: SAVE_FAILED, buttons: [], nextState: state }
    }

    const data = (state.data ?? {}) as NameStateData
    const entry: GatedEntry = data.entry ?? "book"

    // 1) createBooking() refused at the confirm step: the customer already said "yes", so book it now.
    let started: ActionResult | null = data.resumeConfirm
      ? await bookingService.handleState(tenantId, data.resumeConfirm, {
          ...message,
          text: "yes",
          contentSummary: "yes",
          interactiveId: undefined,
        })
      : null

    // 2) A typed request: replay the sentence so the smart-booking shortcut still runs.
    if (!started && data.originalText && entry === "book") {
      const intent: RoutedIntent = { intent: "booking", confidence: 1, reasoning: "Replayed after name capture" }
      started = await bookingService.handleBooking(tenantId, intent, {
        ...message,
        text: data.originalText,
        contentSummary: data.originalText,
        interactiveId: undefined,
      })
    }

    // 3) A menu tap (or anything else): start the flow from the top.
    if (!started) started = await ENTRY_RUNNERS[entry](tenantId, message.from)

    return { ...started, reply: `Thanks, ${name}! 🙏\n\n${started.reply}` }
  },
}
