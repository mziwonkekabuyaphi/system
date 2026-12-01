// lib/services/messages/location.ts
/**
 * Customer-facing copy for the "Which location?" step (lib/services/shared/location-pick.ts), used by both the
 * booking flow and the walk-in queue flow. Same convention as the other messages files: wording lives here, the
 * services only own state and data. WhatsApp formatting (*bold*).
 */

/** Body of the location list. */
export function locationChooseBody(kind: "booking" | "queue"): string {
  return kind === "queue"
    ? "Which location would you like to join the queue at? 📍"
    : "Which location would you like to book at? 📍"
}

/** "📍 *Soweto*", shown at the top of later screens so the customer always knows which branch it is for. */
export function locationLine(name: string): string {
  return `📍 *${name}*`
}

/** The customer typed something instead of tapping, or tapped an old list. */
export function locationPickAgainMessage(): string {
  return "Please pick a location from the list above (tap the button under it), or reply *menu* to start over."
}

/** The chosen location was switched off or removed while the customer was choosing. */
export function locationUnavailableMessage(): string {
  return "Sorry, that location isn't available right now. Please reply *menu* to start again."
}
