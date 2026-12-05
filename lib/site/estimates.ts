// lib/site/estimates.ts
//
// The per-service line under a service on the Booking & Queue page: "Join now: about 20 min wait, done in about 50 min".
// The queue's wait is the time until a NEW joiner is called, which depends on who is already in line, not on which service
// they want (getPublicQueueSnapshot). So the honest per-service number is that wait plus the service's own length.

export function estimateText(waitMinutes: number, durationMinutes: number): string {
  const wait = Math.max(0, Math.round(waitMinutes))
  const dur = Math.max(0, Math.round(durationMinutes))
  if (wait === 0) return dur > 0 ? `Walk in now · about ${dur} min` : "Walk in now"
  return dur > 0 ? `Join now: about ${wait} min wait, done in about ${wait + dur} min` : `Join now: about ${wait} min wait`
}
