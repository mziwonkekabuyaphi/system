// app/api/cron/shisha-reminders/route.ts
/**
 * Shisha "your coal is almost done" WhatsApp reminders.
 *
 * WHAT: every run, finds RUNNING shisha sessions (not paused) that have a customer phone number and are
 * within their shop's "refill warning" window of running out, and have not been reminded yet. The customer
 * gets one message with two buttons: "🔥 Coal refill" and "⏹️ End my session". Tapping Coal refill files the
 * normal refill request, so staff accept it on the Counter exactly like any other WhatsApp refill.
 *
 * WHO GETS IT: only shops that switched "Remind customers when their coal is almost done" on in
 * Settings > Shisha settings (shisha_settings.refill_reminder_enabled; off by default) and still have the
 * Shisha module on. The warning time is the shop's existing "Warn this many minutes before time runs out".
 *
 * SAFE TO RE-RUN / OVERLAP: each session is CLAIMED first (reminder_sent_at set where it was still null) and
 * only the run that wins the claim sends. A refill clears the claim (see refillSessionCore), so the next coal
 * round gets its own reminder.
 *
 * LIMITS, said plainly:
 *   - WhatsApp only allows a free-form message within 24 hours of the customer's last message to the shop.
 *     A walk-in whose number was typed in at the counter, and who never messaged the shop today, won't receive
 *     it. The attempt is recorded as reminder_status = 'failed' and not retried. Customers who ordered through
 *     WhatsApp are always inside the window. A guaranteed reminder for everyone would need an approved
 *     WhatsApp message template, which this codebase doesn't send yet.
 *   - A session that is already past its end time is skipped: "almost done" would be wrong.
 *   - A customer who already has an open request with staff (refill or close) is skipped for now.
 *
 * TRIGGER: like expire-shisha-payments, call this URL EVERY MINUTE from your external scheduler with
 * `Authorization: Bearer <CRON_SECRET>` (vercel.json only has daily jobs).
 */

import { NextResponse } from "next/server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { liveRemainingSeconds } from "@/app/admin/shisha/shisha-types"
import * as messages from "@/lib/services/messages/shisha"
import { stateService } from "@/lib/services/state"
import { SHISHA_STATE_MENU } from "@/lib/services/shisha-shared"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { sendWhatsAppButtonsMessage } from "@/lib/whatsapp/send-message"
import { normalizePhoneNumber } from "@/lib/utils/phone"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_PER_RUN = 300
const MAX_PER_SHOP = 100

interface SettingsRow {
  tenant_id: string
  refill_threshold_minutes: number | null
}

interface SessionRow {
  id: string
  customer_phone: string | null
  product_id: string | null
  remaining_time_seconds: number
  last_refill_time: string
}

async function handle(request: Request): Promise<Response> {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    console.error("[shisha-reminders] CRON_SECRET is not configured; refusing to run")
    return NextResponse.json({ error: "Not configured" }, { status: 500 })
  }
  if (request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const db = getSupabaseServerClient()
  if (!db) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })

  const { data: shops, error: shopsError } = await db
    .from("shisha_settings")
    .select("tenant_id, refill_threshold_minutes")
    .eq("refill_reminder_enabled", true)
  if (shopsError) {
    console.error("[shisha-reminders] couldn't read settings", { error: shopsError.message })
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }

  let sent = 0
  let failed = 0
  let budget = MAX_PER_RUN

  for (const shop of (shops ?? []) as SettingsRow[]) {
    if (budget <= 0) break
    const tenantId = shop.tenant_id
    try {
      if (!(await isModuleEnabled(tenantId, "shisha"))) continue
      const thresholdSeconds = (shop.refill_threshold_minutes ?? 15) * 60

      // Running sessions with a phone number that haven't been reminded yet (oldest coal first).
      const { data: sessions, error: sessionsError } = await db
        .from("shisha_sessions")
        .select("id, customer_phone, product_id, remaining_time_seconds, last_refill_time")
        .eq("tenant_id", tenantId)
        .in("status", ["active", "refill"])
        .eq("paused", false)
        .is("reminder_sent_at", null)
        .not("customer_phone", "is", null)
        .order("last_refill_time", { ascending: true })
        .limit(MAX_PER_SHOP)
      if (sessionsError) throw new Error(sessionsError.message)

      const nowMs = Date.now()
      const due = ((sessions ?? []) as SessionRow[]).filter((row) => {
        const remaining = liveRemainingSeconds(
          { paused: false, remainingSeconds: row.remaining_time_seconds, lastRefillTime: row.last_refill_time },
          nowMs,
        )
        return remaining > 0 && remaining <= thresholdSeconds
      })
      if (due.length === 0) continue

      // Anyone who already asked staff for a refill / to close is skipped for now.
      const { data: openRequests } = await db
        .from("shisha_requests")
        .select("session_id")
        .eq("tenant_id", tenantId)
        .in("request_type", ["maintenance", "end_session"])
        .in("status", ["pending", "awaiting_payment", "paid"])
        .in("session_id", due.map((d) => d.id))
      const busySessions = new Set(((openRequests ?? []) as Array<{ session_id: string | null }>).map((r) => r.session_id))

      // Refill prices, for the message.
      const productIds = [...new Set(due.map((d) => d.product_id).filter((id): id is string => Boolean(id)))]
      const products = new Map<string, { name: string; refill_price: number | null }>()
      if (productIds.length > 0) {
        const { data: productRows } = await db
          .from("shisha_products")
          .select("id, name, refill_price")
          .eq("tenant_id", tenantId)
          .in("id", productIds)
        for (const p of (productRows ?? []) as Array<{ id: string; name: string; refill_price: number | string | null }>) {
          products.set(p.id, { name: p.name, refill_price: p.refill_price === null ? null : Number(p.refill_price) })
        }
      }

      for (const row of due) {
        if (budget <= 0) break
        if (busySessions.has(row.id) || !row.customer_phone) continue

        // Claim first: only the run that flips reminder_sent_at from null sends.
        const { data: claimed, error: claimError } = await db
          .from("shisha_sessions")
          .update({ reminder_sent_at: new Date().toISOString() })
          .eq("id", row.id)
          .eq("tenant_id", tenantId)
          .eq("paused", false)
          .in("status", ["active", "refill"])
          .is("reminder_sent_at", null)
          .select("id")
        if (claimError || !claimed || claimed.length === 0) continue
        budget -= 1

        const remaining = liveRemainingSeconds(
          { paused: false, remainingSeconds: row.remaining_time_seconds, lastRefillTime: row.last_refill_time },
          Date.now(),
        )
        const product = row.product_id ? products.get(row.product_id) : undefined
        const text = messages.coalReminder(remaining / 60, product?.name ?? null, product?.refill_price ?? null)

        let status: "sent" | "failed" = "sent"
        try {
          // Put the customer in the shisha menu so a tap on "Coal refill" is read as a refill straight away.
          // Never overwrite a conversation they are already in (e.g. halfway through a booking).
          const phone = normalizePhoneNumber(row.customer_phone)
          const existing = await stateService.getState(tenantId, phone)
          if (!existing) await stateService.setState(tenantId, phone, { state: SHISHA_STATE_MENU })

          await sendWhatsAppButtonsMessage(tenantId, row.customer_phone, text, messages.COAL_REMINDER_BUTTONS)
        } catch (err) {
          status = "failed"
          console.error("[shisha-reminders] send failed", {
            tenantId,
            sessionId: row.id,
            error: err instanceof Error ? err.message : String(err),
          })
        }

        await db
          .from("shisha_sessions")
          .update({ reminder_status: status })
          .eq("id", row.id)
          .eq("tenant_id", tenantId)
        if (status === "sent") sent += 1
        else failed += 1
      }
    } catch (err) {
      // One shop's problem must not stop the others.
      console.error("[shisha-reminders] shop failed", {
        tenantId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return NextResponse.json({ sent, failed })
}

export async function GET(request: Request) {
  return handle(request)
}

export async function POST(request: Request) {
  return handle(request)
}
