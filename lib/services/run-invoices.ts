// lib/services/run-invoices.ts
/**
 * ONE way to run the monthly invoice job, used by both the Vercel cron
 * (app/api/cron/generate-invoices/route.ts) and the "Generate invoices" button in Platform admin
 * (app/platform/invoices). Every run, success or failure, is written to platform_job_runs, so a job that
 * never ran or failed shows up on the Invoices page instead of staying silent.
 *
 * It invoices the PREVIOUS completed calendar month, exactly as generateMonthlyInvoices() always did, and is
 * safe to run twice: a shop already invoiced for a product and period is skipped.
 *
 * Never throws. Logging to platform_job_runs is best-effort: if that table is unavailable the job still runs.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { generateMonthlyInvoices } from "@/lib/services/plans"

export const INVOICE_JOB = "generate_invoices"

export type InvoiceRunTrigger = "cron" | "manual"

export interface InvoiceRunResult {
  ok: boolean
  /** The month that was invoiced, "YYYY-MM". */
  period: string
  generated: number
  totalCents: number
  byProduct: Record<string, { count: number; cents: number }>
  error: string | null
}

/** Previous calendar month in UTC, "YYYY-MM" (matches previousMonthRangeUtc() in plans.ts). */
function previousMonthLabel(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
}

export async function runInvoiceJob(
  supabase: SupabaseClient,
  trigger: InvoiceRunTrigger,
  startedBy: string | null = null,
): Promise<InvoiceRunResult> {
  const startedAt = new Date().toISOString()
  const period = previousMonthLabel()

  let runId: string | null = null
  try {
    const { data, error } = await supabase
      .from("platform_job_runs")
      .insert({ job: INVOICE_JOB, trigger, started_at: startedAt, started_by: startedBy })
      .select("id")
      .single()
    if (error) console.error("[run-invoices] couldn't log the start of the run", error.message)
    else runId = (data as { id: string }).id
  } catch (error) {
    console.error("[run-invoices] couldn't log the start of the run", error instanceof Error ? error.message : error)
  }

  let error: string | null = null
  try {
    await generateMonthlyInvoices(supabase)
  } catch (e) {
    // generateMonthlyInvoices lets every product have its turn and then throws the first failure,
    // so some invoices may exist even when this is set.
    error = e instanceof Error ? e.message : String(e)
    console.error("[run-invoices] invoice run failed", error)
  }

  // Count what this run actually created (more reliable than the return value, which is lost on a failure).
  const byProduct: Record<string, { count: number; cents: number }> = {}
  let generated = 0
  let totalCents = 0
  try {
    const { data, error: readError } = await supabase
      .from("tenant_invoices")
      .select("product, amount_cents")
      .gte("created_at", startedAt)
    if (readError) throw new Error(readError.message)
    for (const row of (data ?? []) as Array<{ product: string; amount_cents: number }>) {
      const slot = (byProduct[row.product] ??= { count: 0, cents: 0 })
      slot.count += 1
      slot.cents += row.amount_cents
      generated += 1
      totalCents += row.amount_cents
    }
  } catch (e) {
    console.error("[run-invoices] couldn't count the invoices created", e instanceof Error ? e.message : e)
  }

  const result: InvoiceRunResult = { ok: error === null, period, generated, totalCents, byProduct, error }

  if (runId) {
    const { error: updateError } = await supabase
      .from("platform_job_runs")
      .update({
        finished_at: new Date().toISOString(),
        ok: result.ok,
        error,
        summary: { period, generated, totalCents, byProduct },
      })
      .eq("id", runId)
    if (updateError) console.error("[run-invoices] couldn't log the end of the run", updateError.message)
  }

  console.log("[run-invoices] done", { trigger, ...result })
  return result
}
