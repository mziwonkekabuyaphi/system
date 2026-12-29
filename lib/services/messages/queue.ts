// lib/services/messages/queue.ts
/**
 * Customer-facing copy for the walk-in queue flow.
 * ---------------------------------------------------
 * Split out of queue.ts so message copy can be edited without touching
 * queue logic — same convention as messages/booking.ts and
 * messages/registration.ts. queue.ts imports everything it needs from
 * here; nothing in this file talks to Supabase or holds any state.
 *
 * ADDED: planLimitReachedMessage(), for queue.ts's new
 * PLAN_VISIT_LIMIT_REACHED case (thrown by assertWithinVisitLimit() in
 * lib/services/plans.ts, now enforced in joinQueue() the same way
 * createBooking() already enforces it) — same copy as
 * messages/booking.ts's planLimitReachedMessage(), kept as two separate
 * exports rather than a shared one since these files intentionally don't
 * import from each other. Only ever reachable on Free — see that
 * function's comment in messages/booking.ts for why.
 */

import type { CatalogService } from "@/lib/services/shared/services-catalog"

/** `maxServices` > 1 = the shop lets a customer pick several per queue ticket
 *  (queue_settings.max_services_per_queue_entry). Default 1 = unchanged copy. */
export function servicesListMessage(services: CatalogService[], maxServices: number = 1): string {
  const lines = services.map((s, i) => `${i + 1}. *${s.name}* — R${s.price} (${s.durationMinutes} min)`)
  const ask =
    maxServices > 1
      ? `Reply with a number to join the queue, or up to ${maxServices} numbers together (e.g. *1,3*) to combine them.`
      : "Reply with a number to join the queue."
  return `What are you here for? 🚶\n\n${lines.join("\n")}\n\n${ask}`
}

export function noServicesMessage(): string {
  return "We don't have any services set up right now — please check back shortly, or reply *support* for help."
}

export function invalidSelectionMessage(max: number): string {
  return `Please reply with a number between 1 and ${max}.`
}

export function joinedQueueMessage(service: CatalogService, position: number, etaMinutes: number, showWait = true): string {
  const etaLine = position === 1 ? "You're next!" : showWait ? `Estimated wait: about ${etaMinutes} min` : ""
  return (
    `You're in the queue for *${service.name}* 🚶\n\n` +
    `*Position:* ${position}\n` +
    (etaLine ? `${etaLine}\n\n` : "\n") +
    `We'll message you the moment we're ready for you. Reply *menu* any time to see other options.`
  )
}

export function queueErrorMessage(): string {
  return "Sorry, something went wrong joining the queue. Please try again, or reply *support* for help."
}

export function planLimitReachedMessage(): string {
  return "Sorry, this shop has reached its queue limit for this month. Please try again next month, or contact them directly."
}
