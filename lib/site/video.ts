// lib/site/video.ts
//
// A shop can put one YouTube or Vimeo video on its page. Only those two hosts are accepted, and only a bare video id is
// kept (never the owner's raw URL), so the page can only ever embed a video from youtube-nocookie.com or player.vimeo.com.

export type VideoProvider = "youtube" | "vimeo"

const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"])
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"])
const YT_ID = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID = /^\d{6,12}$/
const VIMEO_HASH = /^[a-f0-9]{6,20}$/i

export interface ParsedVideo { provider: VideoProvider; id: string; /** Vimeo's private-link key, when the video is unlisted. */ hash?: string }

export function parseVideo(input: unknown): ParsedVideo | null {
  if (typeof input !== "string") return null
  let s = input.trim().slice(0, 300)
  if (!s || /\s/.test(s)) return null
  if (!/^https?:\/\//i.test(s)) s = `https://${s}` // "youtu.be/abc" pasted without the https://
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null
  const host = u.hostname.toLowerCase()
  const parts = u.pathname.split("/").filter(Boolean)

  if (host === "youtu.be") return parts[0] && YT_ID.test(parts[0]) ? { provider: "youtube", id: parts[0] } : null
  if (YT_HOSTS.has(host)) {
    const id = parts[0] === "watch" ? u.searchParams.get("v") : ["shorts", "embed", "live", "v"].includes(parts[0] ?? "") ? parts[1] : null
    return id && YT_ID.test(id) ? { provider: "youtube", id } : null
  }
  if (VIMEO_HOSTS.has(host)) {
    const at = host === "player.vimeo.com" ? (parts[0] === "video" ? 1 : -1) : parts.findIndex((p) => VIMEO_ID.test(p))
    const id = at >= 0 ? parts[at] : undefined
    if (!id || !VIMEO_ID.test(id)) return null
    const h = u.searchParams.get("h") ?? parts[at + 1]
    return { provider: "vimeo", id, ...(h && VIMEO_HASH.test(h) ? { hash: h } : {}) }
  }
  return null
}

/** The one tidy https link we store for a video, or "". */
export function cleanVideoUrl(input: unknown): string {
  const v = parseVideo(input)
  if (!v) return ""
  if (v.provider === "youtube") return `https://www.youtube.com/watch?v=${v.id}`
  return `https://vimeo.com/${v.id}${v.hash ? `/${v.hash}` : ""}`
}

/** The privacy-friendly embed address for a stored video link, or null. */
export function videoEmbedSrc(stored: string): string | null {
  const v = parseVideo(stored)
  if (!v) return null
  if (v.provider === "youtube") return `https://www.youtube-nocookie.com/embed/${v.id}?rel=0&modestbranding=1`
  return `https://player.vimeo.com/video/${v.id}?dnt=1${v.hash ? `&h=${v.hash}` : ""}`
}
