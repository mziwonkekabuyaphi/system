// lib/images/client.ts
//
// Browser-only: decode a chosen photo and render the cropped, resized result as a small WebP (or JPEG where the
// browser can't write WebP). Doing this in the browser means a 12 MB phone photo becomes a few hundred KB BEFORE it
// is sent, so it never hits the server's request-size limit, and it is stored once, at the size the site needs.

import { cropRect, outputSize, type CropState } from "./crop"
import { FULL_WIDTH, THUMB_WIDTH } from "./variants"

/** What the pickers accept. The server re-checks the real file type (lib/storage/upload-image.ts). */
export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
/** A source photo bigger than this is refused before decoding (phone photos are usually 2 to 8 MB). */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024

export interface DecodedImage {
  bitmap: ImageBitmap
  width: number
  height: number
}

export async function decodeImage(file: File): Promise<DecodedImage> {
  let bitmap: ImageBitmap
  try {
    // "from-image" applies the photo's EXIF rotation, so a portrait phone photo isn't cropped sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    bitmap = await createImageBitmap(file)
  }
  return { bitmap, width: bitmap.width, height: bitmap.height }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Draws the crop window onto a canvas of the final size and encodes it. */
export async function renderCrop(
  image: DecodedImage,
  aspect: number,
  crop: CropState,
  { maxWidth = 1600, quality = 0.85, name = "image" }: { maxWidth?: number; quality?: number; name?: string } = {},
): Promise<File> {
  const rect = cropRect(image.width, image.height, aspect, crop)
  const size = outputSize(rect, aspect, maxWidth)
  const canvas = document.createElement("canvas")
  canvas.width = size.w
  canvas.height = size.h
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("This browser can't prepare images.")
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(image.bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, size.w, size.h)

  let blob = await toBlob(canvas, "image/webp", quality)
  let ext = "webp"
  if (!blob || blob.type !== "image/webp") {
    // No WebP encoder (older Safari): JPEG has no transparency, so put the photo on white first.
    ctx.globalCompositeOperation = "destination-over"
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, size.w, size.h)
    blob = await toBlob(canvas, "image/jpeg", Math.min(0.9, quality + 0.03))
    ext = "jpg"
  }
  if (!blob) throw new Error("The image couldn't be prepared. Try a different photo.")
  return new File([blob], `${name}.${ext}`, { type: blob.type })
}

/** The full-size picture and its small version (see lib/images/variants.ts), cropped the same way and encoded in the same format. */
export async function renderVariants(image: DecodedImage, aspect: number, crop: CropState): Promise<{ full: File; thumb: File }> {
  const full = await renderCrop(image, aspect, crop, { maxWidth: FULL_WIDTH, quality: 0.85, name: "full" })
  const thumb = await renderCrop(image, aspect, crop, { maxWidth: THUMB_WIDTH, quality: 0.8, name: "thumb" })
  // The server names the small file after the large one, so both must share an extension. They do unless one encode fell back
  // to JPEG and the other didn't; make the pair consistent by re-encoding the small one the same way as the large one.
  if (thumb.type !== full.type) {
    const again = await renderCrop(image, aspect, crop, { maxWidth: THUMB_WIDTH, quality: 0.8, name: "thumb" })
    return { full, thumb: again.type === full.type ? again : full }
  }
  return { full, thumb }
}
