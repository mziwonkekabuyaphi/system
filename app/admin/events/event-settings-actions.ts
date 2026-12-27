// app/admin/events/event-settings-actions.ts
"use server"

/**
 * Event settings: sales rules + the WhatsApp ticket image look.
 * Same guard layers as ./actions.ts: requireTenantPermission("events.manage") proves the caller for
 * THEIR shop (tenantId comes from the membership), isModuleEnabled("events") shuts everything when
 * the module is off, and every query is filtered by tenant_id (service-role client bypasses RLS).
 */

import { revalidatePath } from "next/cache"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { loadEventMessageSettings, type EventMessageSettings } from "@/lib/services/event-messages"
import { loadVvipExtras, type VvipExtraSettings } from "@/lib/services/vvip-extras"
import { loadEventExtras, type EventExtraSettings } from "@/lib/services/event-extras"
import { requireTenantPermission } from "@/lib/tenant/require-tenant-permission"
import { isModuleEnabled } from "@/lib/tenant/modules"
import { renderEventTicketPreview, renderTablePassPreview } from "@/lib/whatsapp/ticket-image"
import {
  HEX,
  boxOfficeSettingsFromRow,
  boxOfficeSettingsToRow,
  validateBoxOfficeSettings,
  salesRulesFromRow,
  salesRulesToRow,
  scannerSettingsFromRow,
  scannerSettingsToRow,
  validateScannerSettings,
  ticketSettingsFromRow,
  ticketSettingsToRow,
  validateSalesRules,
  validateTicketSettings,
  validateVvipPassSettings,
  validateVvipTableSettings,
  vvipPassSettingsFromRow,
  vvipPassSettingsToRow,
  vvipTableSettingsFromRow,
  vvipTableSettingsToRow,
  type BoxOfficeSettings,
  type EventSalesRules,
  type EventScannerSettings,
  type EventTicketSettings,
  type VvipPassSettings,
  type VvipTableSettings,
} from "@/lib/services/event-settings"

type Result<T = object> = ({ success: true } & T) | { success: false; error: string }
type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

export interface EventSettingsConfig {
  rules: EventSalesRules
  messages: EventMessageSettings
  vvipExtras: VvipExtraSettings
  eventExtras: EventExtraSettings
  /** VVIP tables on WhatsApp: do customers pick their own table? */
  tables: VvipTableSettings
  /** The QR code + branded pass a table buyer is sent. */
  pass: VvipPassSettings
  ticket: EventTicketSettings
  /** Which gate scanner the tenant uses, and how it behaves. */
  scanner: EventScannerSettings
  /** Box Office add-on on? The Box Office card only shows then. */
  boxOfficeEnabled: boolean
  /** How the till behaves after a counter sale. */
  boxOffice: BoxOfficeSettings
  /** The tenant's slug: the scanner lives at /scan/<slug>. */
  scannerSlug: string | null
  /** Brand colours the ticket falls back to, for the colour pickers. */
  brandHeader: string
  brandAccent: string
}

const DEFAULT_HEADER = "#1f2937"
const DEFAULT_ACCENT = "#f59e0b"
const GENERIC = "Something went wrong. Please try again."

async function scope(): Promise<{ ok: true; supabase: ServerClient; tenantId: string } | { ok: false; error: string }> {
  const check = await requireTenantPermission("events.manage")
  if (!check.ok) return { ok: false, error: check.error }
  const tenantId = check.member.tenantId
  const supabase = getSupabaseServerClient()
  if (!supabase) return { ok: false, error: "Supabase isn't configured." }
  if (!(await isModuleEnabled(tenantId, "events"))) return { ok: false, error: "Events isn't switched on for your business." }
  return { ok: true, supabase, tenantId }
}

export async function getEventSettings(): Promise<Result<{ config: EventSettingsConfig }>> {
  try {
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    const { supabase, tenantId } = s

    const [rulesRes, ticketRes, bookingRes, brandingRes, passRes, scannerRes, tenantRes, boxRes, boxOfficeEnabled] = await Promise.all([
      supabase.from("tenant_event_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_event_ticket_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_booking_ticket_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_branding").select("primary_color, secondary_color").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_vvip_ticket_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenant_event_scanner_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      supabase.from("tenants").select("slug").eq("id", tenantId).maybeSingle(),
      supabase.from("tenant_event_box_office_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
      isModuleEnabled(tenantId, "box_office"),
    ])
    if (rulesRes.error || ticketRes.error) return { success: false, error: GENERIC }

    // Nothing saved yet: start from the look customers already get (the booking ticket's), so the
    // preview matches what is sent today. Its on/off switch is never copied.
    const ticketRow = ticketRes.data ?? bookingRes.data ?? null
    const ticketSaved = ticketRes.data as { enabled?: boolean; send_qr?: boolean } | null
    const enabled = ticketSaved?.enabled ?? true
    const sendQr = ticketSaved?.send_qr ?? true

    const brandHeader = HEX.test(brandingRes.data?.primary_color ?? "") ? brandingRes.data!.primary_color! : DEFAULT_HEADER
    const brandAccent = HEX.test(brandingRes.data?.secondary_color ?? "") ? brandingRes.data!.secondary_color! : DEFAULT_ACCENT

    return {
      success: true,
      config: {
        rules: salesRulesFromRow(rulesRes.data),
        messages: await loadEventMessageSettings(supabase, tenantId),
        vvipExtras: await loadVvipExtras(supabase, tenantId),
        eventExtras: await loadEventExtras(supabase, tenantId),
        tables: vvipTableSettingsFromRow(rulesRes.data),
        // A database without the table pass migration yet reads as the defaults (both on).
        pass: vvipPassSettingsFromRow(passRes.error ? null : passRes.data),
        ticket: ticketSettingsFromRow(ticketRow, enabled, sendQr),
        // A database without the scanner migration yet reads as the defaults (classic scanner).
        scanner: scannerSettingsFromRow(scannerRes.error ? null : scannerRes.data),
        boxOfficeEnabled,
        // A database without the Box Office table yet reads as the defaults (ask, admit on).
        boxOffice: boxOfficeSettingsFromRow(boxRes.error ? null : boxRes.data),
        scannerSlug: typeof tenantRes.data?.slug === "string" ? tenantRes.data.slug : null,
        brandHeader,
        brandAccent,
      },
    }
  } catch (err) {
    console.error("[event-settings] load failed", err)
    return { success: false, error: GENERIC }
  }
}

/**
 * VVIP tables: should customers pick their own table on WhatsApp? Saved on the same row as the sales rules; the
 * upsert only names its own columns, so it never touches the rules (and saving the rules never touches this).
 */
export async function updateVvipTableSettings(input: VvipTableSettings): Promise<Result> {
  try {
    const invalid = validateVvipTableSettings(input ?? ({} as VvipTableSettings))
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const { error } = await s.supabase
      .from("tenant_event_settings")
      .upsert({ tenant_id: s.tenantId, ...vvipTableSettingsToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save table settings failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save table settings failed", err)
    return { success: false, error: GENERIC }
  }
}

export async function updateEventSalesRules(input: EventSalesRules): Promise<Result> {
  try {
    const invalid = validateSalesRules(input)
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const { error } = await s.supabase
      .from("tenant_event_settings")
      .upsert({ tenant_id: s.tenantId, ...salesRulesToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save rules failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save rules failed", err)
    return { success: false, error: GENERIC }
  }
}

export async function updateEventTicketSettings(input: EventTicketSettings): Promise<Result> {
  try {
    const invalid = validateTicketSettings(input)
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const { error } = await s.supabase
      .from("tenant_event_ticket_settings")
      .upsert({ tenant_id: s.tenantId, ...ticketSettingsToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save ticket failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save ticket failed", err)
    return { success: false, error: GENERIC }
  }
}

/** Renders a sample ticket from the UNSAVED form values (always draws, even with "enabled" off). */
export async function previewEventTicket(input: EventTicketSettings): Promise<Result<{ dataUri: string }>> {
  try {
    const invalid = validateTicketSettings(input)
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const png = await renderEventTicketPreview(s.tenantId, input)
    if (!png) return { success: false, error: "Could not render preview." }
    return { success: true, dataUri: `data:image/png;base64,${png.toString("base64")}` }
  } catch (err) {
    console.error("[event-settings] preview failed", err)
    return { success: false, error: GENERIC }
  }
}

/** Table pass: its own switches, texts and look (separate from the event ticket). */
export async function updateVvipPassSettings(input: VvipPassSettings): Promise<Result> {
  try {
    const invalid = validateVvipPassSettings(input)
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const { error } = await s.supabase
      .from("tenant_vvip_ticket_settings")
      .upsert({ tenant_id: s.tenantId, ...vvipPassSettingsToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save table pass failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save table pass failed", err)
    return { success: false, error: GENERIC }
  }
}

/** Renders a sample table pass from the UNSAVED form values. */
export async function previewTablePass(input: VvipPassSettings, names?: { tableName: string | null; tablesName: string | null }): Promise<Result<{ dataUri: string }>> {
  try {
    const invalid = validateVvipPassSettings({ ...input, enabled: true })
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    const png = await renderTablePassPreview(s.tenantId, input, names)
    if (!png) return { success: false, error: "Could not render preview." }
    return { success: true, dataUri: `data:image/png;base64,${png.toString("base64")}` }
  } catch (err) {
    console.error("[event-settings] table pass preview failed", err)
    return { success: false, error: GENERIC }
  }
}

/** Which gate scanner the tenant uses and how it behaves. Read by app/scan/[slug] on its next load. */
export async function updateEventScannerSettings(input: EventScannerSettings): Promise<Result> {
  try {
    const invalid = validateScannerSettings(input ?? ({} as EventScannerSettings))
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }

    const { error } = await s.supabase
      .from("tenant_event_scanner_settings")
      .upsert({ tenant_id: s.tenantId, ...scannerSettingsToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save scanner failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save scanner failed", err)
    return { success: false, error: GENERIC }
  }
}

/** Box Office: print mode and "admit at the door". Read by the till on its next load, and enforced again on every sale. */
export async function updateBoxOfficeSettings(input: BoxOfficeSettings): Promise<Result> {
  try {
    const invalid = validateBoxOfficeSettings(input ?? ({} as BoxOfficeSettings))
    if (invalid) return { success: false, error: invalid }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    if (!(await isModuleEnabled(s.tenantId, "box_office"))) return { success: false, error: "Box office isn't switched on for your business." }

    const { error } = await s.supabase
      .from("tenant_event_box_office_settings")
      .upsert({ tenant_id: s.tenantId, ...boxOfficeSettingsToRow(input), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    if (error) {
      console.error("[event-settings] save box office failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save box office failed", err)
    return { success: false, error: GENERIC }
  }
}

export async function updateEventMessageSettings(input: EventMessageSettings): Promise<Result> {
  try {
    const name = (v: string | null) => (v ?? "").trim() || null
    const reminder = name(input.reminderTemplate)
    const cancel = name(input.cancelTemplate)
    const language = (input.templateLanguage ?? "").trim() || "en"
    // Meta template names are lowercase letters, digits and underscores.
    if ([reminder, cancel].some((t) => t && !/^[a-z0-9_]{1,512}$/.test(t))) return { success: false, error: "Template names use lowercase letters, numbers and underscores only." }
    if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) return { success: false, error: "Use a language code like en or en_US." }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    const { error } = await s.supabase.from("tenant_event_settings").upsert(
      { tenant_id: s.tenantId, reminders_enabled: input.remindersEnabled === true, reminder_template: reminder, cancel_template: cancel, template_language: language, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" },
    )
    if (error) {
      console.error("[event-settings] save messages failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save messages failed", err)
    return { success: false, error: GENERIC }
  }
}

export async function updateVvipExtraSettings(input: VvipExtraSettings): Promise<Result> {
  try {
    const percent = Math.round(Number(input.depositPercent))
    const hours = Math.round(Number(input.balanceDueHours))
    if (!Number.isFinite(percent) || percent < 5 || percent > 95) return { success: false, error: "The deposit must be between 5% and 95%." }
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) return { success: false, error: "The balance deadline must be between 1 and 720 hours before the event." }
    if (input.balanceMode !== "deadline" && input.balanceMode !== "door") return { success: false, error: "Choose when the balance is due." }
    const template = (input.balanceTemplate ?? "").trim() || null
    if (template && !/^[a-z0-9_]{1,512}$/.test(template)) return { success: false, error: "Template names use lowercase letters, numbers and underscores only." }
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    const { error } = await s.supabase.from("tenant_event_settings").upsert(
      {
        tenant_id: s.tenantId,
        guest_passes_enabled: input.guestPassesEnabled === true,
        deposits_enabled: input.depositsEnabled === true,
        deposit_percent: percent,
        balance_mode: input.balanceMode,
        balance_due_hours: hours,
        forfeit_deposit: input.forfeitDeposit !== false,
        balance_reminders: input.balanceReminders !== false,
        balance_template: template,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id" },
    )
    if (error) {
      console.error("[event-settings] save vvip extras failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save vvip extras failed", err)
    return { success: false, error: GENERIC }
  }
}

export async function updateEventExtraSettings(input: EventExtraSettings): Promise<Result> {
  try {
    const s = await scope()
    if (!s.ok) return { success: false, error: s.error }
    const { error } = await s.supabase.from("tenant_event_settings").upsert(
      {
        tenant_id: s.tenantId,
        seating_enabled: input.seatingEnabled === true,
        attendee_names_enabled: input.attendeeNamesEnabled === true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id" },
    )
    if (error) {
      console.error("[event-settings] save event extras failed", error.message)
      return { success: false, error: GENERIC }
    }
    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    console.error("[event-settings] save event extras failed", err)
    return { success: false, error: GENERIC }
  }
}
