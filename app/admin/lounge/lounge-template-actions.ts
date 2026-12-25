// app/admin/lounge/lounge-template-actions.ts
"use server"

/**
 * The Lounge's WhatsApp templates (the session reminder and the closing report). Creating them only adds DRAFT
 * rows to this shop's whatsapp_templates; the owner still reviews the wording and presses Submit under
 * Settings > WhatsApp messages, and Meta approves them. Needs lounge.manage.
 */

import { fail, scoped } from "./lounge-scope"
import { LOUNGE_TEMPLATES } from "@/lib/whatsapp/lounge-templates"

export type LoungeTemplateState = "missing" | "draft" | "pending" | "approved" | "rejected" | "paused" | "disabled"
export interface LoungeTemplateStatus { key: string; label: string; state: LoungeTemplateState; enabled: boolean }

const LABELS: Record<string, string> = {
  [LOUNGE_TEMPLATES.timeNearlyUp.key]: "Session nearly over",
  [LOUNGE_TEMPLATES.closingReport.key]: "Closing report",
}

export async function loadLoungeTemplates(input?: { create?: boolean }): Promise<{ ok: true; templates: LoungeTemplateStatus[] } | { ok: false; error: string }> {
  const s = await scoped("lounge.manage")
  if (!s.ok) return s
  try {
    const defs = Object.values(LOUNGE_TEMPLATES)
    const read = async () => {
      const { data, error } = await s.supabase.from("whatsapp_templates").select("key, status, enabled").eq("tenant_id", s.tenantId).in("key", defs.map((d) => d.key))
      if (error) throw new Error(error.message)
      return (data ?? []) as Array<{ key: string; status: string; enabled: boolean | null }>
    }
    let rows = await read()
    if (input?.create === true) {
      const missing = defs.filter((d) => !rows.some((r) => r.key === d.key))
      if (missing.length > 0) {
        const { error } = await s.supabase.from("whatsapp_templates").insert(
          missing.map((d) => ({
            tenant_id: s.tenantId, key: d.key, meta_name: d.metaName, language: d.language, category: "UTILITY",
            body: d.body, variables: d.variables, example_values: d.exampleValues, status: "draft", enabled: true,
          })),
        )
        if (error) return fail(`Couldn't create the templates: ${error.message}`)
        rows = await read()
      }
    }
    return {
      ok: true,
      templates: defs.map((d) => {
        const r = rows.find((x) => x.key === d.key)
        return { key: d.key, label: LABELS[d.key] ?? d.key, state: (r?.status as LoungeTemplateState | undefined) ?? "missing", enabled: r ? r.enabled !== false : false }
      }),
    }
  } catch (err) {
    console.error("[lounge] loadLoungeTemplates failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return fail("Couldn't check your WhatsApp templates.")
  }
}
