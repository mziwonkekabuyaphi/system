// tools/site-render-check/test-ics.ts
//
// The calendar-file endpoint's guards, without a database: malformed requests all get the same 404 (nothing to probe), a well-formed
// request with no database never produces a file, and one visitor can't hammer it. The file's contents are tested in
// tools/check-site-sections.ts; the shop / event lookups are guarded there too. Run:  bash tools/site-render-check/run.sh
import assert from "node:assert/strict"

import { NextRequest } from "next/server"

import { GET } from "../../app/api/site/ics/route"

const call = (qs: string, ip = "9.9.9.9") => GET(new NextRequest(`http://localhost/api/site/ics?${qs}`, { headers: { "x-forwarded-for": ip } }))
let failed = 0
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    console.log("ok   " + name)
  } catch (e) {
    failed++
    console.log("FAIL " + name + "\n     " + String((e as Error).message).split("\n").slice(0, 6).join("\n     "))
  }
}

async function main() {
  await check("ics endpoint: every malformed request gets the same plain 404", async () => {
    for (const qs of ["", "slug=ok", "event=e1", "slug=../etc&event=e1", `slug=ok&event=${encodeURIComponent('e1"><script>')}`, `slug=${"a".repeat(80)}&event=e1`, `slug=ok&event=${"x".repeat(80)}`]) {
      const r = await call(qs)
      assert.equal(r.status, 404, qs)
      assert.equal(await r.text(), "Not found")
    }
  })
  await check("ics endpoint: a well-formed request with no database never returns a file", async () => {
    const r = await call("slug=my-shop&event=ev-1")
    assert.ok(r.status === 503 || r.status === 404, String(r.status))
    assert.notEqual(r.headers.get("content-type"), "text/calendar; charset=utf-8")
  })
  await check("ics endpoint: one visitor is rate-limited", async () => {
    let last = 0
    for (let i = 0; i < 40; i++) last = (await call("slug=my-shop&event=ev-1", "7.7.7.7")).status
    assert.equal(last, 429)
  })
  console.log(failed ? `\n${failed} FAILED` : "\nall ics endpoint checks passed")
  process.exit(failed ? 1 : 0)
}
void main()
