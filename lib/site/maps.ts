// lib/site/maps.ts
//
// Google Maps links for a venue. Pure. Every value is URL-encoded; only google.com addresses are ever produced.

export const directionsUrl = (place: string): string => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`
export const mapEmbedUrl = (place: string): string => `https://www.google.com/maps?q=${encodeURIComponent(place)}&output=embed`

/** True when two venue texts are the same place written differently ("12 Long St, Cape Town" vs "12 long st cape town"). */
export function sameVenue(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  const x = norm(a), y = norm(b)
  return Boolean(x) && Boolean(y) && (x === y || x.includes(y) || y.includes(x))
}
