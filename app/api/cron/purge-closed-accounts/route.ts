// app/api/cron/purge-closed-accounts/route.ts
//
// Daily: for businesses closed with close_account() whose waiting period is over, remove personal details
// (database function purge_account), then remove their uploaded files. Does nothing but report while
// account_purge_settings.enabled is false. See supabase/migrations/20261230000000_account_closure_purge.sql.

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

type Db = NonNullable<ReturnType<typeof getSupabaseServerClient>>

/** Every file under a folder, including sub-folders. */
async function listFiles(db: Db, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = []
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.storage.from(bucket).list(folder, { limit: 100, offset })
    if (error) throw new Error(`${bucket}: ${error.message}`)
    for (const item of data) {
      const path = `${folder}/${item.name}`
      if (item.id) files.push(path)
      else files.push(...(await listFiles(db, bucket, path)))
    }
    if (data.length < 100) return files
  }
}

async function removeFiles(db: Db, tenantId: string): Promise<void> {
  const { data: buckets, error } = await db.storage.listBuckets()
  if (error) throw new Error(error.message)
  for (const bucket of buckets) {
    const files = await listFiles(db, bucket.id, tenantId)
    for (let i = 0; i < files.length; i += 100) {
      const { error: removeError } = await db.storage.from(bucket.id).remove(files.slice(i, i + 100))
      if (removeError) throw new Error(`${bucket.id}: ${removeError.message}`)
    }
  }
}

async function run() {
  const db = getSupabaseServerClient()
  if (!db) return { ok: false, error: "Supabase is not configured" }

  const settings = await db.from("account_purge_settings").select("enabled").single()
  if (settings.error) return { ok: false, error: settings.error.message }

  const due = await db
    .from("account_closures")
    .select("tenant_id, data_purged_at")
    .lte("purge_after", new Date().toISOString())
    .is("files_purged_at", null)
  if (due.error) return { ok: false, error: due.error.message }

  const results: unknown[] = []
  let ok = true
  for (const row of due.data) {
    const id = row.tenant_id as string
    try {
      if (!settings.data.enabled) {
        const preview = await db.rpc("preview_account_purge", { p_tenant: id })
        if (preview.error) throw new Error(preview.error.message)
        results.push({ tenant: id, wouldRemove: preview.data })
        continue
      }
      // Data first: purge_account re-checks that the account is really closed and due.
      if (!row.data_purged_at) {
        const purged = await db.rpc("purge_account", { p_tenant: id })
        if (purged.error) throw new Error(purged.error.message)
      }
      await removeFiles(db, id)
      const done = await db.from("account_closures").update({ files_purged_at: new Date().toISOString() }).eq("tenant_id", id)
      if (done.error) throw new Error(done.error.message)
      results.push({ tenant: id, done: true })
    } catch (err) {
      ok = false
      console.error("[purge-closed-accounts]", id, err)
      results.push({ tenant: id, error: (err as Error).message })
    }
  }
  return { ok, deletionSwitchedOn: settings.data.enabled, results }
}

async function handle(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: "Not configured" }, { status: 500 })
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const result = await run()
  return NextResponse.json(result, { status: result.ok ? 200 : 500 })
}

export const GET = handle
export const POST = handle
