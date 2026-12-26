// lib/services/event-messages.ts
// Event reminders and cancellation notices. event_messages has one row per (event, kind, phone):
// a row is CLAIMED before sending, so overlapping runs and retries never message someone twice.
// "sent" means WhatsApp accepted the message; delivery can still fail afterwards.

import type { SupabaseClient } from "@supabase/supabase-js"

import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage } from "@/lib/whatsapp/send-message"

export type EventMessageKind = "reminder" | "cancelled" | "balance_due" | "table_released"

export interface EventMessageSettings {
  remindersEnabled: boolean
  reminderTemplate: string | null
  cancelTemplate: string | null
  templateLanguage: string
}

export async function loadEventMessageSettings(supabase: SupabaseClient, tenantId: string): Promise<EventMessageSettings> {
  const { data, error } = await supabase
    .from("tenant_event_settings")
    .select("reminders_enabled, reminder_template, cancel_template, template_language")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (error) throw new Error(`Failed to read event message settings: ${error.message}`)
  return {
    remindersEnabled: data?.reminders_enabled === true,
    reminderTemplate: data?.reminder_template || null,
    cancelTemplate: data?.cancel_template || null,
    templateLanguage: data?.template_language || "en",
  }
}

/** Everyone holding an unused ticket or a confirmed table for the event, once per phone number. */
export async function eventRecipients(supabase: SupabaseClient, tenantId: string, eventId: string): Promise<string[]> {
  const phones: string[] = []
  const customerIds = new Set<string>()
  const PAGE = 1000

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("event_tickets")
      .select("customer_id, customer_phone")
      .eq("tenant_id", tenantId)
      .eq("event_id", eventId)
      .eq("status", "issued")
      .order("id")
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`Failed to read ticket holders: ${error.message}`)
    for (const t of data ?? []) {
      if (t.customer_phone) phones.push(t.customer_phone)
      else if (t.customer_id) customerIds.add(t.customer_id)
    }
    if (!data || data.length < PAGE) break
  }

  const { data: packages, error: pkgError } = await supabase.from("vvip_packages").select("id").eq("tenant_id", tenantId).eq("event_id", eventId)
  if (pkgError) throw new Error(`Failed to read packages: ${pkgError.message}`)
  if (packages && packages.length > 0) {
    const { data, error } = await supabase
      .from("vvip_bookings")
      .select("customer_id")
      .eq("tenant_id", tenantId)
      .in("package_id", packages.map((p) => p.id))
      .eq("status", "confirmed")
    if (error) throw new Error(`Failed to read table bookings: ${error.message}`)
    for (const b of data ?? []) if (b.customer_id) customerIds.add(b.customer_id)
  }

  const ids = [...customerIds]
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("tenant_customers").select("phone").eq("tenant_id", tenantId).in("id", ids.slice(i, i + 200))
    if (error) throw new Error(`Failed to read customers: ${error.message}`)
    for (const c of data ?? []) if (c.phone) phones.push(c.phone)
  }

  const unique = new Map(phones.map((p) => [p.replace(/\D/g, ""), p]))
  unique.delete("")
  return [...unique.keys()]
}

/** Records who is to be told, without sending. Existing rows are left alone. */
export async function queueEventMessages(
  supabase: SupabaseClient,
  tenantId: string,
  eventId: string,
  kind: EventMessageKind,
  phones: string[],
): Promise<void> {
  for (let i = 0; i < phones.length; i += 500) {
    const { error } = await supabase.from("event_messages").upsert(
      phones.slice(i, i + 500).map((phone) => ({ tenant_id: tenantId, event_id: eventId, kind, phone })),
      { onConflict: "event_id,kind,phone", ignoreDuplicates: true },
    )
    if (error) throw new Error(`Failed to queue messages: ${error.message}`)
  }
}

/** Sends queued messages until done or out of time. A failed send is left as 'failed' and not retried. */
export async function sendQueuedEventMessages(args: {
  supabase: SupabaseClient
  tenantId: string
  eventId: string
  kind: EventMessageKind
  /** One text for everyone, or a function when each person gets their own figures (looked up by the phone number as queued). */
  text: string | ((phone: string) => string)
  template: string | null
  language: string
  params: string[] | ((phone: string) => string[])
  deadline: number
}): Promise<{ sent: number; failed: number; remaining: number }> {
  const { supabase, tenantId, eventId, kind } = args
  const { data, error } = await supabase
    .from("event_messages")
    .select("id, phone")
    .eq("tenant_id", tenantId)
    .eq("event_id", eventId)
    .eq("kind", kind)
    .eq("status", "pending")
    .limit(500)
  if (error) throw new Error(`Failed to read queued messages: ${error.message}`)

  let sent = 0
  let failed = 0
  for (const row of data ?? []) {
    if (Date.now() > args.deadline) break
    const { data: claimed } = await supabase
      .from("event_messages")
      .update({ status: "sending", updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", "pending")
      .select("id")
    if (!claimed || claimed.length === 0) continue

    let status: "sent" | "failed" = "sent"
    try {
      // Template parameters can't hold line breaks or be empty.
      const params = (typeof args.params === "function" ? args.params(row.phone) : args.params).map((p) => p.replace(/\s+/g, " ").trim() || "-")
      const text = typeof args.text === "function" ? args.text(row.phone) : args.text
      if (args.template) await sendWhatsAppTemplateMessage(tenantId, row.phone, args.template, args.language, params)
      else await sendWhatsAppTextMessage(tenantId, row.phone, text)
      sent++
    } catch (err) {
      status = "failed"
      failed++
      console.warn("[event-messages] not sent", { tenantId, eventId, kind, error: err instanceof Error ? err.message : String(err) })
    }
    await supabase.from("event_messages").update({ status, updated_at: new Date().toISOString() }).eq("id", row.id)
  }

  const { count } = await supabase
    .from("event_messages")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .eq("kind", kind)
    .eq("status", "pending")
  return { sent, failed, remaining: count ?? 0 }
}

export function eventWhen(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso))
}
