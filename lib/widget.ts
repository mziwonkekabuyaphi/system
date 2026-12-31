// Booking widget settings shared by the middleware, the embed page and the admin screen.

/** Turns what an owner types into a bare https origin, or null if it isn't a safe website address. */
export function toOrigin(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`)
    // No wildcards or odd characters: the result goes straight into a security header.
    return url.protocol === "https:" && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url.hostname) ? url.origin : null
  } catch {
    return null
  }
}
