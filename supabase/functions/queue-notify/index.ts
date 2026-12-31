import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Called server-to-server by the queue_entries triggers (via notify_queue_entry()).
// Auth is a shared secret from Vault in the x-webhook-secret header, not a user JWT.
//
// HOW A MESSAGE IS SENT
//   * Tenant switched this message off (whatsapp_templates.enabled = false) -> nothing is sent.
//   * Customer messaged this shop in the last 24h -> free-form text (the "session window"), same wording as the template.
//   * Otherwise (kiosk customers etc.)            -> the tenant's Meta-APPROVED template, but only if the customer opted in.
//   * Anything else                               -> nothing is sent, and whatsapp_send_log says why.
//
// SMS (Settings > SMS Settings, per message): "both" sends an SMS as well, "sms" sends only the SMS (WhatsApp is tried
// if the SMS can't go), "fallback" sends an SMS when WhatsApp can't (no connection, outside 24h without opt-in or an
// approved template, or the send fails). A WhatsApp message the shop switched off has no fallback; "sms" and "both"
// still send the SMS. SMS attempts are in sms_send_log. The SMS part is a copy of lib/sms in the app.

const GRAPH_VERSION = "v23.0";
const WINDOW_MS = 23.5 * 60 * 60 * 1000; // a little under 24h so we never race the cut-off
const DEFAULT_COUNTRY_CODE = "27"; // South Africa: used to turn 0635713652 into 27635713652
// Keep in step with TICKET_NUMBER_DIGITS in lib/services/ticket-format.ts (the app prints Q0007, so the message must too).
const TICKET_DIGITS = 4;

// WHERE THE NUMBERS COME FROM
// The people-ahead / wait in a message must match what the customer sees on the tracking page, the join reply and the
// admin queue screen: all of those come from getQueueSimulation() in the app (staff count, people being served, service
// durations, priority mode). So this function asks the app (POST /api/queue/notify-numbers) instead of using the rough
// SQL estimate that arrives in the webhook payload. The SQL numbers are kept ONLY as a fallback: if the app is not
// configured, is down or is slow, the message still goes out, just with the old estimate.
//   Edge Function secrets:  APP_BASE_URL (e.g. https://app.example.com)   QUEUE_NOTIFY_APP_SECRET (same value as the app's env var)
const APP_NUMBERS_TIMEOUT_MS = 4000;
// joinQueue() links the entry's services a moment AFTER the insert that fires this webhook; without a short wait the app
// would size a multi-service visit as a single service.
const JOINED_SETTLE_MS = 1500;

type Reason = "joined" | "position_update" | "called";
const TEMPLATE_FOR: Record<Reason, string> = {
  joined: "queue_joined",
  position_update: "queue_almost_turn",
  called: "queue_called",
};

// Used only when the tenant has no whatsapp_templates row yet (keeps in-window messages working).
const DEFAULTS: Record<string, { body: string; variables: string[] }> = {
  queue_joined: {
    body: "Hi {{1}}, you're in the queue at {{2}} for {{3}}. Your ticket is {{4}}. There are {{5}} ahead of you, with an estimated wait of {{6}} minutes. We'll message you when it's nearly your turn.",
    variables: ["customer_name", "business_name", "service_name", "ticket", "people_ahead", "wait_minutes"],
  },
  queue_almost_turn: {
    body: "Hi {{1}}, you're nearly up at {{2}}. There are {{3}} ahead of you, so please make your way to us now.",
    variables: ["customer_name", "business_name", "people_ahead"],
  },
  queue_called: {
    body: "Hi {{1}}, it's your turn at {{2}}. Ticket {{3}}, please come to the front now.",
    variables: ["customer_name", "business_name", "ticket"],
  },
};

export interface AppNumbers {
  position_ahead: number;
  estimated_wait_minutes: number;
}

/** The app's own numbers for this entry, or null on ANY problem (not configured, timeout, non-200, bad shape). Never throws. */
export async function fetchAppNumbers(
  queueEntryId: string,
  reason: Reason,
  env: { baseUrl?: string; secret?: string },
  doFetch: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<AppNumbers | null> {
  const base = (env.baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!base || !env.secret) return null;
  try {
    if (reason === "joined") await sleep(JOINED_SETTLE_MS);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), APP_NUMBERS_TIMEOUT_MS);
    try {
      const resp = await doFetch(`${base}/api/queue/notify-numbers`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-queue-secret": env.secret },
        body: JSON.stringify({ queue_entry_id: queueEntryId }),
        signal: ctl.signal,
      });
      if (!resp.ok) {
        console.error(`app numbers: HTTP ${resp.status}, using the SQL estimate`);
        return null;
      }
      const j = await resp.json();
      const ahead = Number(j?.position_ahead);
      const wait = Number(j?.estimated_wait_minutes);
      if (!Number.isFinite(ahead) || ahead < 0 || !Number.isFinite(wait) || wait < 0) return null;
      return { position_ahead: Math.round(ahead), estimated_wait_minutes: wait };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.error("app numbers failed, using the SQL estimate:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Db = ReturnType<typeof createClient<any>>;
type SmsChannel = "off" | "fallback" | "both" | "sms";
type SmsAccount = { provider: string; client_id: string; api_secret: string };

// Same defaults as lib/sms/events.ts.
const SMS_SUGGESTED: Record<string, SmsChannel> = { queue_joined: "off", queue_almost_turn: "off", queue_called: "fallback" };

/** "off" whenever anything is unclear, so WhatsApp carries on as before. */
async function smsChannel(db: Db, tenantId: string, event: string): Promise<SmsChannel> {
  const { data, error } = await db.from("tenant_sms_settings").select("enabled, rules").eq("tenant_id", tenantId).maybeSingle();
  if (error || !data || data.enabled !== true) return "off";
  const rule = (data.rules as Record<string, string> | null)?.[event];
  return rule === "off" || rule === "both" || rule === "sms" || rule === "fallback" ? rule : SMS_SUGGESTED[event] ?? "off";
}

/** Hands one SMS to the shop's provider. A copy of lib/sms/smsportal.ts and bulksms.ts. Never throws. */
async function postSms(c: SmsAccount, to: string, text: string, reference: string): Promise<{ ok: boolean; detail: string; messageId: string | null }> {
  const bulk = c.provider === "bulksms";
  const name = bulk ? "BulkSMS" : "SMSPortal";
  try {
    const res = await fetch(bulk ? "https://api.bulksms.com/v1/messages?auto-unicode=true" : "https://rest.smsportal.com/v3/BulkMessages", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${c.client_id}:${c.api_secret}`)}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(
        bulk
          ? { to: `+${to}`, body: text, userSuppliedId: reference.replace(/-/g, "").slice(0, 20) }
          : { messages: [{ destination: to, content: text, customerId: reference }] },
      ),
      signal: AbortSignal.timeout(8_000),
    });
    const body = await res.json().catch(() => null);
    const first = bulk && Array.isArray(body) ? body[0] : null;
    const ok = res.ok && (bulk
      ? !!first && first.status?.type !== "FAILED"
      : !!body && body.messages !== 0 && !(body.errorReport?.faults?.length > 0));
    const id = bulk ? first?.id : body?.eventId;
    return { ok, detail: ok ? "" : `${name} did not accept it (${res.status})`, messageId: ok && id != null ? String(id) : null };
  } catch {
    return { ok: false, detail: `${name} didn't answer`, messageId: null };
  }
}

/** true = this SMS went (now or on an earlier call). Never throws. */
async function sendQueueSms(
  db: Db,
  input: { tenantId: string; entryId: string; event: string; dedupeKey: string; to: string; text: string },
): Promise<boolean> {
  try {
    if (!/^27\d{9}$/.test(input.to)) return false;
    const { data } = await db.rpc("get_tenant_sms_account", { p_tenant_id: input.tenantId }).maybeSingle();
    const c = data as SmsAccount | null;
    if (!c || (c.provider !== "smsportal" && c.provider !== "bulksms")) return false;

    // The unique dedupe_key matters here: "nearly your turn" can be triggered more than once.
    const { data: row, error } = await db
      .from("sms_send_log")
      .insert({
        tenant_id: input.tenantId,
        event: input.event,
        recipient_hint: input.to.slice(-4),
        status: "sending",
        queue_entry_id: input.entryId,
        dedupe_key: input.dedupeKey,
      })
      .select("id")
      .single();
    if (error || !row) return error?.code === "23505";

    const { ok, detail, messageId } = await postSms(c, input.to, input.text, row.id as string);
    await db.from("sms_send_log").update({ status: ok ? "sent" : "failed", detail: detail || null, provider_message_id: messageId }).eq("id", row.id);
    await db
      .from("tenant_sms_integrations")
      .update({ last_error: ok ? null : detail, last_error_at: ok ? null : new Date().toISOString() })
      .eq("tenant_id", input.tenantId);
    return ok;
  } catch (e) {
    console.error("queue SMS failed", (e as Error).message);
    return false;
  }
}

/** SMS-safe text: straight quotes and plain dashes keep it at 160 characters per SMS. */
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-");

function smsText(event: string, v: Record<string, string>, link: string): string {
  if (event === "queue_joined") {
    return plain(`${v.business_name}: you're in the queue. Ticket ${v.ticket}, ${v.people_ahead} ahead of you, about ${v.wait_minutes} min.${link}`);
  }
  if (event === "queue_almost_turn") {
    return plain(`${v.business_name}: nearly your turn, ${v.people_ahead} ahead of you. Please make your way to us now.`);
  }
  return plain(`${v.business_name}: it's your turn. Ticket ${v.ticket}, please come to the front now.`);
}

function toWhatsAppNumber(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = DEFAULT_COUNTRY_CODE + d.slice(1);
  return d.length >= 10 && d.length <= 15 ? d : null;
}

function render(body: string, variables: string[], values: Record<string, string>): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[variables[Number(n) - 1]] ?? "");
}

// Meta rejects template parameters containing newlines, tabs or 4+ spaces, and empty ones.
function cleanParam(v: string): string {
  const out = v.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim();
  return out || "-";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // --- Auth ---
  const provided = req.headers.get("x-webhook-secret");
  const { data: expected, error: secretErr } = await supabase.rpc("get_webhook_secret", { p_name: "queue_notify_webhook_secret" });
  if (secretErr || !expected || provided !== expected) return json({ error: "unauthorized" }, 401);

  let payload: { queue_entry_id: string; position_ahead: number | null; estimated_wait_minutes: number | null; reason: Reason };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "invalid json body" }, 400);
  }
  const { queue_entry_id, position_ahead, estimated_wait_minutes, reason } = payload;
  const templateKey = TEMPLATE_FOR[reason];
  if (!queue_entry_id || !templateKey) return json({ error: "queue_entry_id and a valid reason are required" }, 400);

  const { data: entry } = await supabase
    .from("queue_entries")
    .select("id, tenant_id, customer_id, service_id, status, ticket_number, called_at, tracking_token")
    .eq("id", queue_entry_id)
    .single();
  if (!entry) return json({ error: "queue entry not found" }, 404);

  const tenantId: string = entry.tenant_id;
  const log = async (mode: "session" | "template" | "none", status: "sent" | "failed" | "skipped", detail: string) => {
    const { error } = await supabase.from("whatsapp_send_log").insert([
      { tenant_id: tenantId, queue_entry_id, template_key: templateKey, mode, status, detail: detail.slice(0, 500) },
    ]);
    if (error) console.error("whatsapp_send_log insert failed", error.message);
  };
  // Filled in once the message is ready; does nothing until then.
  let smsBackup: () => Promise<boolean> = () => Promise.resolve(false);
  const skip = async (why: string) => {
    await log("none", "skipped", why);
    const smsSent = await smsBackup();
    return json({ skipped: true, reason: why, sms: smsSent });
  };

  // Don't send stale messages (e.g. "you're in the queue" to someone already called).
  const wantedStatus = reason === "called" ? "called" : "waiting";
  if (entry.status !== wantedStatus) return json({ skipped: true, reason: `entry is ${entry.status}` });

  const [customerR, serviceR, integrationR, brandingR, tenantR, queueSettingsR, templateR] = await Promise.all([
    supabase.from("tenant_customers").select("full_name, phone, whatsapp_opt_in").eq("id", entry.customer_id).single(),
    entry.service_id ? supabase.from("services").select("name").eq("id", entry.service_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase
      .from("tenant_whatsapp_integrations")
      .select("phone_number_id, access_token_secret_id")
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .maybeSingle(),
    supabase.from("tenant_branding").select("display_name").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("tenants").select("name").eq("id", tenantId).single(),
    supabase.from("queue_settings").select("ticket_number_prefix, notify_before_turn_position").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("whatsapp_templates").select("meta_name, language, body, variables, status, enabled").eq("tenant_id", tenantId).eq("key", templateKey).maybeSingle(),
  ]);

  const customer = customerR.data;
  const integration = integrationR.data;
  const template = templateR.data;
  const queueSettings = queueSettingsR.data;

  if (!customer?.phone) return skip("customer has no phone on file");
  const to = toWhatsAppNumber(customer.phone);
  if (!to) return skip(`phone "${customer.phone}" is not a valid number`);
  const channel = await smsChannel(supabase, tenantId, templateKey);
  const hasWhatsApp = !!integration?.phone_number_id && !!integration?.access_token_secret_id;
  if (!hasWhatsApp && channel === "off") return skip("tenant has no active WhatsApp integration");

  // The numbers for this message: the app's simulation when reachable, otherwise the SQL estimate from the payload.
  // ("called" messages carry no numbers, so no call is made for them.)
  let peopleAhead = position_ahead;
  let waitMinutes = estimated_wait_minutes;
  let numbersFrom: "app" | "sql" = "sql";
  if (reason !== "called") {
    const app = await fetchAppNumbers(queue_entry_id, reason, {
      baseUrl: Deno.env.get("APP_BASE_URL") ?? undefined,
      secret: Deno.env.get("QUEUE_NOTIFY_APP_SECRET") ?? undefined,
    });
    if (app) {
      peopleAhead = app.position_ahead;
      waitMinutes = app.estimated_wait_minutes;
      numbersFrom = "app";
    }
  }

  // "Nearly your turn" only fires once, when the customer reaches the tenant's chosen position
  // (Settings > Queue rules > notify before turn). Otherwise every departure would message everyone behind.
  if (reason === "position_update") {
    const threshold = queueSettings?.notify_before_turn_position ?? 2;
    if (peopleAhead !== threshold) return json({ skipped: true, reason: `position ${peopleAhead} is not the notify position (${threshold})`, numbers: numbersFrom });
  }

  const prefix = queueSettings?.ticket_number_prefix ?? "Q";
  const values: Record<string, string> = {
    customer_name: customer.full_name ? customer.full_name.split(" ")[0] : "there",
    business_name: brandingR.data?.display_name || tenantR.data?.name || "us",
    service_name: serviceR.data?.name ?? "your service",
    ticket: entry.ticket_number != null ? `${prefix}${String(entry.ticket_number).padStart(TICKET_DIGITS, "0")}` : "your ticket",
    people_ahead: String(peopleAhead ?? 0),
    wait_minutes: String(Math.round(waitMinutes ?? 0)),
  };

  if (channel !== "off") {
    const appUrl = (Deno.env.get("APP_BASE_URL") ?? "").trim().replace(/\/+$/, "");
    const link = appUrl && entry.tracking_token ? ` ${appUrl}/track/${entry.tracking_token}` : "";
    const send = () =>
      sendQueueSms(supabase, {
        tenantId,
        entryId: entry.id,
        event: templateKey,
        // A customer who is put back in the queue and called again gets a new "called" SMS.
        dedupeKey: templateKey === "queue_called" ? `${templateKey}:${entry.id}:${entry.called_at}` : `${templateKey}:${entry.id}`,
        to,
        text: smsText(templateKey, values, link),
      });
    if (channel === "sms" && (await send())) return json({ sent: true, mode: "sms" });
    if (channel === "both") await send();
    if (channel === "fallback") smsBackup = send;
  }

  // Tenant switched this WhatsApp message off (Settings > WhatsApp messages). Checked after the position
  // filter so a disabled "nearly your turn" only logs once per customer, not on every departure.
  // This is deliberate silence, not a failure, so there is no SMS fallback.
  if (template?.enabled === false) {
    await log("none", "skipped", "tenant turned this message off");
    return json({ skipped: true, reason: "tenant turned this message off" });
  }
  if (!hasWhatsApp) return skip("tenant has no active WhatsApp integration");

  const source = template ?? { ...DEFAULTS[templateKey], meta_name: "", language: "en", status: "draft" };
  const variables: string[] = source.variables;
  const text = render(source.body, variables, values);

  // --- Is the customer inside the 24h session window? ---
  const last9 = to.slice(-9);
  const { data: lastInbound } = await supabase
    .from("messages")
    .select("created_at")
    .eq("tenant_id", tenantId)
    .eq("direction", "incoming")
    .ilike("sender_phone", `%${last9}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const inWindow = !!lastInbound && Date.now() - new Date(lastInbound.created_at).getTime() < WINDOW_MS;

  let body: Record<string, unknown>;
  let mode: "session" | "template";
  if (inWindow) {
    mode = "session";
    body = { messaging_product: "whatsapp", to, type: "text", text: { body: text } };
  } else {
    // Consent lives on the customer row (admin / WhatsApp-origin) or in whatsapp_optins (ticked at the kiosk
    // before the customer row existed).
    let optedIn = !!customer.whatsapp_opt_in;
    if (!optedIn) {
      const { data: optin } = await supabase
        .from("whatsapp_optins")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("phone_key", last9)
        .maybeSingle();
      optedIn = !!optin;
    }
    if (!optedIn) return skip("outside the 24h window and the customer has not opted in to WhatsApp updates");
    if (!template) return skip(`outside the 24h window and no "${templateKey}" template exists for this tenant`);
    if (template.status !== "approved") return skip(`outside the 24h window and template "${template.meta_name}" is ${template.status}, not approved`);
    mode = "template";
    body = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: template.meta_name,
        language: { code: template.language },
        components: [
          {
            type: "body",
            parameters: usedPlaceholders(template.body).map((n) => ({
              type: "text",
              text: cleanParam(values[variables[n - 1]] ?? ""),
            })),
          },
        ],
      },
    };
  }

  const { data: accessToken, error: tokenErr } = await supabase.rpc("get_secret_by_id", { p_secret_id: integration.access_token_secret_id });
  if (tokenErr || !accessToken) {
    await log(mode, "failed", "could not resolve WhatsApp access token");
    await smsBackup();
    return json({ error: "could not resolve WhatsApp access token" }, 500);
  }

  let resp: Response;
  try {
    resp = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${integration.phone_number_id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    await log(mode, "failed", `network error: ${(err as Error).message}`);
    await smsBackup();
    return json({ error: "network error" }, 502);
  }
  const result = await resp.json().catch(() => null);

  if (!resp.ok) {
    const code = result?.error?.code;
    const msg = `${mode} send failed (${resp.status}${code ? `, code ${code}` : ""}): ${result?.error?.message ?? "unknown error"}`;
    console.error(msg, result);
    await log(mode, "failed", msg);
    await smsBackup();
    return json({ error: "whatsapp send failed", detail: result }, 502);
  }

  await log(mode, "sent", `to ${to} (numbers: ${numbersFrom})`);
  return json({ sent: true, mode, to, numbers: numbersFrom, whatsapp: result });
});

// Which {{n}} the body actually uses, in ascending order (Meta needs one parameter per placeholder).
function usedPlaceholders(body: string): number[] {
  return [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

