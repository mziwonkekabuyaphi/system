// lib/storage/upload-image.ts
//
// ONE place for putting a tenant's picture into a Supabase Storage bucket. Event banners and VVIP table images used
// to each carry their own copy of this; products, services, lineup photos and the gallery can use it too.
//
// Server only. Not a "use server" file: the Server Actions that call it do their own permission checks first, and the
// upload itself runs on the signed-in user's session so the bucket policy (first path segment = tenant id) still applies.
//
// Path convention required by the bucket policies:  {tenant_id}/{owner_id}/{random}.{ext}

import { thumbPath } from "@/lib/images/variants"
import type { createSessionClient } from "@/lib/supabase/session-server"

type SessionClient = Awaited<ReturnType<typeof createSessionClient>>

/** Files are cropped and shrunk in the browser first (lib/images/client.ts), so real uploads are far below this. */
export const IMAGE_MAX_BYTES = 3 * 1024 * 1024

export interface CheckedImage {
  file: File
  mime: string
  ext: string
}

/** The real type, read from the file's first bytes (the type the browser reports is just a label the sender chose). */
async function sniff(file: Blob): Promise<{ mime: string; ext: string } | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { mime: "image/png", ext: "png" }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" }
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { mime: "image/webp", ext: "webp" }
  return null
}

/** Is this form value a PNG, JPG or WebP under the size limit? The messages are written for the person using the form. */
export async function checkImage(value: unknown): Promise<({ ok: true } & CheckedImage) | { ok: false; error: string }> {
  if (!(value instanceof File) || value.size === 0) return { ok: false, error: "Choose an image to upload." }
  if (value.size > IMAGE_MAX_BYTES) return { ok: false, error: "The image must be under 3 MB." }
  const kind = await sniff(value)
  if (!kind) return { ok: false, error: "Use a PNG, JPG or WebP image." }
  return { ok: true, file: value, ...kind }
}

/** The optional small version sent beside the picture. Absent is fine (older clients); present but not a real image is refused. */
export async function checkThumb(value: unknown, main: CheckedImage): Promise<{ ok: true; thumb: CheckedImage | null } | { ok: false; error: string }> {
  if (value == null || value === "" || (value instanceof File && value.size === 0)) return { ok: true, thumb: null }
  const t = await checkImage(value)
  if (!t.ok) return t
  // The small file's name is the large file's with -lg swapped for -sm, so the two must share a type; otherwise keep just one file.
  return { ok: true, thumb: t.ext === main.ext ? t : null }
}

export type UploadResult =
  | { ok: true; url: string; path: string }
  // `storage` is set when Supabase refused the upload: pass it through the caller's own friendly() error mapper.
  | { ok: false; error: string; storage?: { message: string } }

export async function uploadTenantImage(
  db: SessionClient,
  o: { bucket: string; tenantId: string; ownerId: string; image: CheckedImage; thumb?: CheckedImage | null },
): Promise<UploadResult> {
  const id = crypto.randomUUID()
  const folder = `${o.tenantId}/${o.ownerId}`
  // With a small version the large one is `{id}-lg.ext` and the small one `{id}-sm.ext` (lib/images/variants.ts); without, `{id}.ext`.
  const path = o.thumb ? `${folder}/${id}-lg.${o.image.ext}` : `${folder}/${id}.${o.image.ext}`
  const put = (p: string, img: CheckedImage) =>
    db.storage.from(o.bucket).upload(p, img.file, {
      contentType: img.mime,
      upsert: false,
      // The file name is random and never reused, so browsers and the CDN may keep it for a year.
      cacheControl: "31536000",
    })

  const { error } = await put(path, o.image)
  if (error) return { ok: false, error: error.message, storage: error }
  if (o.thumb) {
    const small = `${folder}/${id}-sm.${o.thumb.ext}`
    const { error: thumbError } = await put(small, o.thumb)
    if (thumbError) {
      // A large file named -lg with no small one would leave a broken address, so undo the pair.
      await removeStoredImage(db, o.bucket, path)
      return { ok: false, error: thumbError.message, storage: thumbError }
    }
  }
  return { ok: true, url: db.storage.from(o.bucket).getPublicUrl(path).data.publicUrl, path }
}

/** Removes a file by its storage path, and its small version if it has one. Best effort: a leftover file is harmless, a failed delete must never fail a save. */
export async function removeStoredImage(db: SessionClient, bucket: string, path: string): Promise<void> {
  try {
    const small = thumbPath(path)
    await db.storage.from(bucket).remove(small ? [path, small] : [path])
  } catch {
    // ignore
  }
}

/** Removes the picture a public URL points at, but only if it lives under this tenant's own folder in this bucket. */
export async function removeImageByUrl(db: SessionClient, o: { bucket: string; tenantId: string; url: unknown }): Promise<void> {
  if (typeof o.url !== "string") return
  const marker = `/${o.bucket}/`
  if (!o.url.includes(marker)) return
  let path: string
  try {
    path = decodeURIComponent(o.url.split(marker)[1] ?? "").split("?")[0]
  } catch {
    return
  }
  if (!path.startsWith(`${o.tenantId}/`) || path.split("/").includes("..")) return
  await removeStoredImage(db, o.bucket, path)
}
