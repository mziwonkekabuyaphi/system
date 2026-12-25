// app/admin/lounge/closing/[id]/route.ts
//
// GET /admin/lounge/closing/<lounge_closings.id>  ->  that night's closing report as a PDF.
// lounge.manage only (it shows takings). Route handlers aren't covered by app/admin/layout.tsx, so the permission,
// the module and the tenant are all checked here, and a closing from another shop is simply "not found".

import { NextResponse } from "next/server"

import { pdfResponse } from "@/lib/payroll/payslip-response"
import { businessName } from "@/lib/whatsapp/lounge-notify"
import { renderClosingPdf } from "../../lounge-closing-pdf"
import { tenantClock } from "../../lounge-report-data"
import type { NightSummary } from "../../lounge-report"
import { scoped, UUID_RE } from "../../lounge-scope"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await scoped("lounge.manage")
  if (!s.ok) return NextResponse.json({ error: s.error }, { status: 403 })

  const { id } = await params
  const notFound = () => NextResponse.json({ error: "Closing report not found." }, { status: 404 })
  if (!UUID_RE.test(id)) return notFound()

  const { data } = await s.supabase
    .from("lounge_closings")
    .select("closed_at, note, items, checked_out, unpaid_sessions, unclean_pods, summary")
    .eq("tenant_id", s.tenantId)
    .eq("id", id)
    .maybeSingle()
  const row = data as { closed_at: string; note: string | null; items: string[] | null; checked_out: number; unpaid_sessions: number; unclean_pods: number; summary: NightSummary | null } | null
  if (!row) return notFound()
  if (!row.summary) return NextResponse.json({ error: "This night was closed before closing reports were kept." }, { status: 404 })

  try {
    const [{ tz, currency }, business] = await Promise.all([tenantClock(s), businessName(s.tenantId)])
    const bytes = await renderClosingPdf({
      business, closedAt: row.closed_at, timezone: tz, currency, summary: row.summary, checklist: row.items ?? [],
      checkedOut: row.checked_out, unpaidSessions: row.unpaid_sessions, uncleanPods: row.unclean_pods, note: row.note,
    })
    return pdfResponse(bytes, `lounge-closing-${row.closed_at.slice(0, 10)}.pdf`)
  } catch (err) {
    console.error("[lounge] closing pdf failed", { tenantId: s.tenantId, error: err instanceof Error ? err.message : String(err) })
    return NextResponse.json({ error: "Couldn't make the report." }, { status: 500 })
  }
}
