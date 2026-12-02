// app/admin/me/payslip/[id]/route.ts
//
// GET /admin/me/payslip/<staff_payroll.id>  ->  the signed-in staff member's OWN payslip PDF.
//
// No admin permission is needed, but three things must all hold: the caller is
// an active member of the shop, the payslip belongs to the staff record linked to
// their own login (staff.profile_id), and it has been marked paid. Anything else
// is a 404, the same as a payslip that doesn't exist. Route handlers aren't covered
// by app/admin/layout.tsx, so all of this is checked here.

import { NextResponse } from "next/server"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { loadPayslips, logPayslipDownload } from "@/lib/payroll/payslip-data"
import { payslipFilename, renderPayslipsPdf } from "@/lib/payroll/payslip-pdf"
import { UUID_RE, pdfResponse } from "@/lib/payroll/payslip-response"
import { isProductEnabled } from "@/lib/services/plans"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId, tenantId } = await requireTenantMember()
  const notFound = () => NextResponse.json({ error: "Payslip not found." }, { status: 404 })

  const { id } = await params
  if (!UUID_RE.test(id)) return notFound()

  const supabase = getSupabaseServerClient()
  if (!supabase) return NextResponse.json({ error: "Supabase isn't configured." }, { status: 500 })
  if (!(await isProductEnabled(supabase, tenantId, "staff"))) return notFound()

  const { data: me } = await supabase
    .from("staff")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("profile_id", userId)
    .maybeSingle()
  if (!me) return notFound()

  const { data: row } = await supabase
    .from("staff_payroll")
    .select("id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("staff_id", me.id)
    .eq("payment_status", "paid")
    .maybeSingle()
  if (!row) return notFound()

  const result = await loadPayslips(supabase, tenantId, { payrollId: id }, { includeBank: false })
  if (!result.ok || result.payslips[0]?.staffId !== me.id) return notFound()

  const payslip = result.payslips[0]
  try {
    const bytes = await renderPayslipsPdf(
      [payslip],
      `Payslip ${payslip.employee.name} ${payslip.periodStart} to ${payslip.periodEnd}`,
    )
    await logPayslipDownload(supabase, tenantId, userId, "Staff member downloaded their own payslip", me.id)
    return pdfResponse(bytes, payslipFilename(payslip.employee.name, payslip.periodStart, payslip.periodEnd))
  } catch (err) {
    console.error("[my payslip] render failed", err)
    return NextResponse.json({ error: "Couldn't generate the payslip." }, { status: 500 })
  }
}
