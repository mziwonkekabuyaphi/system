// What a staff phone is sent about each person. No full phone numbers.
export type StaffQueueEntry = {
  id: string
  status: "waiting" | "called"
  ticket: string
  name: string
  service: string
  /** ISO time they joined, or were called. */
  since: string
  eta: number | null
  runningLate: boolean
}
export type StaffQueue = { waiting: StaffQueueEntry[]; serving: StaffQueueEntry[]; doneToday: number }
export type QueueReply = { ok: true; queue: StaffQueue } | { ok: false; error: string; signedOut?: boolean }
