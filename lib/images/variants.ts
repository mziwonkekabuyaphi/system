// lib/images/variants.ts
//
// Every picture uploaded through the shared picker is stored twice: the full-size file `{id}-lg.webp` (1600px wide) and a
// small one `{id}-sm.webp` (640px wide). The small file's address is the large one's with `-lg` swapped for `-sm`, so no
// database column is needed. Pictures uploaded before this existed have no `-lg` in their name and no small version:
// thumbUrl() says so (null) and callers just use the full picture. Pure functions: safe in server and browser code.

export const FULL_WIDTH = 1600
export const THUMB_WIDTH = 640

const LARGE = /-lg(\.(?:webp|jpg|png))(\?.*)?$/

/** The small version's URL, or null when this picture has none (older uploads, or addresses we didn't create). */
export function thumbUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith("https://")) return null
  return LARGE.test(url) ? url.replace(LARGE, "-sm$1$2") : null
}

/** src + srcSet for an <img>: the browser picks the small file when the picture is shown small. Without a small version, just src. */
export function responsiveImage(url: string): { src: string; srcSet?: string } {
  const small = thumbUrl(url)
  return small ? { src: url, srcSet: `${small} ${THUMB_WIDTH}w, ${url} ${FULL_WIDTH}w` } : { src: url }
}

/** The path of the small file for a large file's storage path, or null. */
export function thumbPath(path: string): string | null {
  return LARGE.test(path) ? path.replace(LARGE, "-sm$1") : null
}
