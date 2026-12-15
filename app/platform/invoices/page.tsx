// app/platform/invoices/page.tsx — every invoice, the monthly job's run history, and a button to run it now.
// Invoices are generated for the PREVIOUS completed month, by the monthly cron or by the button here.
import { redirect } from "next/navigation"

import { PageHeader, PLATFORM_CARD } from "@/components/platform/PageHeader"
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requirePlatformAdmin } from "@/lib/sales/auth"

import { runInvoicesNow, setInvoiceStatus } from "./actions"
import { RunInvoicesButton } from "./RunInvoicesButton"

export const dynamic = "force-dynamic"

const PRODUCT_LABEL: Record<string, string> = {
  booking_queue: "Booking & Queue",
  shisha: "Shisha",
  staff: "Staff",
  orders: "Orders",
  events: "Events",
  lounge: "Lounge",
  ai: "AI usage",
}

const STATUS_STYLE: Record<string, string> = {
  issued: "bg-amber-100 text-amber-800",
  overdue: "bg-red-100 text-red-800",
  paid: "bg-emerald-100 text-emerald-800",
  void: "bg-stone-100 text-stone-500",
}

type InvoiceRow = {
  id: string
  product: string
  plan_key: string
  period_start: string
  period_end: string
  amount_cents: number
  currency: string
  status: string
  created_at: string
  tenants: { name: string } | null
}

type RunRow = {
  id: string
  trigger: "cron" | "manual"
  started_at: string
  finished_at: string | null
  ok: boolean | null
  error: string | null
  summary: { period?: string; generated?: number; totalCents?: number } | null
}

const money = (cents: number, currency = "ZAR") =>
  `${currency === "ZAR" ? "R" : currency + " "}${(cents / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function when(iso: string | null) {
  if (!iso) return ""
  return new Date(iso).toLocaleString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Previous calendar month as a readable label, e.g. "October 2026". */
function lastMonthName() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toLocaleString("en-ZA", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  })
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string; done?: string; error?: string }>
}) {
  await requirePlatformAdmin()
  const supabase = getSupabaseServerClient()
  if (!supabase) redirect("/login")

  const { run, done, error: errorMessage } = await searchParams
  const month = lastMonthName()

  const [invoicesResult, runsResult] = await Promise.all([
    supabase
      .from("tenant_invoices")
      .select("id, product, plan_key, period_start, period_end, amount_cents, currency, status, created_at, tenants ( name )")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("platform_job_runs")
      .select("id, trigger, started_at, finished_at, ok, error, summary")
      .eq("job", "generate_invoices")
      .order("started_at", { ascending: false })
      .limit(8),
  ])

  const invoices = (invoicesResult.data ?? []) as unknown as InvoiceRow[]
  const runs = (runsResult.data ?? []) as unknown as RunRow[]
  const lastRun = runs[0]

  return (
    <main className="space-y-6">
      <PageHeader
        title="Invoices"
        description={`Invoices are created once a month for the month just ended (on the 1st, 03:00 UTC). If that didn't happen, generate ${month} now. Running it twice never bills anyone twice.`}
        count={invoices.length}
        actions={
          <RunInvoicesButton
            action={runInvoicesNow}
            label={`Generate ${month} invoices`}
            confirmText={`Generate the ${month} invoices now?\n\nShops already invoiced for ${month} are skipped, so nothing is billed twice. You can void a wrong invoice afterwards.`}
          />
        }
      />

      {run === "ok" && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Done. See the run history below for what was created.</p>}
      {run === "failed" && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          The run hit a problem{lastRun?.error ? `: ${lastRun.error}` : ""}. Some invoices may still have been created; check the list below.
        </p>
      )}
      {done && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Invoice marked {done}.</p>}
      {errorMessage && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage}</p>}
      {invoicesResult.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Couldn&apos;t load invoices: {invoicesResult.error.message}</p>}

      {!lastRun && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No run has been recorded yet. Runs from before this page existed aren&apos;t logged, so an empty history doesn&apos;t prove the monthly job never ran.
        </p>
      )}

      <section className={`${PLATFORM_CARD} overflow-x-auto`}>
        <h2 className="px-4 pt-4 text-sm font-semibold text-stone-900">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="px-4 py-6 text-sm text-stone-500">No invoices yet.</p>
        ) : (
          <table className="mt-2 w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-stone-400">
              <tr>
                <th className="px-4 py-2 font-medium">Shop</th>
                <th className="px-4 py-2 font-medium">Product</th>
                <th className="px-4 py-2 font-medium">Period</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-2.5 text-stone-900">{inv.tenants?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-stone-600">{PRODUCT_LABEL[inv.product] ?? inv.product}</td>
                  <td className="px-4 py-2.5 text-stone-600">{inv.period_start.slice(0, 7)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-stone-900">{money(inv.amount_cents, inv.currency)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[inv.status] ?? "bg-stone-100 text-stone-600"}`}>{inv.status}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {(inv.status === "issued" || inv.status === "overdue") && (
                      <div className="flex justify-end gap-2">
                        {(["paid", "void"] as const).map((s) => (
                          <form key={s} action={setInvoiceStatus}>
                            <input type="hidden" name="id" value={inv.id} />
                            <input type="hidden" name="status" value={s} />
                            <button type="submit" className="rounded-md border border-stone-200 px-2.5 py-1 text-xs text-stone-700 hover:bg-stone-100">
                              {s === "paid" ? "Mark paid" : "Void"}
                            </button>
                          </form>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${PLATFORM_CARD} overflow-x-auto`}>
        <h2 className="px-4 pt-4 text-sm font-semibold text-stone-900">Run history</h2>
        {runs.length === 0 ? (
          <p className="px-4 py-6 text-sm text-stone-500">Nothing recorded yet.</p>
        ) : (
          <table className="mt-2 w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-stone-400">
              <tr>
                <th className="px-4 py-2 font-medium">Started</th>
                <th className="px-4 py-2 font-medium">By</th>
                <th className="px-4 py-2 font-medium">Month</th>
                <th className="px-4 py-2 font-medium">Created</th>
                <th className="px-4 py-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 text-stone-700">{when(r.started_at)}</td>
                  <td className="px-4 py-2.5 text-stone-600">{r.trigger === "cron" ? "Monthly job" : "Button"}</td>
                  <td className="px-4 py-2.5 text-stone-600">{r.summary?.period ?? "—"}</td>
                  <td className="px-4 py-2.5 tabular-nums text-stone-600">
                    {r.summary ? `${r.summary.generated ?? 0} (${money(r.summary.totalCents ?? 0)})` : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.ok === null ? (
                      <span className="text-stone-400">{r.finished_at ? "—" : "Did not finish"}</span>
                    ) : r.ok ? (
                      <span className="text-emerald-700">OK</span>
                    ) : (
                      <span className="text-red-700">Failed{r.error ? `: ${r.error}` : ""}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}
