// app/admin/lounge/lounge-types.ts
//
// Types, defaults and pure helpers for the Lounge module (members-only lounge).
// No "use server": client components and server actions both import this.
//
// Storage: a few real columns on lounge_settings (age, capacity, retention, rules) and
// jsonb groups (labels, hours, door, pass, messages) that are merged over these defaults
// on read, so a new setting never needs a migration and old rows keep working.

export const LOUNGE_TERMS_VERSION = 1
/** Shown to the owner once, before the module can be used. Their structure, their responsibility. */
export const LOUNGE_TERMS_TEXT =
  "I run this lounge for adults only and I am responsible for how it is set up and operated, including " +
  "membership fees, who may enter, and compliance with all laws that apply to me. I will not use this " +
  "system to sell or advertise cannabis or to take payments for it. I will keep member records private."

// ---- shapes -----------------------------------------------------------------

export type CheckMode = "required" | "warn" | "off"

export interface LoungeLabels {
  member: string
  members: string
  pod: string
  zone: string
}

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
export const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
export interface DayHours { open: string; close: string }
export type LoungeHours = Record<Weekday, DayHours | null>

export interface LoungeDoor {
  /** Membership active (not expired / suspended). */
  membership: CheckMode
  /** House rules signed at the current version. */
  rules: CheckMode
  /** Ban / hold list. Never "off". */
  bans: "required" | "warn"
  guestsAllowed: boolean
  guestNeedsId: boolean
  guestMustArriveWithMember: boolean
  entryQr: boolean
  entryPhone: boolean
  entryWalkin: boolean
  /** Minutes a member can re-enter without a new check-in. 0 = off. */
  reentryMinutes: number
  /** Show "Renew soon" this many days before expiry. */
  renewWarnDays: number
  /** Staff may override a failed check, with a reason that is logged. */
  allowOverride: boolean
  refusalReasons: string[]
  checkInLabel: string
  refuseLabel: string
}

export type PassLayout = "classic" | "modern"
export type PassHeader = "gradient" | "solid" | "light"
export type QrMode = "static" | "refresh"
export type IdVerification = "in_person" | "pre_approval"

export interface LoungePass {
  memberIdTicket: boolean
  dayPassTicket: boolean
  guestPassTicket: boolean
  layout: PassLayout
  headerStyle: PassHeader
  /** #rrggbb or null = shop brand colour. */
  brandColour: string | null
  eyebrow: string
  footer: string
  showTier: boolean
  showMemberSince: boolean
  showVisits: boolean
  qrMode: QrMode
  idVerification: IdVerification
  /** WhatsApp menu actions the member sees. */
  waMyId: boolean
  waRenew: boolean
  waInviteGuest: boolean
  waLeave: boolean
}

export interface LoungeMessages {
  welcome: string
  pending: string
  approved: string
  renewalDue: string
  expired: string
  /** Sent when a session is nearly over. {minutes} is replaced with the minutes left. */
  timeNearlyUp: string
}

export interface LoungeFloor {
  /** Length of a new session, minutes. */
  defaultMinutes: number
  /** One "extend" adds this many minutes. */
  extendStepMinutes: number
  maxExtensions: number
  /** Sessions one visit (door check-in) may have. */
  maxSessionsPerVisit: number
  /** The pod flashes when this many minutes are left. 0 = no warning. */
  warnMinutes: number
  /** Staff prompt to check on the guests every this many hours. 0 = off. */
  timeCheckHours: number
  /** A pod must be sanitised before the next guest. */
  requireSanitise: boolean
  /** All checklist items must be ticked to mark a pod sanitised. */
  requireAllChecklistItems: boolean
  cleaningChecklist: string[]
  /** false shows initials only on the floor screen. */
  showNames: boolean
  sortBy: "code" | "urgency"
  /** Send the member a WhatsApp message when the "warn" time is reached. */
  reminderEnabled: boolean
  /** What staff go through when closing the lounge for the night. */
  closingChecklist: string[]
  /** All closing items must be ticked to close. */
  requireAllClosingItems: boolean
  /** Charge for pod time (hourly rate on the pod or its zone). false = pods are free and only hire items are billed. */
  billPodTime: boolean
  /** Pod time is charged in blocks of this many minutes, rounded up. */
  billingIncrementMinutes: number
  /** Staying past the booked end by more than this many minutes charges the time actually used. */
  overtimeGraceMinutes: number
  /** "booked": leaving early still pays the booked time. "used": pays only the time used. */
  billEarlyEnd: "booked" | "used"
  /** A higher rate in busy hours. The multiplier is fixed when a session starts. */
  peakEnabled: boolean
  peakDays: Weekday[]
  /** "HH:MM". A window that ends before it starts runs past midnight (20:00 to 02:00). */
  peakFrom: string
  peakTo: string
  /** 1 to 5, e.g. 1.5 = rate plus half. */
  peakMultiplier: number
  /** WhatsApp numbers (digits with country code) that get the report when the lounge closes. */
  closingReportPhones: string[]
}

export interface LoungeSettings {
  termsAcceptedAt: string | null
  minAge: number
  capacity: number | null
  blockAtCapacity: boolean
  /** "HH:MM" or null. */
  lastCall: string | null
  retentionDays: number
  /** How Member IDs start, e.g. "M" gives M0007. 1-5 letters, digits or dashes, stored in capitals. */
  idPrefix: string
  rulesText: string
  rulesVersion: number
  labels: LoungeLabels
  hours: LoungeHours
  door: LoungeDoor
  pass: LoungePass
  messages: LoungeMessages
  floor: LoungeFloor
}

// ---- defaults (kept neutral on purpose: these are sent over WhatsApp) -------------

export const DEFAULT_LABELS: LoungeLabels = { member: "Member", members: "Members", pod: "Pod", zone: "Zone" }

const OPEN_EVENINGS: DayHours = { open: "18:00", close: "00:00" }
export const DEFAULT_HOURS: LoungeHours = {
  mon: null, tue: OPEN_EVENINGS, wed: OPEN_EVENINGS, thu: OPEN_EVENINGS, fri: OPEN_EVENINGS, sat: OPEN_EVENINGS, sun: null,
}

export const DEFAULT_REFUSAL_REASONS = ["No valid ID", "Membership not active", "House rules not signed", "Lounge full", "Other"]

export const DEFAULT_DOOR: LoungeDoor = {
  membership: "required",
  rules: "required",
  bans: "required",
  guestsAllowed: true,
  guestNeedsId: true,
  guestMustArriveWithMember: true,
  entryQr: true,
  entryPhone: true,
  entryWalkin: true,
  reentryMinutes: 30,
  renewWarnDays: 14,
  allowOverride: true,
  refusalReasons: DEFAULT_REFUSAL_REASONS,
  checkInLabel: "Check in",
  refuseLabel: "Refuse entry",
}

export const DEFAULT_PASS: LoungePass = {
  memberIdTicket: true,
  dayPassTicket: false,
  guestPassTicket: false,
  layout: "modern",
  headerStyle: "gradient",
  brandColour: null,
  eyebrow: "Member ID",
  footer: "Show this at the door. Adults only.",
  showTier: true,
  showMemberSince: true,
  showVisits: false,
  qrMode: "static",
  idVerification: "in_person",
  waMyId: true,
  waRenew: true,
  waInviteGuest: false,
  waLeave: true,
}

export const DEFAULT_MESSAGES: LoungeMessages = {
  welcome: "Welcome! Reply with your full name to start your membership.",
  pending: "Thanks. Your Member ID is ready. Please bring your ID on your first visit so we can activate it.",
  approved: "You're all set. Your Member ID is active.",
  renewalDue: "Your membership ends soon. Reply RENEW to keep your Member ID active.",
  expired: "Your membership has ended. Reply RENEW to start again.",
  timeNearlyUp: "Your session ends in about {minutes} minutes. Ask a team member if you'd like more time.",
}

export const DEFAULT_CLEANING_CHECKLIST = ["Wipe surfaces", "Fresh mouthpiece", "Equipment cleaned and dried", "Bin emptied"]

export const DEFAULT_CLOSING_CHECKLIST = ["Everyone has left", "Equipment cleaned and stored", "Bins emptied", "Takings counted and secured", "Doors locked and alarm set"]

export const DEFAULT_FLOOR: LoungeFloor = {
  defaultMinutes: 120,
  extendStepMinutes: 30,
  maxExtensions: 2,
  maxSessionsPerVisit: 2,
  warnMinutes: 15,
  timeCheckHours: 2,
  requireSanitise: true,
  requireAllChecklistItems: true,
  cleaningChecklist: DEFAULT_CLEANING_CHECKLIST,
  showNames: true,
  sortBy: "code",
  reminderEnabled: true,
  closingChecklist: DEFAULT_CLOSING_CHECKLIST,
  requireAllClosingItems: true,
  billPodTime: false,
  billingIncrementMinutes: 15,
  overtimeGraceMinutes: 5,
  billEarlyEnd: "booked",
  peakEnabled: false,
  peakDays: ["fri", "sat"],
  peakFrom: "20:00",
  peakTo: "02:00",
  peakMultiplier: 1.5,
  closingReportPhones: [],
}

export const DEFAULT_LOUNGE_SETTINGS: LoungeSettings = {
  termsAcceptedAt: null,
  minAge: 18,
  capacity: null,
  blockAtCapacity: true,
  lastCall: null,
  retentionDays: 90,
  idPrefix: "M",
  rulesText: "",
  rulesVersion: 1,
  labels: DEFAULT_LABELS,
  hours: DEFAULT_HOURS,
  door: DEFAULT_DOOR,
  pass: DEFAULT_PASS,
  messages: DEFAULT_MESSAGES,
  floor: DEFAULT_FLOOR,
}

// ---- limits -----------------------------------------------------------------

export const LABEL_MAX = 20
export const EYEBROW_MAX = 30
export const FOOTER_MAX = 120
export const MESSAGE_MAX = 300
export const RULES_MAX = 4000
export const REASON_MAX = 40
export const REASONS_MAX_COUNT = 10
export const BUTTON_LABEL_MAX = 24
const HEX = /^#[0-9a-fA-F]{6}$/
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

// ---- tolerant readers (DB json -> typed, falling back to defaults) -----------------

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {})
const str = (v: unknown, d: string, max: number): string => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : d)
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d)
const int = (v: unknown, d: number, min: number, max: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : d
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d)

export function readLabels(raw: unknown): LoungeLabels {
  const o = obj(raw)
  return {
    member: str(o.member, DEFAULT_LABELS.member, LABEL_MAX),
    members: str(o.members, DEFAULT_LABELS.members, LABEL_MAX),
    pod: str(o.pod, DEFAULT_LABELS.pod, LABEL_MAX),
    zone: str(o.zone, DEFAULT_LABELS.zone, LABEL_MAX),
  }
}

export function readHours(raw: unknown): LoungeHours {
  const o = obj(raw)
  const out = { ...DEFAULT_HOURS }
  for (const d of WEEKDAYS) {
    if (!(d in o)) continue
    const v = o[d]
    if (v === null) { out[d] = null; continue }
    const day = obj(v)
    if (typeof day.open === "string" && HHMM.test(day.open) && typeof day.close === "string" && HHMM.test(day.close)) {
      out[d] = { open: day.open, close: day.close }
    }
  }
  return out
}

export function readDoor(raw: unknown): LoungeDoor {
  const o = obj(raw)
  const d = DEFAULT_DOOR
  const reasons = Array.isArray(o.refusalReasons)
    ? o.refusalReasons.filter((r): r is string => typeof r === "string" && r.trim().length > 0 && r.length <= REASON_MAX).slice(0, REASONS_MAX_COUNT)
    : []
  return {
    membership: pick(o.membership, ["required", "warn", "off"], d.membership),
    rules: pick(o.rules, ["required", "warn", "off"], d.rules),
    bans: pick(o.bans, ["required", "warn"], d.bans),
    guestsAllowed: bool(o.guestsAllowed, d.guestsAllowed),
    guestNeedsId: bool(o.guestNeedsId, d.guestNeedsId),
    guestMustArriveWithMember: bool(o.guestMustArriveWithMember, d.guestMustArriveWithMember),
    entryQr: bool(o.entryQr, d.entryQr),
    entryPhone: bool(o.entryPhone, d.entryPhone),
    entryWalkin: bool(o.entryWalkin, d.entryWalkin),
    reentryMinutes: int(o.reentryMinutes, d.reentryMinutes, 0, 240),
    renewWarnDays: int(o.renewWarnDays, d.renewWarnDays, 0, 60),
    allowOverride: bool(o.allowOverride, d.allowOverride),
    refusalReasons: reasons.length > 0 ? reasons : d.refusalReasons,
    checkInLabel: str(o.checkInLabel, d.checkInLabel, BUTTON_LABEL_MAX),
    refuseLabel: str(o.refuseLabel, d.refuseLabel, BUTTON_LABEL_MAX),
  }
}

export function readPass(raw: unknown): LoungePass {
  const o = obj(raw)
  const d = DEFAULT_PASS
  return {
    memberIdTicket: bool(o.memberIdTicket, d.memberIdTicket),
    dayPassTicket: bool(o.dayPassTicket, d.dayPassTicket),
    guestPassTicket: bool(o.guestPassTicket, d.guestPassTicket),
    layout: pick(o.layout, ["classic", "modern"], d.layout),
    headerStyle: pick(o.headerStyle, ["gradient", "solid", "light"], d.headerStyle),
    brandColour: typeof o.brandColour === "string" && HEX.test(o.brandColour) ? o.brandColour : null,
    eyebrow: str(o.eyebrow, d.eyebrow, EYEBROW_MAX),
    footer: typeof o.footer === "string" && o.footer.length <= FOOTER_MAX ? o.footer : d.footer,
    showTier: bool(o.showTier, d.showTier),
    showMemberSince: bool(o.showMemberSince, d.showMemberSince),
    showVisits: bool(o.showVisits, d.showVisits),
    qrMode: pick(o.qrMode, ["static", "refresh"], d.qrMode),
    idVerification: pick(o.idVerification, ["in_person", "pre_approval"], d.idVerification),
    waMyId: bool(o.waMyId, d.waMyId),
    waRenew: bool(o.waRenew, d.waRenew),
    waInviteGuest: bool(o.waInviteGuest, d.waInviteGuest),
    waLeave: bool(o.waLeave, d.waLeave),
  }
}

export function readMessages(raw: unknown): LoungeMessages {
  const o = obj(raw)
  const d = DEFAULT_MESSAGES
  return {
    welcome: str(o.welcome, d.welcome, MESSAGE_MAX),
    pending: str(o.pending, d.pending, MESSAGE_MAX),
    approved: str(o.approved, d.approved, MESSAGE_MAX),
    renewalDue: str(o.renewalDue, d.renewalDue, MESSAGE_MAX),
    expired: str(o.expired, d.expired, MESSAGE_MAX),
    timeNearlyUp: str(o.timeNearlyUp, d.timeNearlyUp, MESSAGE_MAX),
  }
}

/** Allowed billing blocks, in minutes (same list as BILLING_BLOCKS in lounge-billing.ts, kept here so this file has no imports). */
export const BILLING_BLOCK_VALUES: readonly number[] = [1, 5, 10, 15, 30, 60]
/** WhatsApp-style number: country code first, digits only. */
export const PHONE_RE = /^\d{10,15}$/
export const REPORT_PHONES_MAX = 3
/** A member with no plan may bring this many guests per visit. */
export const NO_PLAN_GUEST_LIMIT = 1

export const CHECKLIST_ITEM_MAX = 40
export const CHECKLIST_MAX_COUNT = 10

export function readFloor(raw: unknown): LoungeFloor {
  const o = obj(raw)
  const d = DEFAULT_FLOOR
  const items = Array.isArray(o.cleaningChecklist)
    ? o.cleaningChecklist.filter((r): r is string => typeof r === "string" && r.trim().length > 0 && r.length <= CHECKLIST_ITEM_MAX).slice(0, CHECKLIST_MAX_COUNT)
    : []
  const closing = Array.isArray(o.closingChecklist)
    ? o.closingChecklist.filter((r): r is string => typeof r === "string" && r.trim().length > 0 && r.length <= CHECKLIST_ITEM_MAX).slice(0, CHECKLIST_MAX_COUNT)
    : []
  return {
    defaultMinutes: int(o.defaultMinutes, d.defaultMinutes, 15, 600),
    extendStepMinutes: int(o.extendStepMinutes, d.extendStepMinutes, 5, 240),
    maxExtensions: int(o.maxExtensions, d.maxExtensions, 0, 20),
    maxSessionsPerVisit: int(o.maxSessionsPerVisit, d.maxSessionsPerVisit, 1, 20),
    warnMinutes: int(o.warnMinutes, d.warnMinutes, 0, 120),
    timeCheckHours: int(o.timeCheckHours, d.timeCheckHours, 0, 12),
    requireSanitise: bool(o.requireSanitise, d.requireSanitise),
    requireAllChecklistItems: bool(o.requireAllChecklistItems, d.requireAllChecklistItems),
    cleaningChecklist: items.length > 0 ? items : d.cleaningChecklist,
    showNames: bool(o.showNames, d.showNames),
    sortBy: pick(o.sortBy, ["code", "urgency"], d.sortBy),
    reminderEnabled: bool(o.reminderEnabled, d.reminderEnabled),
    closingChecklist: closing.length > 0 ? closing : d.closingChecklist,
    requireAllClosingItems: bool(o.requireAllClosingItems, d.requireAllClosingItems),
    billPodTime: bool(o.billPodTime, d.billPodTime),
    billingIncrementMinutes: BILLING_BLOCK_VALUES.includes(o.billingIncrementMinutes as number) ? (o.billingIncrementMinutes as number) : d.billingIncrementMinutes,
    overtimeGraceMinutes: int(o.overtimeGraceMinutes, d.overtimeGraceMinutes, 0, 60),
    billEarlyEnd: pick(o.billEarlyEnd, ["booked", "used"], d.billEarlyEnd),
    peakEnabled: bool(o.peakEnabled, d.peakEnabled),
    peakDays: Array.isArray(o.peakDays) ? WEEKDAYS.filter((w) => (o.peakDays as unknown[]).includes(w)) : d.peakDays,
    peakFrom: typeof o.peakFrom === "string" && HHMM.test(o.peakFrom) ? o.peakFrom : d.peakFrom,
    peakTo: typeof o.peakTo === "string" && HHMM.test(o.peakTo) ? o.peakTo : d.peakTo,
    peakMultiplier: typeof o.peakMultiplier === "number" && Number.isFinite(o.peakMultiplier) && o.peakMultiplier >= 1 && o.peakMultiplier <= 5 ? Math.round(o.peakMultiplier * 100) / 100 : d.peakMultiplier,
    closingReportPhones: Array.isArray(o.closingReportPhones)
      ? o.closingReportPhones.filter((p): p is string => typeof p === "string" && PHONE_RE.test(p)).slice(0, REPORT_PHONES_MAX)
      : d.closingReportPhones,
  }
}

/** lounge_settings row -> LoungeSettings. A missing row gives the defaults. */
export function rowToLoungeSettings(row: Json | null | undefined): LoungeSettings {
  if (!row) return structuredClone(DEFAULT_LOUNGE_SETTINGS)
  const d = DEFAULT_LOUNGE_SETTINGS
  const cap = row.capacity
  const lastCall = typeof row.last_call === "string" ? row.last_call.slice(0, 5) : null
  return {
    termsAcceptedAt: typeof row.terms_accepted_at === "string" ? row.terms_accepted_at : null,
    minAge: int(row.min_age, d.minAge, 18, 99),
    capacity: typeof cap === "number" && Number.isInteger(cap) && cap >= 1 && cap <= 5000 ? cap : null,
    blockAtCapacity: bool(row.block_at_capacity, d.blockAtCapacity),
    lastCall: lastCall && HHMM.test(lastCall) ? lastCall : null,
    retentionDays: int(row.retention_days, d.retentionDays, 7, 3650),
    idPrefix: readIdPrefix(row.id_prefix),
    rulesText: typeof row.rules_text === "string" ? row.rules_text : "",
    rulesVersion: int(row.rules_version, 1, 1, 1_000_000),
    labels: readLabels(row.labels),
    hours: readHours(row.hours),
    door: readDoor(row.door),
    pass: readPass(row.pass),
    messages: readMessages(row.messages),
    floor: readFloor(row.floor),
  }
}

/** Server-side check of what the client sends. Returns the first problem, or null. */
export function validateLoungeSettings(s: LoungeSettings): string | null {
  if (!Number.isInteger(s.minAge) || s.minAge < 18 || s.minAge > 99) return "Minimum age must be 18 or more."
  if (s.capacity !== null && (!Number.isInteger(s.capacity) || s.capacity < 1 || s.capacity > 5000)) return "Capacity must be a whole number from 1 to 5000."
  if (s.lastCall !== null && !HHMM.test(s.lastCall)) return "Last call must be a time like 23:30."
  if (!Number.isInteger(s.retentionDays) || s.retentionDays < 7 || s.retentionDays > 3650) return "Keep check-in logs for 7 to 3650 days."
  if (typeof s.idPrefix !== "string" || !ID_PREFIX_RE.test(s.idPrefix.trim().toUpperCase())) return "Member ID prefix must be 1 to 5 letters, numbers or dashes (for example M or ZZ-)."
  if (s.rulesText.length > RULES_MAX) return `House rules can be up to ${RULES_MAX} characters.`
  for (const [k, v] of Object.entries(s.labels)) if (!v.trim() || v.length > LABEL_MAX) return `"${k}" must be 1 to ${LABEL_MAX} characters.`
  for (const d of WEEKDAYS) {
    const h = s.hours[d]
    if (h && (!HHMM.test(h.open) || !HHMM.test(h.close))) return "Opening hours must be times like 18:00."
  }
  const door = s.door
  if (!["required", "warn"].includes(door.bans)) return "The ban check can't be switched off."
  if (!Number.isInteger(door.reentryMinutes) || door.reentryMinutes < 0 || door.reentryMinutes > 240) return "Re-entry window is 0 to 240 minutes."
  if (!Number.isInteger(door.renewWarnDays) || door.renewWarnDays < 0 || door.renewWarnDays > 60) return "Renewal warning is 0 to 60 days."
  if (door.refusalReasons.length === 0 || door.refusalReasons.length > REASONS_MAX_COUNT) return `Keep 1 to ${REASONS_MAX_COUNT} refusal reasons.`
  if (door.refusalReasons.some((r) => !r.trim() || r.length > REASON_MAX)) return `Each refusal reason is 1 to ${REASON_MAX} characters.`
  if (!door.entryQr && !door.entryPhone && !door.entryWalkin) return "Keep at least one way to check people in."
  if (!door.checkInLabel.trim() || door.checkInLabel.length > BUTTON_LABEL_MAX || !door.refuseLabel.trim() || door.refuseLabel.length > BUTTON_LABEL_MAX) {
    return `Button wording is 1 to ${BUTTON_LABEL_MAX} characters.`
  }
  const p = s.pass
  if (p.brandColour !== null && !HEX.test(p.brandColour)) return "Pick a colour like #2f7d4f."
  if (!p.eyebrow.trim() || p.eyebrow.length > EYEBROW_MAX) return `Ticket heading is 1 to ${EYEBROW_MAX} characters.`
  if (p.footer.length > FOOTER_MAX) return `Ticket footer can be up to ${FOOTER_MAX} characters.`
  if (!p.memberIdTicket && !p.dayPassTicket && !p.guestPassTicket) return "Keep at least one ticket type switched on."
  for (const [k, v] of Object.entries(s.messages)) if (!v.trim() || v.length > MESSAGE_MAX) return `Message "${k}" must be 1 to ${MESSAGE_MAX} characters.`
  const f = s.floor
  const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
  if (!within(f.defaultMinutes, 15, 600)) return "Session length is 15 to 600 minutes."
  if (!within(f.extendStepMinutes, 5, 240)) return "Extend step is 5 to 240 minutes."
  if (!within(f.maxExtensions, 0, 20)) return "Extensions allowed is 0 to 20."
  if (!within(f.maxSessionsPerVisit, 1, 20)) return "Sessions per visit is 1 to 20."
  if (!within(f.warnMinutes, 0, 120)) return "Warn-at time is 0 to 120 minutes."
  if (!within(f.timeCheckHours, 0, 12)) return "Time check is 0 to 12 hours."
  if (f.cleaningChecklist.length === 0 || f.cleaningChecklist.length > CHECKLIST_MAX_COUNT) return `Keep 1 to ${CHECKLIST_MAX_COUNT} cleaning checklist items.`
  if (f.cleaningChecklist.some((c) => !c.trim() || c.length > CHECKLIST_ITEM_MAX)) return `Each checklist item is 1 to ${CHECKLIST_ITEM_MAX} characters.`
  if (f.closingChecklist.length === 0 || f.closingChecklist.length > CHECKLIST_MAX_COUNT) return `Keep 1 to ${CHECKLIST_MAX_COUNT} closing checklist items.`
  if (f.closingChecklist.some((c) => !c.trim() || c.length > CHECKLIST_ITEM_MAX)) return `Each closing item is 1 to ${CHECKLIST_ITEM_MAX} characters.`
  if (!BILLING_BLOCK_VALUES.includes(f.billingIncrementMinutes)) return "Billing block is 1, 5, 10, 15, 30 or 60 minutes."
  if (!within(f.overtimeGraceMinutes, 0, 60)) return "Overtime grace is 0 to 60 minutes."
  if (!["booked", "used"].includes(f.billEarlyEnd)) return "Pick how early finishes are charged."
  if (f.peakEnabled) {
    if (f.peakDays.length === 0) return "Pick at least one peak day."
    if (!HHMM.test(f.peakFrom) || !HHMM.test(f.peakTo) || f.peakFrom === f.peakTo) return "Peak hours need a start and an end time that differ."
    if (typeof f.peakMultiplier !== "number" || !Number.isFinite(f.peakMultiplier) || f.peakMultiplier < 1 || f.peakMultiplier > 5) return "Peak multiplier is 1 to 5."
  }
  if (f.closingReportPhones.length > REPORT_PHONES_MAX || f.closingReportPhones.some((p) => !PHONE_RE.test(p))) return `Report numbers: up to ${REPORT_PHONES_MAX}, digits only with the country code (for example 27721234567).`
  if (!s.messages.timeNearlyUp.includes("{minutes}")) return 'The "session nearly over" message must include {minutes}.'
  return null
}

/** True when `now` falls inside today's opening hours (handles a close past midnight). */
export function isOpenAt(hours: LoungeHours, day: Weekday, hhmm: string): boolean {
  const h = hours[day]
  if (!h) return false
  if (h.close > h.open) return hhmm >= h.open && hhmm < h.close
  return hhmm >= h.open || hhmm < h.close // e.g. 18:00 to 02:00, or to 00:00
}

// ---- plans ------------------------------------------------------------------

export type PlanPeriod = "day" | "week" | "month" | "year"
export const PLAN_PERIODS: readonly PlanPeriod[] = ["day", "week", "month", "year"]

export interface LoungePlan {
  id: string
  name: string
  description: string | null
  price: number
  period: PlanPeriod
  guestsAllowed: number
  isActive: boolean
}

export type LoungeMemberStatus = "pending" | "active" | "expired" | "suspended" | "banned" | "left"

export const ID_PREFIX_RE = /^[A-Z0-9-]{1,5}$/

/** Reads the saved prefix; anything missing or invalid falls back to "M". */
export function readIdPrefix(v: unknown): string {
  const p = typeof v === "string" ? v.trim().toUpperCase() : ""
  return ID_PREFIX_RE.test(p) ? p : "M"
}

/** Member ID as printed on the ticket: prefix + 4-digit number, e.g. M0007 or ZZ-0007. */
export function formatMemberNo(n: number, prefix: string = "M"): string {
  return `${readIdPrefix(prefix)}${String(n).padStart(4, "0")}`
}

/**
 * Turns what staff typed or scanned into a member number, or null if it isn't one.
 * Accepts "7", "0007", "M0007", "m7", "ZZ-0007" (the lounge's own prefix, any case).
 */
export function parseMemberNo(query: string, prefix: string = "M"): number | null {
  const q = query.trim().toUpperCase()
  const p = readIdPrefix(prefix)
  const rest = q.startsWith(p) ? q.slice(p.length) : q
  if (!/^\d{1,6}$/.test(rest)) return null
  // Bare digits only count as a member number when short (longer is more likely a phone number).
  if (rest === q && q.length > 4) return null
  const n = Number(rest)
  return n >= 1 ? n : null
}

// ---- permissions + members (admin screen) ------------------------------------

export interface LoungePermissions { view: boolean; operate: boolean; manage: boolean }
export const NO_LOUNGE_PERMISSIONS: LoungePermissions = { view: false, operate: false, manage: false }

/** `from` plus one plan period (month-end safe: Jan 31 + 1 month = Feb 28/29). */
export function addPeriod(from: Date, period: PlanPeriod): Date {
  const d = new Date(from.getTime())
  if (period === "day") d.setDate(d.getDate() + 1)
  else if (period === "week") d.setDate(d.getDate() + 7)
  else if (period === "year") {
    const day = d.getDate()
    d.setDate(1)
    d.setFullYear(d.getFullYear() + 1)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  } else {
    const day = d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + 1)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  return d
}

export interface LoungeMemberRow {
  id: string
  memberNo: number
  name: string
  phone: string | null
  status: LoungeMemberStatus
  planId: string | null
  planName: string | null
  idVerifiedAt: string | null
  rulesCurrent: boolean
  joinedAt: string
  expiresAt: string | null
  banReason: string | null
}

export type MemberStatusAction = "suspend" | "reinstate" | "ban" | "unban" | "leave"
export const ID_CHECK_KINDS = ["sa_id", "passport", "drivers_licence", "other"] as const
export type IdCheckKind = (typeof ID_CHECK_KINDS)[number]
export const ID_CHECK_LABEL: Record<IdCheckKind, string> = {
  sa_id: "South African ID",
  passport: "Passport",
  drivers_licence: "Driver's licence",
  other: "Other photo ID",
}

// ---- door: entry checks (pure, used by the server to decide and by the screen to show) -------------

export interface DoorMemberFacts {
  status: LoungeMemberStatus
  ageConfirmed: boolean
  idVerifiedAt: string | null
  expiresAt: string | null
  rulesVersionSigned: number | null
}

export interface DoorIssue {
  code: "id" | "left" | "ban" | "hold" | "membership" | "rules" | "capacity"
  text: string
  /** true = staff may let them in anyway (with a reason, if overrides are on). */
  overridable: boolean
}

export interface DoorVerdict {
  /** Nothing blocks entry. */
  admit: boolean
  blockers: DoorIssue[]
  warnings: string[]
  checks: Array<{ label: string; state: "ok" | "warn" | "fail" }>
}

export interface DoorContext {
  insideNow: number
  partySize: number
  now: Date
  /** Local weekday and "HH:MM" in the lounge's timezone. */
  localDay: Weekday
  localHHMM: string
}

/** The age check, ban list, membership, rules and capacity, applied with the lounge's own door settings. */
export function evaluateEntry(member: DoorMemberFacts, s: LoungeSettings, ctx: DoorContext): DoorVerdict {
  const blockers: DoorIssue[] = []
  const warnings: string[] = []
  const checks: DoorVerdict["checks"] = []
  const d = s.door

  const add = (mode: CheckMode | "required" | "warn", failed: boolean, label: string, issue: DoorIssue) => {
    if (!failed) return checks.push({ label, state: "ok" })
    if (mode === "off") return checks.push({ label, state: "ok" })
    if (mode === "warn") {
      warnings.push(issue.text)
      return checks.push({ label, state: "warn" })
    }
    blockers.push(issue)
    checks.push({ label, state: "fail" })
  }

  // Age: ID checked in person. Always on, never overridable.
  const idOk = member.idVerifiedAt !== null && member.ageConfirmed
  if (idOk) checks.push({ label: `Age ${s.minAge}+ verified`, state: "ok" })
  else {
    blockers.push({ code: "id", text: "ID hasn't been checked yet", overridable: false })
    checks.push({ label: `Age ${s.minAge}+ verified`, state: "fail" })
  }

  if (member.status === "left") {
    blockers.push({ code: "left", text: "Not a member any more", overridable: false })
    checks.push({ label: "Membership active", state: "fail" })
  } else {
    const ended = member.status === "expired" || (member.expiresAt !== null && new Date(member.expiresAt).getTime() < ctx.now.getTime())
    add(d.membership, ended, "Membership active", { code: "membership", text: "Membership has ended", overridable: true })
  }

  add(d.bans, member.status === "banned", "Not banned", { code: "ban", text: "Banned", overridable: false })
  add(d.bans, member.status === "suspended", "Not on hold", { code: "hold", text: "Membership is on hold", overridable: true })

  if (s.rulesText) {
    const signed = member.rulesVersionSigned !== null && member.rulesVersionSigned >= s.rulesVersion
    add(d.rules, !signed, "House rules agreed", { code: "rules", text: "Hasn't agreed to the current house rules", overridable: true })
  }

  if (s.capacity !== null) {
    const full = ctx.insideNow + ctx.partySize > s.capacity
    if (full && s.blockAtCapacity) {
      blockers.push({ code: "capacity", text: `Full (${ctx.insideNow} of ${s.capacity} inside)`, overridable: true })
      checks.push({ label: "Room for them", state: "fail" })
    } else if (full) {
      warnings.push(`Over capacity (${ctx.insideNow} of ${s.capacity} inside)`)
      checks.push({ label: "Room for them", state: "warn" })
    } else checks.push({ label: "Room for them", state: "ok" })
  }

  if (!isOpenAt(s.hours, ctx.localDay, ctx.localHHMM)) warnings.push("Outside today's opening hours")
  if (s.lastCall && isOpenAt(s.hours, ctx.localDay, ctx.localHHMM) && ctx.localHHMM >= s.lastCall && ctx.localHHMM < "23:59") {
    // last call only means something before midnight rollover; after that staff already know
    warnings.push(`Past last call (${s.lastCall})`)
  }
  if (member.expiresAt && d.renewWarnDays > 0) {
    const left = new Date(member.expiresAt).getTime() - ctx.now.getTime()
    if (left > 0 && left <= d.renewWarnDays * 86_400_000) warnings.push("Membership ends soon, remind them to renew")
  }

  return { admit: blockers.length === 0, blockers, warnings, checks }
}

// ---- door: lookup shapes shared by server and screen -------------------------------------

export interface DoorMember {
  id: string
  memberNo: number
  name: string
  phone: string | null
  status: LoungeMemberStatus
  planName: string | null
  expiresAt: string | null
  idVerified: boolean
  /** Already inside right now (an open check-in). */
  insideSince: string | null
}

export interface DoorLookupOne { kind: "one"; member: DoorMember; verdict: DoorVerdict }
export interface DoorLookupMany { kind: "many"; options: Array<{ id: string; memberNo: number; name: string; phone: string | null }> }
export type DoorLookup = DoorLookupOne | DoorLookupMany | { kind: "none" }

export interface DoorGuest { id: string; name: string; phone: string | null; idKind: IdCheckKind | null; checkedInAt: string; checkedOutAt: string | null }
export interface DoorInside {
  checkinId: string; memberId: string | null; name: string; memberNo: number | null; since: string
  /** Guests of this visit (inside now and already left). */
  guests: DoorGuest[]
  /** How many guests this member's plan lets them bring on one visit. */
  guestLimit: number
}
export interface DoorState {
  insideCount: number
  capacity: number | null
  inside: DoorInside[]
  refusedToday: number
  admittedToday: number
}

export const INSIDE_WINDOW_HOURS = 16


// ---- floor: shapes shared by server and screen -------------------------------------------

export type PodStatus = "free" | "cleaning" | "out_of_service"
export type HireBilling = "per_session" | "flat"
export const HIRE_BILLINGS: readonly HireBilling[] = ["per_session", "flat"]

export interface FloorZone { id: string; name: string; smoking: boolean; sessionLimit: number | null; isActive: boolean; hourlyRate: number | null }
export interface FloorHireItem { id: string; name: string; price: number; billing: HireBilling; isActive: boolean }

export interface FloorSessionItem { id: string; name: string; unitPrice: number; qty: number }

export interface FloorSession {
  id: string
  memberId: string | null
  memberName: string
  memberNo: number | null
  partySize: number
  startedAt: string
  endsAt: string
  plannedMinutes: number
  /** Minutes added by extensions. */
  extendedMinutes: number
  extensions: number
  lastTimeCheckAt: string | null
  settledAt: string | null
  items: FloorSessionItem[]
  /** Hookahs started from this pod. Not part of `total`; unpaid ones are added to the bill on screen and settled by Mark paid. */
  hookahs: Array<{ id: string; code: string; amount: number; live: boolean; paid: boolean }>
  /** Hourly rate fixed when the session started (null = pod time not charged). */
  ratePerHour: number | null
  /** Pod time: an estimate for the booked time while running, final once ended. */
  timeCharge: number
  /** Sum of the hire items. */
  itemsTotal: number
  /** Pod time plus hire items. */
  total: number
}

export interface FloorPod {
  id: string
  code: string
  zoneId: string | null
  seats: number
  status: PodStatus
  statusNote: string | null
  isActive: boolean
  /** This pod's own hourly rate (null = uses its zone's). */
  hourlyRate: number | null
  /** The rate that applies to this pod before any peak multiplier (own, else zone's, else null). */
  baseRate: number | null
  /** The running session, if any. */
  session: FloorSession | null
  /** Ended but not yet marked paid (so the bill isn't lost when the pod goes to cleaning). */
  unsettled: FloorSession | null
}

export interface FloorInsideMember { memberId: string; checkinId: string; name: string; memberNo: number; sessionsThisVisit: number; seated: boolean; guestsInside: number }

export interface FloorState {
  zones: FloorZone[]
  pods: FloorPod[]
  items: FloorHireItem[]
  inside: FloorInsideMember[]
  serverNow: string
  /** The multiplier a session started right now would get (1 = off-peak or peak pricing off). */
  peakFactorNow: number
}

/** Money for a session's items. */
export function sessionTotal(items: FloorSessionItem[]): number {
  return Math.round(items.reduce((n, i) => n + i.unitPrice * i.qty, 0) * 100) / 100
}

/** "1h 05m" / "12m" / "0m". */
export function minutesText(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(m / 60)
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`
}


import type { NightSummary } from "./lounge-report"

// ---- closing the lounge ---------------------------------------------------------------------

export interface ClosingInfo {
  insideCount: number
  activeSessions: number
  /** Pod codes still waiting to be sanitised. */
  uncleanPods: string[]
  /** Ended sessions with a bill nobody has marked paid. */
  unpaidSessions: number
  lastClosedAt: string | null
  /** What the night looks like so far (since the last closing). */
  tonight: NightSummary | null
}

// ---- getting started + moving between Lounge pages ----------------------------------------

/** The Lounge pages a button can jump to (AdminView passes its tab setter). */
export type LoungeTab = "loungeMembers" | "loungeDoor" | "loungeFloor" | "loungeReports"

export interface SetupProgress {
  pods: number
  members: number
  checkins: number
  sessions: number
}

/** Door -> Floor hand-off: the member just checked in, so the Floor can offer them first. */
export const SEAT_HANDOFF_KEY = "zozoq.lounge.seat"
