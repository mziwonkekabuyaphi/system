// app/api/cron/close-stale-shifts/route.ts
/**
 * Closes shifts that were never clocked out.
 *
 * WHY: a person who forgets to clock out leaves an 'active' shift that grows by the hour. It
 * is left out of pay until someone closes it, and when it is finally closed "now" it records
 * (and pays) a day or more. Shops that switch on timesheet_settings.auto_close_enabled get any
 * shift open longer than their max_shift_hours closed here instead, flagged for a manager to
 * confirm on Staff > Timesheets.
 *
 * WHAT: calls staff_shifts_close_stale(), which only touches shops that opted in, closes each
 * shift at the end of the scheduled shift the person was clocked into (else credits the shop's
 * auto_close_default_hours, 0 by default), and writes an audit row for every one.
 *
 * SAFE TO RE-RUN: it only looks at shifts that are still 'active', and skips rows another
 * request is holding.
 *
 * TRIGGER: same as the other crons: `Authorization: Bearer <CRON_SECRET>`.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

function isAuthorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false
  return request.headers.get("authorization") === `Bearer ${expected}`
}

async function handle(request: Request): Promise<Response> {
  if (!process.env.CRON_SECRET) {
    console.error("[close-stale-shifts] CRON_SECRET is not configured; refusing to run")
    return NextResponse.json({ error: "Not configured" }, { status: 500 })
  }
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })

  const { data, error } = await supabase.rpc("staff_shifts_close_stale", { p_tenant_id: null, p_staff_id: null })
  if (error) {
    console.error("[close-stale-shifts] failed", error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const closed = Number(data ?? 0)
  if (closed > 0) console.log("[close-stale-shifts]", { closed })
  return NextResponse.json({ closed })
}

export async function GET(request: Request) {
  return handle(request)
}

export async function POST(request: Request) {
  return handle(request)
}
