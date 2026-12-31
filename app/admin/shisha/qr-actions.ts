// app/admin/shisha/qr-actions.ts
//
// "Pay by QR" at the counter. It files the order as a request that is already waiting for payment and makes a
// checkout with the shop's own card provider, using the same code as the WhatsApp payment link. So the signed
// webhook (lib/payments/settle.ts) is what marks it paid, and money paid after a cancel is refunded.
"use server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { MODULE_KEYS, isTenantModuleEnabled } from "@/lib/services/plans"
import { getCardOption } from "@/lib/payments/card"
import { cancelShishaPayment, startShishaCardCheckout } from "@/lib/payments/shisha-checkout"
import { quoteFlavourPrice } from "@/lib/services/shisha-happy-hour"
import { SHISHA_LIVE_STATUSES } from "./shisha-types"

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

async function scoped() {
  const check = await requireTenantPermission("shisha.operate")
  if (!check.ok) return fail(check.error)
  const supabase = getSupabaseServerClient()
  if (!supabase) return fail("Supabase isn't configured.")
  const tenantId = check.member.tenantId
  if (!(await isTenantModuleEnabled(supabase, tenantId, MODULE_KEYS.shisha, { defaultOn: false, requirePlan: false }))) {
    return fail("Shisha isn't switched on for your business.")
  }
  return { ok: true as const, supabase, tenantId }
}

export type CounterQr =
  | { ok: true; requestId: string; url: string; amount: number; testMode: boolean }
  | { ok: false; error: string }

export async function startCounterQr(input: {
  productId: string
  deviceId: string
  locationId: string
  customerPhone: string
}): Promise<CounterQr> {
  const s = await scoped()
  if (!s.ok) return s
  const { supabase, tenantId } = s

  const { data: setting } = await supabase
    .from("shisha_settings")
    .select("online_payment_enabled")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  const option = await getCardOption(supabase, tenantId).catch(() => null)
  if (!(setting as { online_payment_enabled?: boolean } | null)?.online_payment_enabled || !option) {
    return fail("Turn on online payment and connect your card provider first.")
  }

  // Don't take money for a hookah that is already in use.
  const { data: live, error: liveError } = await supabase
    .from("shisha_sessions")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("device_id", input.deviceId)
    .in("status", [...SHISHA_LIVE_STATUSES])
    .limit(1)
  if (liveError) return fail(liveError.message)
  if (live?.length) return fail("That hookah already has a live session.")

  const { data: productData } = await supabase
    .from("shisha_products")
    .select("id, name, price, is_available")
    .eq("id", input.productId)
    .eq("tenant_id", tenantId)
    .is("archived_at", null)
    .maybeSingle()
  const product = productData as { id: string; name: string; price: number | string; is_available: boolean } | null
  if (!product?.is_available) return fail("That flavour isn't available.")

  const amount = (await quoteFlavourPrice(supabase, tenantId, product.id, Number(product.price))).price
  if (!(amount >= option.minAmount)) return fail(`Card payments start at R${option.minAmount}.`)

  let stationName: string | null = null
  if (input.locationId) {
    const { data } = await supabase
      .from("shisha_locations")
      .select("name")
      .eq("id", input.locationId)
      .eq("tenant_id", tenantId)
      .maybeSingle()
    stationName = (data as { name: string } | null)?.name ?? null
  }

  const phone = String(input.customerPhone ?? "").replace(/\s+/g, "").slice(0, 20)
  let customerId: string | null = null
  if (phone) {
    const { data } = await supabase.from("tenant_customers").select("id").eq("tenant_id", tenantId).eq("phone", phone).maybeSingle()
    customerId = (data as { id: string } | null)?.id ?? null
  }

  const { data: created, error: createError } = await supabase
    .from("shisha_requests")
    .insert({
      tenant_id: tenantId,
      request_type: "order_session",
      status: "awaiting_payment",
      customer_id: customerId,
      customer_phone: phone || null,
      location_name: stationName,
      flavour_name: product.name,
      amount,
      request_data: { source: "counter_qr" },
    })
    .select("id")
    .single()
  if (createError || !created) return fail("Couldn't start the payment. Please try again.")
  const requestId = (created as { id: string }).id

  const checkout = await startShishaCardCheckout({ supabase, tenantId, requestId, customerId, amount, flavourName: product.name })
  if (!checkout.ok) {
    await supabase.from("shisha_requests").update({ status: "rejected" }).eq("id", requestId).eq("tenant_id", tenantId)
    return fail(checkout.message)
  }
  return { ok: true, requestId, url: checkout.url, amount, testMode: checkout.mode === "test" }
}

/** The request's status: "paid" once the provider's webhook has confirmed the money. */
export async function counterQrStatus(requestId: string): Promise<string | null> {
  const s = await scoped()
  if (!s.ok) return null
  const { data } = await s.supabase
    .from("shisha_requests")
    .select("status")
    .eq("id", requestId)
    .eq("tenant_id", s.tenantId)
    .maybeSingle()
  return (data as { status: string } | null)?.status ?? null
}

export async function cancelCounterQr(requestId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await scoped()
  if (!s.ok) return s
  const { data, error } = await s.supabase
    .from("shisha_requests")
    .update({ status: "rejected", responded_at: new Date().toISOString(), rejection_reason: "QR cancelled at the counter" })
    .eq("id", requestId)
    .eq("tenant_id", s.tenantId)
    .eq("status", "awaiting_payment")
    .select("id")
  if (error) return fail(error.message)
  if (!data?.length) return fail("This was already paid or closed. Check the requests list.")
  await cancelShishaPayment(s.supabase, s.tenantId, requestId)
  return { ok: true }
}
