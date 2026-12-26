// What a staff phone is sent at the door. No full phone numbers.
import type { DoorVerdict, IdCheckKind } from "@/app/admin/lounge/lounge-types"

export type DoorRules = {
  scan: boolean
  search: boolean
  walkIn: boolean
  allowOverride: boolean
  refusalReasons: string[]
  checkInLabel: string
  refuseLabel: string
  minAge: number
  hasHouseRules: boolean
}
export type Person = { id: string; memberNo: string; name: string; plan: string | null; inside: boolean; idVerified: boolean }
export type Lookup =
  | { kind: "one"; person: Person; verdict: DoorVerdict }
  | { kind: "many"; options: { id: string; memberNo: string; name: string; phoneEnd: string }[] }
  | { kind: "none" }
export type Inside = {
  insideCount: number
  capacity: number | null
  admittedToday: number
  refusedToday: number
  people: { checkinId: string; name: string; guests: number }[]
}
export type Method = "qr" | "phone" | "walkin"
export type IdKind = IdCheckKind

export type Fail = { ok: false; error: string; signedOut?: boolean }
export type Done = { ok: true } | Fail
export type Found = { ok: true; result: Lookup } | Fail
export type Loaded = { ok: true; rules: DoorRules; inside: Inside } | Fail
