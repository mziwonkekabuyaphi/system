// lib/scanner/device.ts
//
// Server-only: which phones may use a shop's gate scanner. Codes and tokens work like the clock-in
// tablets (lib/clock/device.ts); the tables and cookie are separate.

import type { getSupabaseServerClient } from "@/lib/supabase/admin"
import { hashToken } from "@/lib/clock/device"
import { licenceRequiresPairing } from "@/lib/services/event-licence"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export const scannerCookieName = (tenantId: string) => `scandev_${tenantId}`

/** How long an answer is reused, so most scans cost no extra database trip. A removed phone keeps working this long. */
const TTL_MS = 15_000
const cache = new Map<string, number>() // key -> expires at. Only "allowed" answers are kept.

/** The database doesn't have the migration yet. */
const notMigrated = (code?: string) => ["42703", "42P01", "PGRST204", "PGRST205"].includes(code ?? "")

/** May this browser use the scanner? Throws if the database can't be asked (never lets a stranger in by accident). */
export async function scannerDeviceAllowed(db: ServerClient, tenantId: string, token: string | undefined): Promise<boolean> {
  const tokenHash = token && token.length >= 20 && token.length <= 100 ? hashToken(token) : ""
  const key = `${tenantId}:${tokenHash}`
  if ((cache.get(key) ?? 0) > Date.now()) return true

  const remember = () => {
    if (cache.size > 500) cache.clear()
    cache.set(key, Date.now() + TTL_MS)
    return true
  }

  const rule = await db
    .from("tenant_event_scanner_settings")
    .select("require_paired_device")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (rule.error && !notMigrated(rule.error.code)) throw new Error(rule.error.message)
  // A licence counts gate devices, so a licensed shop's phones must always be paired.
  if (rule.data?.require_paired_device !== true && !(await licenceRequiresPairing(db, tenantId))) return remember()
  if (!tokenHash) return false

  const { data, error } = await db
    .from("scanner_devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("tenant_id", tenantId)
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ? remember() : false
}
