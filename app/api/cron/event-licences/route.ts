// app/api/cron/event-licences/route.ts
/** Daily: switch on add-ons for licences that have started, and raise renewal invoices. Safe to re-run. */
import { NextResponse } from "next/server"

import { runLicenceJob } from "@/lib/services/event-licence"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET
  if (!expected) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  if (request.headers.get("authorization") !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase isn't configured" }, { status: 503 })
  try {
    return NextResponse.json(await runLicenceJob(supabase))
  } catch (error) {
    console.error("[event-licences] job failed", error)
    return NextResponse.json({ error: "Job failed" }, { status: 500 })
  }
}
