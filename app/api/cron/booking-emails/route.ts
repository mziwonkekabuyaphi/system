// app/api/cron/booking-emails/route.ts
// Sends waiting booking emails and reminders. Called every minute by the database (pg_cron), only when there is work.
// TRIGGER: same as the other crons: `Authorization: Bearer <CRON_SECRET>`.

import { NextResponse } from "next/server"
import { processBookingEmails } from "@/lib/email/booking-emails"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    console.error("[booking-emails] CRON_SECRET is not configured; refusing to run")
    return NextResponse.json({ error: "Not configured" }, { status: 500 })
  }
  if (request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  return NextResponse.json(await processBookingEmails())
}
