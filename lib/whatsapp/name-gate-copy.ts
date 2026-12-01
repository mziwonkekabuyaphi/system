// lib/whatsapp/name-gate-copy.ts
/**
 * Constants + copy shared by name-gate.ts and services/booking.ts. Kept in a
 * file with NO imports so booking.ts can use them without a circular import
 * (name-gate.ts imports booking.ts).
 */

export const NAME_STATE = "registration_awaiting_full_name"

export const ASK_NAME = "Before we continue, what's your name? ✍️\n\nPlease type your full name, e.g. *Thabo Mokoena*."
