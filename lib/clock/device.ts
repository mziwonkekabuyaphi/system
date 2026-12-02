// lib/clock/device.ts
//
// Server-only helpers for registered clock-in tablets.
//
// A paired tablet holds a random 256-bit token in an httpOnly cookie; the database stores only its
// SHA-256 hash, so a leaked database can't be used to impersonate a tablet and page JavaScript
// can't read the cookie. Pairing codes are one-time, short-lived and also stored hashed.

import { createHash, randomBytes, randomInt } from "node:crypto"

import type { getSupabaseServerClient } from "@/lib/supabase/admin"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export const PAIRING_CODE_TTL_MINUTES = 10
// No 0/O/1/I/L so a code read off one screen and typed on another isn't mistyped.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
export const PAIRING_CODE_LENGTH = 8

export const deviceCookieName = (tenantId: string) => `clockdev_${tenantId}`

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")
export const newDeviceToken = () => randomBytes(32).toString("base64url")

export function newPairingCode(): string {
  let c = ""
  for (let i = 0; i < PAIRING_CODE_LENGTH; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return c
}
export function normalizePairingCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "")
}
export const hashPairingCode = (tenantId: string, code: string) =>
  createHash("sha256").update(`${tenantId}:${normalizePairingCode(code)}`).digest("hex")

/** The active (not revoked) device this token belongs to, in this shop, or null. */
export async function findDevice(
  supabase: ServerClient,
  tenantId: string,
  token: string | undefined,
): Promise<{ id: string; name: string } | null> {
  if (!token || token.length < 20 || token.length > 100) return null
  const { data, error } = await supabase
    .from("clock_devices")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ? { id: data.id as string, name: data.name as string } : null
}
