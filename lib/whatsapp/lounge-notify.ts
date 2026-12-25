// lib/whatsapp/lounge-notify.ts
//
// One way to message someone from the Lounge, whatever the 24-hour rule says:
//   - they messaged this number in the last ~23.5 hours  -> free-form text (the wording the shop wrote);
//   - otherwise                                           -> the shop's APPROVED template, if there is one.
// If neither is possible nothing is sent and the result says why, so the screen can show it instead of a silent miss.
// Never throws. Server-only.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage } from "@/lib/whatsapp/send-message"

export type LoungeSendResult = { status: "sent" | "failed" | "skipped"; mode: "session" | "template" | "none"; detail: string }

const WINDOW_MS = 23.5 * 60 * 60 * 1000

const usedPlaceholders = (body: string): number[] =>
  [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b)

/** Meta rejects newlines, tabs and long runs of spaces inside a template parameter, and empty ones. */
const cleanParam = (v: string): string => v.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim() || "-"

export async function businessName(tenantId: string): Promise<string> {
  const supabase = getSupabaseServerClient()
  if (!supabase) return "us"
  const [branding, tenant] = await Promise.all([
    supabase.from("tenant_branding").select("display_name").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
  ])
  return (branding.data as { display_name?: string | null } | null)?.display_name?.trim() || (tenant.data as { name?: string | null } | null)?.name?.trim() || "us"
}

export async function sendLoungeNotice(input: {
  tenantId: string
  phone: string
  templateKey: string
  /** Values by variable name, e.g. { member_name: "Thabo", minutes: "10" }. */
  values: Record<string, string>
  /** Used inside the 24-hour window. */
  text: string
  /** Templates to a customer need their opt-in; a message to the owner's own number does not. */
  requireOptIn: boolean
}): Promise<LoungeSendResult> {
  const supabase = getSupabaseServerClient()
  if (!supabase) return { status: "failed", mode: "none", detail: "Supabase isn't configured" }
  const digits = input.phone.replace(/\D/g, "")
  if (digits.length < 9) return { status: "skipped", mode: "none", detail: "no usable phone number" }
  const last9 = digits.slice(-9)

  try {
    const { data: lastInbound } = await supabase
      .from("messages")
      .select("created_at")
      .eq("tenant_id", input.tenantId)
      .eq("direction", "incoming")
      .ilike("sender_phone", `%${last9}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    const inWindow = !!lastInbound && Date.now() - new Date((lastInbound as { created_at: string }).created_at).getTime() < WINDOW_MS

    if (inWindow) {
      await sendWhatsAppTextMessage(input.tenantId, input.phone, input.text)
      return { status: "sent", mode: "session", detail: "free-form message" }
    }

    if (input.requireOptIn) {
      const { data: optin } = await supabase.from("whatsapp_optins").select("id").eq("tenant_id", input.tenantId).eq("phone_key", last9).maybeSingle()
      let optedIn = !!optin
      if (!optedIn) {
        const { data: cust } = await supabase.from("tenant_customers").select("whatsapp_opt_in").eq("tenant_id", input.tenantId).ilike("phone", `%${last9}`).limit(1).maybeSingle()
        optedIn = !!(cust as { whatsapp_opt_in?: boolean | null } | null)?.whatsapp_opt_in
      }
      if (!optedIn) return { status: "skipped", mode: "none", detail: "outside the 24-hour window and they have not opted in to WhatsApp updates" }
    }

    const { data: tpl } = await supabase
      .from("whatsapp_templates")
      .select("meta_name, language, body, variables, status, enabled")
      .eq("tenant_id", input.tenantId)
      .eq("key", input.templateKey)
      .maybeSingle()
    const t = tpl as { meta_name: string; language: string; body: string; variables: string[]; status: string; enabled: boolean | null } | null
    if (!t) return { status: "skipped", mode: "none", detail: `outside the 24-hour window and the "${input.templateKey}" template isn't set up` }
    if (t.enabled === false) return { status: "skipped", mode: "none", detail: "outside the 24-hour window and the template is switched off" }
    if (t.status !== "approved") return { status: "skipped", mode: "none", detail: `outside the 24-hour window and the template is ${t.status}, not approved` }

    const params = usedPlaceholders(t.body).map((n) => cleanParam(input.values[t.variables[n - 1]] ?? ""))
    await sendWhatsAppTemplateMessage(input.tenantId, input.phone, t.meta_name, t.language, params)
    return { status: "sent", mode: "template", detail: `template ${t.meta_name}` }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn("[lounge-notify] not delivered", { tenantId: input.tenantId, error: message })
    return { status: "failed", mode: "none", detail: message.slice(0, 300) }
  }
}
