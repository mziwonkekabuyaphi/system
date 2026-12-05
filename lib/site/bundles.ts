// lib/site/bundles.ts
//
// Service bundles ("Cut + Beard"): a named set of 2 to 4 of the shop's own services, shown with their combined price and time.
// A bundle has NO price of its own. The booking system charges the services' own prices, so the page shows exactly their sum;
// showing a different number would promise something the booking can't honour. (A discount can go in the description.)
// A bundle is shown only while every service in it still exists and is active, so a page never shows half a combo.

export const BUNDLE_MIN_SERVICES = 2
export const BUNDLE_MAX_SERVICES = 4
export const MAX_BUNDLES = 4

export interface SiteBundle {
  /** Which place it holds (1 to MAX_BUNDLES). Stays the same when another bundle is removed. */
  slot: number
  name: string
  description: string
  /** Ids of the shop's services, in the order shown. */
  serviceIds: string[]
}

export interface BundleService { id: string; name: string; price: number; durationMinutes: number }
export interface ResolvedBundle {
  bundle: SiteBundle
  services: BundleService[]
  totalPrice: number
  totalMinutes: number
}

export function resolveBundle(bundle: SiteBundle, offered: readonly BundleService[]): ResolvedBundle | null {
  if (!bundle.name || bundle.serviceIds.length < BUNDLE_MIN_SERVICES) return null
  const services: BundleService[] = []
  for (const id of bundle.serviceIds) {
    const s = offered.find((x) => x.id === id)
    if (!s) return null // a service was removed or switched off: don't show a combo with a hole in it
    services.push(s)
  }
  return {
    bundle,
    services,
    totalPrice: Math.round(services.reduce((n, s) => n + s.price, 0) * 100) / 100,
    totalMinutes: services.reduce((n, s) => n + s.durationMinutes, 0),
  }
}

/** The ?services=a,b&mode=... that the booking page understands (ids are uuids: URL-safe, but encoded anyway). */
export function bundleQuery(ids: readonly string[], mode: "booking" | "queue"): string {
  return `services=${ids.map(encodeURIComponent).join(",")}&mode=${mode}`
}
