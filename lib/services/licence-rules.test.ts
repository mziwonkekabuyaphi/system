import assert from "node:assert/strict"
import { test } from "node:test"

import { currentLicence, isFirstOfMonth, onLicenceBilling, sastToday, termEnd, type LicenceTerm } from "./licence-rules"

const lic = (startsOn: string, status: LicenceTerm["status"] = "active"): LicenceTerm => ({ startsOn, endsOn: termEnd(startsOn), status })

test("a term is one year, ending the day before the anniversary", () => {
  assert.equal(termEnd("2027-01-01"), "2027-12-31")
  assert.equal(termEnd("2027-03-01"), "2028-02-29")
  assert.ok(isFirstOfMonth("2027-02-01"))
  assert.ok(!isFirstOfMonth("2027-02-02"))
  assert.ok(!isFirstOfMonth("2027-13-01"))
})

test("South African day rolls over at 22:00 UTC", () => {
  assert.equal(sastToday(Date.parse("2026-12-31T22:00:00Z")), "2027-01-01")
})

test("states across the life of a licence", () => {
  const l = [lic("2027-01-01")]
  assert.equal(currentLicence(l, "2026-12-31"), null)
  assert.equal(currentLicence(l, "2027-01-01")?.state, "active")
  assert.equal(currentLicence(l, "2027-11-01")?.state, "expiring") // 60 days left
  assert.equal(currentLicence(l, "2027-12-31")?.state, "expiring") // last day still works
  assert.equal(currentLicence(l, "2028-01-01")?.state, "grace")
  assert.equal(currentLicence(l, "2028-01-30")?.state, "grace") // 30 days after
  assert.equal(currentLicence(l, "2028-01-31")?.state, "lapsed")
})

test("a paid renewal removes the warning; an unpaid one does not", () => {
  assert.equal(currentLicence([lic("2027-01-01"), lic("2028-01-01")], "2027-12-01")?.state, "active")
  assert.equal(currentLicence([lic("2027-01-01"), lic("2028-01-01", "pending")], "2027-12-01")?.state, "expiring")
  assert.equal(currentLicence([lic("2027-01-01"), lic("2028-01-01", "pending")], "2028-02-15")?.state, "lapsed")
})

test("usage billing stops from the licence start and does not come back", () => {
  const l = [lic("2027-02-01")]
  assert.equal(onLicenceBilling(l, "2027-01-01"), false) // the month before is still billed
  assert.equal(onLicenceBilling(l, "2027-02-01"), true)
  assert.equal(onLicenceBilling(l, "2029-06-01"), true)
  assert.equal(onLicenceBilling([lic("2027-02-01", "cancelled")], "2027-03-01"), false)
})

test("an upgrade: cancelled from next month stays covered until then, and the new one takes over", () => {
  const old: LicenceTerm = { ...lic("2027-01-01", "cancelled"), cancelledFrom: "2027-07-01" }
  const l = [old, lic("2027-07-01")]
  assert.equal(onLicenceBilling(l, "2027-06-01"), true)
  assert.equal(currentLicence(l, "2027-06-20")?.licence, old)
  assert.equal(currentLicence(l, "2027-07-01")?.licence.startsOn, "2027-07-01")
})

test("cancelling a renewal year puts the shop back on usage billing", () => {
  const l: LicenceTerm[] = [lic("2027-01-01"), { ...lic("2028-01-01", "cancelled"), cancelledFrom: "2028-04-01" }]
  assert.equal(onLicenceBilling(l, "2028-03-01"), true)
  assert.equal(onLicenceBilling(l, "2028-04-01"), false)
  assert.equal(currentLicence(l, "2028-05-01"), null)
})
