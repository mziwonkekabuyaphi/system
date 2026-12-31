// app/platform/licences/actions.ts — issue, cancel and price yearly Events licences.
// Server actions are public endpoints, so requirePlatformAdmin() runs FIRST in every one.
"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePlatformAdmin } from "@/lib/sales/auth"
import { LICENCE_FEATURES, cancelLicence, countGateDevices, issueLicence } from "@/lib/services/event-licence"
import { getSupabaseServerClient } from "@/lib/supabase/admin"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PATH = "/platform/licences"

function fail(message: string): never {
  redirect(`${PATH}?error=${encodeURIComponent(message)}`)
}

async function ctx() {
  await requirePlatformAdmin()
  const supabase = getSupabaseServerClient()
  if (!supabase) fail("Supabase isn't configured.")
  return supabase
}

/** "11900" or "11900,50" rands -> cents. null when left empty. */
function rands(formData: FormData, name: string, label: string): number | null {
  const raw = String(formData.get(name) ?? "").trim().replace(",", ".")
  if (raw === "") return null
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) fail(`${label} must be an amount in rands, 0 or more.`)
  return Math.round(n * 100)
}

function whole(formData: FormData, name: string, label: string, max: number): number {
  const n = Number(String(formData.get(name) ?? "").trim())
  if (!Number.isInteger(n) || n < 1 || n > max) fail(`${label} must be a whole number from 1 to ${max}.`)
  return n
}

export async function issueLicenceAction(formData: FormData): Promise<void> {
  const supabase = await ctx()
  const tenantId = String(formData.get("tenantId") ?? "")
  const editionKey = String(formData.get("editionKey") ?? "")
  const month = String(formData.get("startMonth") ?? "")
  if (!UUID.test(tenantId)) fail("Choose a shop.")
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail("Choose a start month.")
  const price = rands(formData, "price", "Price")

  let number = ""
  try {
    if ((await countGateDevices(supabase, tenantId)) === 0 && formData.get("gatesAck") !== "on") {
      throw new Error("This shop has no paired gate phones, and a licence requires pairing. Tick the box to confirm they will pair before their next scan.")
    }
    number = (await issueLicence(supabase, { tenantId, editionKey, startsOn: `${month}-01`, priceCents: price })).licenceNo
  } catch (e) {
    fail(e instanceof Error ? e.message : "Couldn't issue the licence.")
  }
  revalidatePath(PATH)
  redirect(`${PATH}?done=${encodeURIComponent(`Licence ${number} issued.`)}`)
}

export async function cancelLicenceAction(formData: FormData): Promise<void> {
  const supabase = await ctx()
  const id = String(formData.get("id") ?? "")
  if (!UUID.test(id)) fail("Invalid licence.")
  if (formData.get("confirm") !== "on") fail("Tick “confirm” to cancel a licence.")
  try {
    await cancelLicence(supabase, id)
  } catch (e) {
    fail(e instanceof Error ? e.message : "Couldn't cancel the licence.")
  }
  revalidatePath(PATH)
  redirect(`${PATH}?done=${encodeURIComponent("Licence cancelled.")}`)
}

export async function setAutoRenewAction(formData: FormData): Promise<void> {
  const supabase = await ctx()
  const id = String(formData.get("id") ?? "")
  if (!UUID.test(id)) fail("Invalid licence.")
  const { error } = await supabase.from("event_licences").update({ auto_renew: formData.get("autoRenew") === "true" }).eq("id", id)
  if (error) fail(error.message)
  revalidatePath(PATH)
}

/** Changes what NEW licences and the public pricing page use. Signed licences keep their own terms. */
export async function saveEditionAction(formData: FormData): Promise<void> {
  const supabase = await ctx()
  const key = String(formData.get("key") ?? "")
  const name = String(formData.get("name") ?? "").trim()
  if (!name || name.length > 40) fail("Give the edition a name of up to 40 characters.")
  const price = rands(formData, "price", "Yearly price")
  if (price === null) fail("Enter the yearly price.")
  const { error } = await supabase
    .from("event_licence_editions")
    .update({
      name,
      annual_price_cents: price,
      max_gate_devices: whole(formData, "maxGates", "Gate devices", 20),
      max_staff: whole(formData, "maxStaff", "Staff", 10000),
      features: LICENCE_FEATURES.map((f) => f.key).filter((k) => formData.get(`feature_${k}`) === "on"),
      is_active: formData.get("isActive") === "on",
    })
    .eq("key", key)
  if (error) fail(error.message)
  revalidatePath(PATH)
  revalidatePath("/events", "layout")
  redirect(`${PATH}?done=${encodeURIComponent(`${name} saved.`)}`)
}
