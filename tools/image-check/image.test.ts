// tools/image-check/image.test.ts
//
// Checks the picture helpers that don't need a browser: the crop maths (lib/images/crop.ts) and the server's file check
// (lib/storage/upload-image.ts). Run from the repo root:  npx tsx --tsconfig tsconfig.json tools/image-check/image.test.ts
import assert from "node:assert/strict"

import { MAX_ZOOM, baseWindow, clampCrop, cropRect, dragCrop, initialCrop, nudgeCrop, outputSize, zoomCrop } from "../../lib/images/crop"
import { IMAGE_MAX_BYTES, checkImage, checkThumb, removeImageByUrl, uploadTenantImage } from "../../lib/storage/upload-image"
import { responsiveImage, thumbPath, thumbUrl } from "../../lib/images/variants"

const A = 16 / 9
let failed = 0
const check = async (name: string, fn: () => void | Promise<void>) => {
  try { await fn(); console.log("ok   " + name) } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e as Error).message.split("\n").slice(0, 5).join("\n     ")) }
}
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`)
const inside = (W: number, H: number, r: { x: number; y: number; w: number; h: number }) => {
  assert.ok(r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= W + 1e-6 && r.y + r.h <= H + 1e-6, `window ${JSON.stringify(r)} leaves ${W}x${H}`)
  near(r.w / r.h, A, 1e-6)
}

async function main() {
  await check("window at zoom 1 is the biggest 16:9 that fits: tall, wide and exact photos", () => {
    for (const [W, H] of [[3000, 4000], [4000, 1000], [1600, 900], [1000, 1000]] as const) {
      const b = baseWindow(W, H, A)
      near(b.w / b.h, A)
      assert.ok(b.w <= W + 1e-6 && b.h <= H + 1e-6)
      assert.ok(Math.abs(b.w - W) < 1e-6 || Math.abs(b.h - H) < 1e-6, "touches at least one edge")
    }
    const exact = cropRect(1600, 900, A, initialCrop(1600, 900, A))
    near(exact.w, 1600); near(exact.h, 900); near(exact.x, 0); near(exact.y, 0)
  })

  await check("the window can never leave the photo, whatever the zoom, drag or nudge", () => {
    for (const [W, H] of [[3000, 4000], [4000, 1000], [1600, 900]] as const) {
      let s = initialCrop(W, H, A)
      for (const z of [1, 1.5, 2, 3.3, MAX_ZOOM, 9, 0, -2, NaN]) {
        s = zoomCrop(W, H, A, s, z)
        inside(W, H, cropRect(W, H, A, s))
        for (const [dx, dy] of [[5, 5], [-5, -5], [0.3, -0.7], [100, 0]]) {
          inside(W, H, cropRect(W, H, A, dragCrop(W, H, A, s, dx, dy)))
          inside(W, H, cropRect(W, H, A, nudgeCrop(W, H, A, s, dx, dy)))
        }
      }
      inside(W, H, cropRect(W, H, A, clampCrop(W, H, A, { zoom: 2, cx: -1e9, cy: 1e9 })))
      inside(W, H, cropRect(W, H, A, clampCrop(W, H, A, { zoom: NaN, cx: NaN, cy: NaN })))
    }
  })

  await check("zoom shrinks the window around the centre; zoom 1 on a wide photo can only slide sideways", () => {
    const W = 4000, H = 1000
    const z1 = cropRect(W, H, A, initialCrop(W, H, A))
    near(z1.h, H); near(z1.w, H * A)
    const z2 = cropRect(W, H, A, zoomCrop(W, H, A, initialCrop(W, H, A), 2))
    near(z2.w, z1.w / 2); near(z2.x + z2.w / 2, W / 2)
    const moved = dragCrop(W, H, A, initialCrop(W, H, A), 0, 0.5)
    near(moved.cy, H / 2) // no room to move vertically at zoom 1
  })

  await check("dragging the picture right moves the window left; the arrow keys move the window the way they point", () => {
    const W = 3000, H = 2000
    const s = zoomCrop(W, H, A, initialCrop(W, H, A), 2)
    assert.ok(dragCrop(W, H, A, s, 0.1, 0).cx < s.cx)
    assert.ok(dragCrop(W, H, A, s, -0.1, 0).cx > s.cx)
    assert.ok(nudgeCrop(W, H, A, s, 0.1, 0).cx > s.cx)
    near(s.cx - dragCrop(W, H, A, s, 0.1, 0).cx, 0.1 * cropRect(W, H, A, s).w)
  })

  await check("output is capped at maxWidth, never upscaled, and always 16:9", () => {
    const big = cropRect(4000, 3000, A, initialCrop(4000, 3000, A))
    assert.deepEqual(outputSize(big, A, 1600), { w: 1600, h: 900 })
    const small = cropRect(800, 600, A, initialCrop(800, 600, A))
    assert.deepEqual(outputSize(small, A, 1600), { w: 800, h: 450 })
  })

  // ---- the server's file check
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])
  const file = (bytes: Uint8Array, name: string, type: string) => new File([bytes as BlobPart], name, { type })

  await check("server check: real PNG, JPG and WebP pass, whatever the file is called or labelled", async () => {
    const a = await checkImage(file(png, "x.png", "image/png"))
    assert.ok(a.ok && a.ext === "png" && a.mime === "image/png")
    const b = await checkImage(file(jpg, "x.bin", "application/octet-stream"))
    assert.ok(b.ok && b.ext === "jpg" && b.mime === "image/jpeg")
    const c = await checkImage(file(webp, "x.jpg", "image/jpeg"))
    assert.ok(c.ok && c.ext === "webp" && c.mime === "image/webp", "the bytes decide, not the label")
  })

  await check("server check: scripts, SVG, GIF, empty and oversized files are refused with a plain message", async () => {
    const text = (s: string) => new TextEncoder().encode(s.padEnd(16, " "))
    for (const [bytes, type] of [[text("<svg xmlns='x'></svg>"), "image/png"], [text("<script>alert(1)</script>"), "image/jpeg"], [text("GIF89a"), "image/gif"]] as const) {
      const r = await checkImage(file(bytes, "x.png", type))
      assert.ok(!r.ok && r.error === "Use a PNG, JPG or WebP image.")
    }
    const none = await checkImage(null)
    assert.ok(!none.ok && none.error === "Choose an image to upload.")
    const empty = await checkImage(new File([], "e.png", { type: "image/png" }))
    assert.ok(!empty.ok && empty.error === "Choose an image to upload.")
    const huge = new Uint8Array(IMAGE_MAX_BYTES + 1); huge.set(png)
    const big = await checkImage(file(huge, "big.png", "image/png"))
    assert.ok(!big.ok && big.error === "The image must be under 3 MB.")
  })

  await check("tidy-up only ever deletes inside this tenant's own folder of this bucket", async () => {
    const removed: string[][] = []
    const db = { storage: { from: (b: string) => ({ remove: async (p: string[]) => { removed.push([b, ...p]); return { error: null } } }) } } as never
    const T = "11111111-1111-1111-1111-111111111111", O = "22222222-2222-2222-2222-222222222222"
    const base = "https://p.supabase.co/storage/v1/object/public/event-banners/"
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: `${base}${T}/e1/a.webp` })
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: `${base}${O}/e1/a.webp` })
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: `${base}${T}/../${O}/a.webp` })
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: `${base}${T}/%2e%2e/${O}/a.webp` })
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: "https://elsewhere.example/a.webp" })
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: null })
    assert.deepEqual(removed, [["event-banners", `${T}/e1/a.webp`]])
  })

  await check("small versions: the address is derived from the large one; older pictures have none", () => {
    const base = "https://p.supabase.co/storage/v1/object/public/event-banners/T/E/"
    assert.equal(thumbUrl(`${base}abc-lg.webp`), `${base}abc-sm.webp`)
    assert.equal(thumbUrl(`${base}abc-lg.jpg?x=1`), `${base}abc-sm.jpg?x=1`)
    assert.equal(thumbUrl(`${base}abc.webp`), null, "an older upload has no small file")
    assert.equal(thumbUrl(`${base}big-lgx.webp`), null)
    assert.equal(thumbUrl("http://insecure.example/a-lg.webp"), null)
    assert.equal(thumbUrl(null), null)
    assert.deepEqual(responsiveImage(`${base}abc.webp`), { src: `${base}abc.webp` })
    const r = responsiveImage(`${base}abc-lg.webp`)
    assert.equal(r.srcSet, `${base}abc-sm.webp 640w, ${base}abc-lg.webp 1600w`)
    assert.equal(thumbPath("T/E/abc-lg.webp"), "T/E/abc-sm.webp")
    assert.equal(thumbPath("T/E/abc.webp"), null)
  })

  const fakeDb = (failOn?: RegExp) => {
    const puts: string[] = [], removed: string[][] = []
    const db = { storage: { from: (b: string) => ({
      upload: async (p: string) => (failOn && failOn.test(p) ? { error: { message: "boom" } } : (puts.push(p), { error: null })),
      remove: async (p: string[]) => { removed.push(p); return { error: null } },
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://p.supabase.co/storage/v1/object/public/${b}/${p}` } }),
    }) } } as never
    return { db, puts, removed }
  }
  const T = "11111111-1111-1111-1111-111111111111", O = "22222222-2222-2222-2222-222222222222"
  const main = { file: file(webp, "a.webp", "image/webp"), mime: "image/webp", ext: "webp" }
  const small = { file: file(webp, "b.webp", "image/webp"), mime: "image/webp", ext: "webp" }

  await check("upload with a small version: stores {id}-lg and {id}-sm side by side, and the stored URL leads to the small one", async () => {
    const { db, puts } = fakeDb()
    const r = await uploadTenantImage(db, { bucket: "event-banners", tenantId: T, ownerId: O, image: main, thumb: small })
    assert.ok(r.ok)
    assert.equal(puts.length, 2)
    const [a, b] = puts
    assert.match(a, new RegExp(`^${T}/${O}/[0-9a-f-]{36}-lg\\.webp$`))
    assert.equal(b, a.replace("-lg.", "-sm."))
    assert.equal(thumbUrl(r.ok ? r.url : null), (r.ok ? r.url : "").replace("-lg.", "-sm."))
  })

  await check("upload without one (older client): a single plain file, as before", async () => {
    const { db, puts } = fakeDb()
    const r = await uploadTenantImage(db, { bucket: "event-banners", tenantId: T, ownerId: O, image: main })
    assert.ok(r.ok && puts.length === 1 && !puts[0].includes("-lg") && thumbUrl(r.ok ? r.url : null) === null)
  })

  await check("if the small file fails, the large one is removed too, so no address ever points at a missing file", async () => {
    const { db, removed } = fakeDb(/-sm\./)
    const r = await uploadTenantImage(db, { bucket: "event-banners", tenantId: T, ownerId: O, image: main, thumb: small })
    assert.ok(!r.ok && r.storage)
    assert.equal(removed.length, 1)
    assert.match(removed[0][0], /-lg\.webp$/)
  })

  await check("replacing a picture deletes both of its files; the thumb field is checked like the picture", async () => {
    const { db, removed } = fakeDb()
    await removeImageByUrl(db, { bucket: "event-banners", tenantId: T, url: `https://p.supabase.co/storage/v1/object/public/event-banners/${T}/${O}/abc-lg.webp` })
    assert.deepEqual(removed, [[`${T}/${O}/abc-lg.webp`, `${T}/${O}/abc-sm.webp`]])
    assert.deepEqual(await checkThumb(null, main), { ok: true, thumb: null })
    const bad = await checkThumb(file(new TextEncoder().encode("<script>alert(1)</script>"), "t.webp", "image/webp"), main)
    assert.ok(!bad.ok)
    const png2 = await checkThumb(file(png, "t.png", "image/png"), main)
    assert.ok(png2.ok && png2.thumb === null, "a different type can't be named as the small twin, so only the large file is kept")
    const ok = await checkThumb(file(webp, "t.webp", "image/webp"), main)
    assert.ok(ok.ok && ok.thumb?.ext === "webp")
  })

  console.log(failed ? `\n${failed} FAILED` : "\nall image helper checks passed")
  process.exit(failed ? 1 : 0)
}
void main()
