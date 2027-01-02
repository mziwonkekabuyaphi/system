// app/admin/lounge/lounge-shisha-actions.ts
"use server"

/** "Add shisha" on an occupied pod. Needs both lounge.operate and shisha.operate. */

import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { loadShishaSnapshot } from "../shisha/shisha-data"
import { startForPod } from "../shisha/shisha-counter-core"
import { fail, scopedAccepted, UUID_RE, type LoungeActionResult } from "./lounge-scope"

export type PodShishaChoices = {
  devices: Array<{ id: string; code: string }>
  flavours: Array<{ id: string; name: string; price: number }>
}

async function shishaScope() {
  const s = await scopedAccepted("lounge.operate")
  if (!s.ok) return s
  const allowed = await requireTenantPermission("shisha.operate")
  if (!allowed.ok) return fail("You don't have permission to start shisha.")
  return s
}

export async function loadPodShishaChoices(): Promise<{ ok: true; choices: PodShishaChoices } | { ok: false; error: string }> {
  const s = await shishaScope()
  if (!s.ok) return s
  try {
    const snap = await loadShishaSnapshot(s.supabase, s.tenantId)
    const busy = new Set(snap.sessions.map((x) => x.deviceId))
    return {
      ok: true,
      choices: {
        devices: snap.devices.filter((d) => d.status !== "maintenance" && !busy.has(d.id)).map((d) => ({ id: d.id, code: d.deviceCode })),
        flavours: snap.flavours.filter((f) => f.isAvailable).map((f) => ({ id: f.id, name: f.name, price: f.currentPrice })),
      },
    }
  } catch (err) {
    console.error("[lounge] loadPodShishaChoices failed", { tenantId: s.tenantId, error: err })
    return fail("Couldn't load hookahs and flavours.")
  }
}

export async function addShishaToPod(input: { sessionId: string; deviceId: string; productId: string; paymentMethod?: string | null }): Promise<LoungeActionResult> {
  const s = await shishaScope()
  if (!s.ok) return s
  if (![input?.sessionId, input?.deviceId, input?.productId].every((v) => UUID_RE.test(v ?? ""))) return fail("Pick a hookah and a flavour.")

  const { data: session } = await s.supabase
    .from("lounge_sessions")
    .select("id, status, lounge_members(customer_id, tenant_customers(phone))")
    .eq("tenant_id", s.tenantId)
    .eq("id", input.sessionId)
    .maybeSingle()
  const row = session as unknown as { status: string; lounge_members: { customer_id: string | null; tenant_customers: { phone: string | null } | null } | null } | null
  if (!row || row.status !== "active") return fail("That pod session has ended.")

  const result = await startForPod(
    s,
    {
      deviceId: input.deviceId,
      productId: input.productId,
      paymentMethod: input.paymentMethod || null,
      customerPhone: row.lounge_members?.tenant_customers?.phone ?? undefined,
      customerIdOverride: row.lounge_members?.customer_id ?? null,
    },
    input.sessionId,
  )
  return result.ok ? { ok: true } : result
}
