// lib/services/lounge-bot.ts
/**
 * Lounge on WhatsApp: join, get the Member ID (with QR), see status, renew, leave.
 * ---------------------------------------------------------------------------------
 * A self-contained front door. action-router.ts calls loungeBotService.route() once, early; it answers
 * null for everything that is not Lounge (so no other flow is ever affected), and the whole thing is
 * module-gated: a shop without the "lounge" module never gets past the first cached check.
 *
 * WHEN IT TAKES A MESSAGE (shop has the lounge module on, and the owner accepted the terms):
 *   - the customer is mid-flow (state starts with "lounge_"), or
 *   - they typed one of the few exact lounge phrases ("member id", "my id", "membership", "renew",
 *     "leave"...), or
 *   - the shop is lounge-only (none of booking, queue, shisha, events, orders on) and the customer has
 *     no other flow open: any message opens the lounge home.
 *   A bare "join" counts only for lounge-only shops, because "join" also means the walk-in queue.
 *
 * JOIN FLOW (every step is saved only at the end, nothing half-made):
 *   name (if we don't have it) -> age confirmation (minimum age from settings) -> house rules (if the shop
 *   wrote any) -> plan (if the shop has plans) -> member created as "pending" -> Member ID sent.
 * ID is checked IN PERSON at the door (or approved earlier in admin); only then does the member become
 * active (app/admin/lounge/lounge-members-actions.ts verifyMemberId), and we tell them here.
 *
 * WORDING stays neutral on purpose (Member ID, membership, the lounge's name): nothing in these messages
 * names or describes what is consumed. The shop edits the main messages in Lounge > Wording and hours.
 *
 * Words that reset the chat ("menu", "stop", "cancel"...) are left to the router: this file answers null
 * for them, so the router's own global reset runs.
 */

import { isLoungeEnabled } from "@/lib/services/plans"
import { randomUUID } from "crypto"

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { isModuleEnabled } from "@/lib/tenant/modules"
import type { IncomingMessage } from "@/lib/whatsapp/parse-webhook"
import type { ActionResult } from "@/lib/types/action"
import type { ConversationState } from "@/lib/services/state"
import { ensureCustomer, updateCustomer } from "@/lib/services/tenant-customer"
import { sendWhatsAppTextMessage } from "@/lib/whatsapp/send-message"
import { scheduleMemberIdImage } from "@/lib/whatsapp/lounge-ticket-image"
import { formatMemberNo, rowToLoungeSettings, type LoungeSettings } from "@/app/admin/lounge/lounge-types"

const S_NAME = "lounge_name"
const S_AGE = "lounge_age"
const S_RULES = "lounge_rules"
const S_PLAN = "lounge_plan"
const S_LEAVE = "lounge_leave"

const TRIGGER = /^(member|members|membership|member id|my member id|my id|become a member|join us|join the lounge|join lounge|join club|renew|renew membership|leave|leave the lounge|time left|my time|how long)$/
const RESET_WORDS = new Set(["menu", "main menu", "start over", "restart", "stop", "cancel", "back"])
const BUTTON_BODY_MAX = 900

/**
 * Yes / no from a typed or tapped answer. Local on purpose (not state.ts): the button titles here are
 * "Yes, I'm 18+", "No", "No thanks", "Yes, end it", so a prefix match is needed, and "not sure" is not a "no".
 */
function parseYesNo(answer: string): "yes" | "no" | null {
  const a = answer.trim().toLowerCase()
  if (/^(yes|y|yeah|yep|yup|sure|ok|okay|ja|ewe|yebo)\b/.test(a)) return "yes"
  if (/^(no|n|nope|nah|nee|cha)\b/.test(a)) return "no"
  return null
}

type Supa = NonNullable<ReturnType<typeof getSupabaseServerClient>>

interface Plan { id: string; name: string; price: number; period: string }
interface Config { settings: LoungeSettings; plans: Plan[]; currency: string; timeZone: string }
interface MemberRow {
  id: string
  member_no: number
  status: string
  expires_at: string | null
  rules_version_signed: number | null
  plan_id: string | null
}

const say = (reply: string, extra: Partial<ActionResult> = {}): ActionResult => ({ reply, buttons: [], nextState: null, ...extra })

// ---- loading ------------------------------------------------------------------

async function loadConfig(supabase: Supa, tenantId: string): Promise<Config> {
  const [settingsRes, plansRes, tsRes] = await Promise.all([
    supabase.from("lounge_settings").select("*").eq("tenant_id", tenantId).maybeSingle(),
    supabase
      .from("lounge_membership_plans")
      .select("id, name, price, period")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(9),
    supabase.from("tenant_settings").select("timezone, currency").eq("tenant_id", tenantId).maybeSingle(),
  ])
  const ts = tsRes.data as { timezone?: string | null; currency?: string | null } | null
  return {
    settings: rowToLoungeSettings(settingsRes.data as Record<string, unknown> | null),
    plans: ((plansRes.data ?? []) as unknown as Array<{ id: string; name: string; price: number | string; period: string }>).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      period: p.period,
    })),
    currency: ts?.currency?.trim() || "ZAR",
    timeZone: ts?.timezone?.trim() || "Africa/Johannesburg",
  }
}

async function getMember(supabase: Supa, tenantId: string, customerId: string): Promise<MemberRow | null> {
  const { data } = await supabase
    .from("lounge_members")
    .select("id, member_no, status, expires_at, rules_version_signed, plan_id")
    .eq("tenant_id", tenantId)
    .eq("customer_id", customerId)
    .maybeSingle()
  return (data as MemberRow | null) ?? null
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, minimumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

function dateText(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso))
  } catch {
    return ""
  }
}

const firstName = (name: string | null): string => (name?.trim().split(/\s+/)[0] ?? "")
const answerOf = (m: IncomingMessage): string => (m.contentSummary ?? m.text ?? "").trim().toLowerCase().replace(/\s+/g, " ")
const typedText = (m: IncomingMessage): string => (m.interactiveId ? "" : (m.text ?? m.contentSummary ?? "").trim())

function isAgree(m: IncomingMessage): boolean | null {
  const a = answerOf(m)
  if (a === "i agree" || a === "agree" || a === "agreed") return true
  const yn = parseYesNo(a)
  return yn === null ? null : yn === "yes"
}

// ---- the flow -------------------------------------------------------------------

function askName(cfg: Config): ActionResult {
  return say(cfg.settings.messages.welcome, { nextState: { state: S_NAME } })
}

function askAge(cfg: Config): ActionResult {
  const age = cfg.settings.minAge
  return { reply: `Are you ${age} or older?`, buttons: [`Yes, I'm ${age}+`, "No"], nextState: { state: S_AGE } }
}

function askRules(cfg: Config): ActionResult {
  const rules = cfg.settings.rulesText
  const question = "Do you agree to these house rules?"
  if (rules.length <= BUTTON_BODY_MAX - question.length - 4) {
    return { reply: `${rules}\n\n${question}`, buttons: ["I agree", "No thanks"], nextState: { state: S_RULES } }
  }
  // Long rules: the text first, then a short question with the buttons (WhatsApp limits button text).
  return { reply: rules, buttons: [], nextState: { state: S_RULES }, followUp: [{ reply: question, buttons: ["I agree", "No thanks"] }] }
}

function askPlan(cfg: Config): ActionResult {
  const lines = cfg.plans.map((p, i) => `${i + 1}. ${p.name}: ${money(p.price, cfg.currency)} per ${p.period}`)
  return say(`Which membership would you like? Reply with a number.\n\n${lines.join("\n")}`, {
    nextState: { state: S_PLAN, data: { planIds: cfg.plans.map((p) => p.id) } },
  })
}

/** Next step after age / rules / plan: whatever is still needed, or create the member. */
async function advance(
  supabase: Supa,
  tenantId: string,
  message: IncomingMessage,
  cfg: Config,
  progress: { rules: boolean; planId: string | null; planChosen: boolean },
): Promise<ActionResult> {
  if (cfg.settings.rulesText && !progress.rules) return askRules(cfg)
  if (cfg.plans.length > 1 && !progress.planChosen) return askPlan(cfg)
  const planId = progress.planChosen ? progress.planId : (cfg.plans[0]?.id ?? null)
  return createMember(supabase, tenantId, message, cfg, planId)
}

async function createMember(supabase: Supa, tenantId: string, message: IncomingMessage, cfg: Config, planId: string | null): Promise<ActionResult> {
  const customer = await ensureCustomer(tenantId, message.from)
  const signed = cfg.settings.rulesText ? cfg.settings.rulesVersion : null
  const now = new Date().toISOString()

  let memberId: string
  const existing = await getMember(supabase, tenantId, customer.id)
  if (existing) {
    if (existing.status !== "left") return home(supabase, tenantId, message, cfg)
    // Coming back: a fresh start with a new QR secret (the old Member ID stays dead).
    const { error } = await supabase
      .from("lounge_members")
      .update({
        status: "pending", left_at: null, plan_id: planId, age_confirmed: true, id_verified_at: null, id_verified_by: null,
        expires_at: null, rules_version_signed: signed, rules_signed_at: signed ? now : null, joined_at: now, qr_token: newToken(),
      })
      .eq("id", existing.id)
      .eq("tenant_id", tenantId)
    if (error) throw new Error(error.message)
    memberId = existing.id
  } else {
    const { data, error } = await supabase
      .from("lounge_members")
      .insert({
        tenant_id: tenantId, customer_id: customer.id, member_no: 0, plan_id: planId, status: "pending", age_confirmed: true,
        rules_version_signed: signed, rules_signed_at: signed ? now : null,
      })
      .select("id")
      .single()
    if (error) {
      if (error.code === "23505") return home(supabase, tenantId, message, cfg) // double tap: already created
      throw new Error(error.message)
    }
    memberId = (data as { id: string }).id
  }
  scheduleMemberIdImage(tenantId, memberId, message.from)
  return say(cfg.settings.messages.pending)
}

const newToken = (): string => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "")

/** Where a customer who is already known to the lounge lands. */
async function home(supabase: Supa, tenantId: string, message: IncomingMessage, cfg: Config): Promise<ActionResult> {
  const customer = await ensureCustomer(tenantId, message.from)
  const member = await getMember(supabase, tenantId, customer.id)
  const msgs = cfg.settings.messages
  const name = firstName(customer.name)
  const hi = name ? `Hi ${name}. ` : ""

  if (!member || member.status === "left") {
    if (!customer.name) return askName(cfg)
    return askAge(cfg)
  }

  const expired = member.status === "expired" || (member.status === "active" && member.expires_at !== null && new Date(member.expires_at).getTime() < Date.now())
  if (member.status === "banned" || member.status === "suspended") {
    return say("Sorry, we can't help with that here. Please speak to the team at the lounge.")
  }
  if (expired) {
    return say(`${hi}${msgs.expired}`, cfg.settings.pass.waRenew ? { buttons: ["Renew"] } : {})
  }
  if (member.status === "pending") {
    scheduleMemberIdImage(tenantId, member.id, message.from)
    return say(`${hi}${msgs.pending}`)
  }

  // Active.
  if (!cfg.settings.pass.waMyId) return say(`${hi}Your membership is active. Show your Member ID at the door.`)
  if (cfg.settings.pass.qrMode === "refresh") {
    // A new secret each time: an old screenshot stops working the moment a fresh code is issued.
    await supabase.from("lounge_members").update({ qr_token: newToken() }).eq("id", member.id).eq("tenant_id", tenantId)
  }
  scheduleMemberIdImage(tenantId, member.id, message.from)
  const until = member.expires_at ? ` It's valid until ${dateText(member.expires_at, cfg.timeZone)}.` : ""
  return say(`${hi}Here is your Member ID (${formatMemberNo(member.member_no, cfg.settings.idPrefix)}).${until}`)
}

async function leaveAsk(supabase: Supa, tenantId: string, message: IncomingMessage, cfg: Config): Promise<ActionResult> {
  if (!cfg.settings.pass.waLeave) return say("To end your membership, please speak to the team at the lounge.")
  const customer = await ensureCustomer(tenantId, message.from)
  const member = await getMember(supabase, tenantId, customer.id)
  if (!member || member.status === "left") return say("You don't have an active membership with us.")
  return { reply: "Do you want to end your membership? Your Member ID will stop working.", buttons: ["Yes, end it", "No"], nextState: { state: S_LEAVE } }
}

/** "time left": how long the member's running session has. Inbound, so it always reaches them. */
async function timeLeft(supabase: Supa, tenantId: string, message: IncomingMessage): Promise<ActionResult> {
  const customer = await ensureCustomer(tenantId, message.from)
  const member = await getMember(supabase, tenantId, customer.id)
  if (!member) return say("You don't have a session running right now.")
  const { data } = await supabase
    .from("lounge_sessions")
    .select("ends_at")
    .eq("tenant_id", tenantId)
    .eq("member_id", member.id)
    .eq("status", "active")
    .maybeSingle()
  const endsAt = (data as { ends_at?: string } | null)?.ends_at
  if (!endsAt) return say("You don't have a session running right now.")
  const left = Math.round((new Date(endsAt).getTime() - Date.now()) / 60_000)
  if (left <= 0) return say("Your session time is up. Ask a team member if you'd like more time.")
  return say(`You have about ${left} ${left === 1 ? "minute" : "minutes"} left.`)
}

function renewReply(cfg: Config): ActionResult {
  if (!cfg.settings.pass.waRenew) return say("To renew, please speak to the team at the lounge.")
  return say("To renew, please see the team at the lounge. Your Member ID stays the same.")
}

// ---- entry point ------------------------------------------------------------------

async function isLoungeOnly(tenantId: string): Promise<boolean> {
  const others = await Promise.all(["booking", "queue", "shisha", "events", "orders"].map((k) => isModuleEnabled(tenantId, k)))
  return !others.some(Boolean)
}

async function handleState(supabase: Supa, tenantId: string, state: ConversationState, message: IncomingMessage, cfg: Config): Promise<ActionResult | null> {
  const a = answerOf(message)
  if (RESET_WORDS.has(a)) return null // the router's own reset runs

  switch (state.state) {
    case S_NAME: {
      const name = typedText(message).replace(/\s+/g, " ")
      if (message.type !== "text" || !name || name.length < 2 || name.length > 60 || !/\p{L}/u.test(name)) {
        return say(`Please type your full name as a message.\n\n${cfg.settings.messages.welcome}`, { nextState: state })
      }
      await updateCustomer(tenantId, message.from, { name })
      return askAge(cfg)
    }
    case S_AGE: {
      const yn = parseYesNo(a.replace(/^yes, i'm \d+\+$/, "yes"))
      if (yn === null) return { ...askAge(cfg), reply: `Please tap a button.\n\nAre you ${cfg.settings.minAge} or older?` }
      if (yn === "no") return say(`Sorry, you need to be ${cfg.settings.minAge} or older to join.`)
      return advance(supabase, tenantId, message, cfg, { rules: false, planId: null, planChosen: false })
    }
    case S_RULES: {
      const agree = isAgree(message)
      if (agree === null) return { ...askRules(cfg), reply: `Please tap a button.\n\n${cfg.settings.rulesText}` }
      if (!agree) return say("No problem. You need to agree to the house rules to join. Message us again any time.")
      return advance(supabase, tenantId, message, cfg, { rules: true, planId: null, planChosen: false })
    }
    case S_PLAN: {
      const ids = Array.isArray(state.data?.planIds) ? (state.data?.planIds as unknown[]).filter((x): x is string => typeof x === "string") : []
      const n = Number(a)
      if (!Number.isInteger(n) || n < 1 || n > ids.length) return { ...askPlan(cfg), reply: `Please reply with a number from 1 to ${ids.length}.` }
      // Only a plan that is still on offer; otherwise ask again with the current list.
      if (!cfg.plans.some((p) => p.id === ids[n - 1])) return askPlan(cfg)
      return createMember(supabase, tenantId, message, cfg, ids[n - 1])
    }
    case S_LEAVE: {
      const yn = parseYesNo(a.replace(/^yes, end it$/, "yes"))
      if (yn === null) return { reply: "Do you want to end your membership?", buttons: ["Yes, end it", "No"], nextState: state }
      if (yn === "no") return say("Okay, your membership stays as it is.")
      const customer = await ensureCustomer(tenantId, message.from)
      await supabase
        .from("lounge_members")
        .update({ status: "left", left_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("customer_id", customer.id)
      return say("Your membership has ended. Message us any time if you'd like to join again.")
    }
    default:
      return null
  }
}

async function route(tenantId: string, state: ConversationState | null, message: IncomingMessage): Promise<ActionResult | null> {
  const inLounge = Boolean(state?.state.startsWith("lounge_"))
  const text = answerOf(message)
  const typedTrigger = !message.interactiveId && TRIGGER.test(text)
  const isRenewTap = text === "renew" && Boolean(message.interactiveId)
  // Cheap exit for every non-lounge message: no database work unless one of these is true or the shop might be lounge-only.
  if (!(await isModuleEnabled(tenantId, "lounge"))) return null
  const db = getSupabaseServerClient()
  if (!db || !(await isLoungeEnabled(db, tenantId))) return null

  const bareJoin = !message.interactiveId && text === "join"
  if (!inLounge && !typedTrigger && !isRenewTap && !bareJoin) {
    // Lounge-only shop: any message with no other flow open opens the lounge home.
    if (state !== null || !(await isLoungeOnly(tenantId))) return null
  }
  if (bareJoin && !inLounge && !(await isLoungeOnly(tenantId))) return null // "join" means the queue here

  const supabase = getSupabaseServerClient()
  if (!supabase) return null
  try {
    const cfg = await loadConfig(supabase, tenantId)
    if (!cfg.settings.termsAcceptedAt) return say("Sorry, this isn't available right now.")

    if (inLounge && state) return await handleState(supabase, tenantId, state, message, cfg)
    if (text === "time left" || text === "my time" || text === "how long") return await timeLeft(supabase, tenantId, message)
    if (text === "renew" || text === "renew membership") return renewReply(cfg)
    if (text === "leave" || text === "leave the lounge") return await leaveAsk(supabase, tenantId, message, cfg)
    return await home(supabase, tenantId, message, cfg)
  } catch (err) {
    console.error("[lounge-bot] failed", { tenantId, error: err instanceof Error ? err.message : String(err) })
    return say("Sorry, something went wrong. Please try again in a moment.")
  }
}

export const loungeBotService = { route }

/**
 * Called after staff verify a member's ID: tells the member they are active and sends the fresh Member ID.
 * Best-effort (a message outside WhatsApp's 24-hour window can be refused; the member can always type "my id").
 */
export async function notifyMemberActivated(tenantId: string, memberId: string): Promise<void> {
  try {
    const supabase = getSupabaseServerClient()
    if (!supabase) return
    const { data } = await supabase
      .from("lounge_members")
      .select("id, tenant_customers(phone)")
      .eq("tenant_id", tenantId)
      .eq("id", memberId)
      .maybeSingle()
    const row = data as unknown as { tenant_customers: { phone: string | null } | { phone: string | null }[] | null } | null
    const c = Array.isArray(row?.tenant_customers) ? row?.tenant_customers[0] : row?.tenant_customers
    const phone = c?.phone
    if (!phone) return
    const cfg = await loadConfig(supabase, tenantId)
    await sendWhatsAppTextMessage(tenantId, phone, cfg.settings.messages.approved)
    scheduleMemberIdImage(tenantId, memberId, phone, "Your Member ID")
  } catch (err) {
    console.warn("[lounge-bot] activation message not sent", { tenantId, memberId, error: err instanceof Error ? err.message : String(err) })
  }
}
