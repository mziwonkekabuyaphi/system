// app/api/cron/generate-invoices/route.ts
/**
 * Monthly billing job: Booking & Queue (Growth/Business), Shisha, Orders, Events and Staff invoices.
 *
 * WIRING: vercel.json has
 *   { "crons": [{ "path": "/api/cron/generate-invoices", "schedule": "0 3 1 * *" }] }
 * That's "03:00 UTC on the 1st of every month" — after midnight in every SA timezone, so "last month" is
 * unambiguously over. Vercel only registers a cron when a deployment containing it goes live, and the
 * Hobby plan allows each cron to run at most once a day.
 *
 * SECURITY: Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically once CRON_SECRET is set as
 * an env var (Production). Without that check this would be a public "generate invoices" endpoint.
 * CHANGED: if CRON_SECRET is not set at all the route now refuses every request. Before, a missing secret
 * made the expected header the text "Bearer undefined", which anyone could send.
 *
 * Idempotent: a shop already invoiced for a product and month is skipped, so a retried or manual run never
 * double-bills. Every run is recorded in platform_job_runs (shown on Platform admin > Invoices), see
 * lib/services/run-invoices.ts.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { runInvoiceJob } from "@/lib/services/run-invoices"

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) {
    return NextResponse.json({ error: "Supabase isn't configured." }, { status: 500 })
  }

  const result = await runInvoiceJob(supabase, "cron")
  return NextResponse.json(result, { status: result.ok ? 200 : 500 })
}
