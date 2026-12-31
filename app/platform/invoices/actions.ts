// app/platform/invoices/actions.ts — platform-admin actions for invoices.
// requirePlatformAdmin() runs FIRST in every action (server actions are public endpoints) because the
// work uses the service-role client.
"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePlatformAdmin } from "@/lib/sales/auth"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { onInvoiceStatus } from "@/lib/services/event-licence"
import { runInvoiceJob } from "@/lib/services/run-invoices"

/** Generates last month's invoices now (same job as the monthly cron; safe to run twice). */
export async function runInvoicesNow(): Promise<void> {
  const adminId = await requirePlatformAdmin()
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/platform/invoices?run=failed")

  const result = await runInvoiceJob(supabase, "manual", adminId)
  revalidatePath("/platform/invoices")
  // redirect() throws by design, so it must stay outside any try/catch.
  redirect(`/platform/invoices?run=${result.ok ? "ok" : "failed"}`)
}

/** Marks one invoice paid or void. Only invoices that are still open can be changed. */
export async function setInvoiceStatus(formData: FormData): Promise<void> {
  await requirePlatformAdmin()
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/platform/invoices?error=Admin%20isn%27t%20configured")

  const id = String(formData.get("id") ?? "")
  const status = String(formData.get("status") ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== "paid" && status !== "void")) {
    redirect("/platform/invoices?error=Invalid%20request")
  }

  const { data: changed, error } = await supabase
    .from("tenant_invoices")
    .update({ status, paid_at: status === "paid" ? new Date().toISOString() : null })
    .eq("id", id)
    .in("status", ["issued", "overdue"])
    .select("id")

  if (!error && changed?.length) await onInvoiceStatus(supabase, id, status as "paid" | "void")
  if (error) redirect(`/platform/invoices?error=${encodeURIComponent(error.message)}`)
  revalidatePath("/platform/invoices")
  redirect(`/platform/invoices?done=${status}`)
}
