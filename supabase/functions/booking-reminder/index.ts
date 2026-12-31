import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Called server-to-server by public.send_due_booking_reminders() (pg_cron -> pg_net).
// Same auth and sending rules as queue-notify:
//   * Customer messaged this shop in the last 24h -> free-form text with Confirm / Can't make it / Move it buttons.
//     ("Move it" is left off when the shop has switched customer rescheduling off, booking_settings.allow_customer_reschedule.)
//   * Otherwise -> the tenant's Meta-APPROVED "booking_reminder" template, only if the customer opted in.
//   * Anything else -> nothing is sent, and whatsapp_send_log says why.
//
// BUTTON IDS carry the booking: "rem_confirm:<booking_id>" / "rem_cancel:<booking_id>" / "rem_move:<booking_id>".
// The Next.js action-router handles those taps (lib/services/reminder-reply.ts).
//
// TEMPLATE BUTTONS: templates whose meta_name ends in "_v1" (the seeded
// qless_booking_reminder_v1) have NO buttons, so only the body is sent. Any other
// version (e.g. qless_booking_reminder_v2) is assumed to have two quick-reply buttons,
// in the order Confirm, Can't make it. ("Move it" is only on the free-form message above.)
//
// SMS (Settings > SMS Settings > Booking reminder): "both" sends an SMS as well, "sms" sends only the SMS,
// "fallback" sends an SMS when WhatsApp can't (no connection, outside 24h without opt-in / approved template,
// or Meta refuses). Temporary WhatsApp faults retry WhatsApp first. The SMS part is a copy of lib/sms in the app.
// Optional secret APP_BASE_URL (e.g. https://app.example.com) adds the booking page link to the SMS.
//
// RETRIES: public.send_due_booking_reminders() sets bookings.reminder_sent_at BEFORE calling
// this function. A "skipped" outcome keeps it set (nothing more to try). A transient failure
// (network error or a 5xx from Meta) clears it again so the next 5-minute run retries.

const GRAPH_VERSION = "v23.0";
const WINDOW_MS = 23.5 * 60 * 60 * 1000;
const DEFAULT_COUNTRY_CODE = "27";
const TEMPLATE_KEY = "booking_reminder";
const MIN_LEAD_MS = 10 * 60 * 1000; // matches the 10-minute floor in send_due_booking_reminders()

const DEFAULT_TEMPLATE = {
  body: "Hi {{1}}, a reminder of your {{2}} booking at {{3}} on {{4}} at {{5}}. Reply here if you need to change it.",
  variables: ["customer_name", "service_name", "business_name", "booking_date", "booking_time"],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function toWhatsAppNumber(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = DEFAULT_COUNTRY_CODE + d.slice(1);
  return d.length >= 10 && d.length <= 15 ? d : null;
}

function render(body: string, variables: string[], values: Record<string, string>): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[variables[Number(n) - 1]] ?? "");
}

function cleanParam(v: string): string {
  const out = v.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim();
  return out || "-";
}

function usedPlaceholders(body: string): number[] {
  return [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

type Db = ReturnType<typeof createClient<any>>;

async function smsChannel(db: Db, tenantId: string): Promise<"off" | "fallback" | "both" | "sms"> {
  const { data, error } = await db.from("tenant_sms_settings").select("enabled, rules").eq("tenant_id", tenantId).maybeSingle();
  if (error || !data || data.enabled !== true) return "off";
  const rule = (data.rules as Record<string, string> | null)?.booking_reminder;
  return rule === "off" || rule === "both" || rule === "sms" ? rule : "fallback";
}

/** Hands one SMS to the shop's provider. A copy of lib/sms/smsportal.ts and bulksms.ts. Never throws. */
async function postSms(
  c: { provider: string; client_id: string; api_secret: string },
  to: string,
  text: string,
  reference: string,
): Promise<{ ok: boolean; detail: string; messageId: string | null }> {
  const bulk = c.provider === "bulksms";
  const name = bulk ? "BulkSMS" : "SMSPortal";
  try {
    const res = await fetch(
      bulk ? "https://api.bulksms.com/v1/messages?auto-unicode=true" : "https://rest.smsportal.com/v3/BulkMessages",
      {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`${c.client_id}:${c.api_secret}`)}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(
          bulk
            ? { to: `+${to}`, body: text, userSuppliedId: reference.replace(/-/g, "").slice(0, 20) }
            : { messages: [{ destination: to, content: text, customerId: reference }] },
        ),
        signal: AbortSignal.timeout(10_000),
      },
    );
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

/** true = the reminder SMS went (now or on an earlier run). Never throws. */
async function sendReminderSms(
  db: Db,
  booking: { id: string; tenant_id: string; start_time: string },
  to: string,
  text: string,
): Promise<boolean> {
  try {
    if (!/^27\d{9}$/.test(to)) return false;
    const { data: creds } = await db.rpc("get_tenant_sms_account", { p_tenant_id: booking.tenant_id }).maybeSingle();
    const c = creds as { provider: string; client_id: string; api_secret: string } | null;
    if (!c || (c.provider !== "smsportal" && c.provider !== "bulksms")) return false;

    // The unique dedupe_key stops a retry from charging for the same reminder twice.
    const { data: row, error } = await db
      .from("sms_send_log")
      .insert({
        tenant_id: booking.tenant_id,
        event: "booking_reminder",
        recipient_hint: to.slice(-4),
        status: "sending",
        booking_id: booking.id,
        dedupe_key: `booking_reminder:${booking.id}:${booking.start_time}`,
      })
      .select("id")
      .single();
    if (error || !row) return error?.code === "23505";

    const { ok, detail, messageId } = await postSms(c, to, text, row.id as string);
    await db.from("sms_send_log").update({ status: ok ? "sent" : "failed", detail: detail || null, provider_message_id: messageId }).eq("id", row.id);
    return ok;
  } catch (e) {
    console.error("reminder SMS failed", (e as Error).message);
    return false;
  }
}

/** SMS-safe text: straight quotes and plain dashes keep it at 160 characters per SMS. */
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-");

function formatWhen(startIso: string, timeZone: string): { date: string; time: string } {
  let tz = timeZone || "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const start = new Date(startIso);
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(start);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(start);
  return { date, time };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // --- Auth: same shared secret as queue-notify ---
  const provided = req.headers.get("x-webhook-secret");
  const { data: expected, error: secretErr } = await supabase.rpc("get_webhook_secret", { p_name: "queue_notify_webhook_secret" });
  if (secretErr || !expected || provided !== expected) return json({ error: "unauthorized" }, 401);

  let bookingId: string | undefined;
  try {
    bookingId = (await req.json())?.booking_id;
  } catch {
    return json({ error: "invalid json body" }, 400);
  }
  if (!bookingId) return json({ error: "booking_id is required" }, 400);

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, tenant_id, customer_id, service_id, status, start_time, tracking_token")
    .eq("id", bookingId)
    .single();
  if (!booking) return json({ error: "booking not found" }, 404);

  const tenantId: string = booking.tenant_id;
  const log = async (mode: "session" | "template" | "none", status: "sent" | "failed" | "skipped", detail: string) => {
    const { error } = await supabase.from("whatsapp_send_log").insert([
      { tenant_id: tenantId, booking_id: booking.id, template_key: TEMPLATE_KEY, mode, status, detail: detail.slice(0, 500) },
    ]);
    if (error) console.error("whatsapp_send_log insert failed", error.message);
  };
  // Filled in once the customer is loaded; does nothing until then.
  let smsBackup: () => Promise<boolean> = () => Promise.resolve(false);
  const skip = async (why: string) => {
    await log("none", "skipped", why);
    const smsSent = await smsBackup();
    return json({ skipped: true, reason: why, sms: smsSent });
  };
  // Give the booking back to the next cron run, unless it is about to start anyway.
  const releaseForRetry = async () => {
    if (new Date(booking.start_time).getTime() - Date.now() > MIN_LEAD_MS) {
      await supabase.from("bookings").update({ reminder_sent_at: null }).eq("id", booking.id).eq("status", "confirmed");
    }
  };

  // The customer may have cancelled between the claim and now.
  if (booking.status !== "confirmed") return json({ skipped: true, reason: `booking is ${booking.status}` });

  const [customerR, serviceR, integrationR, brandingR, tenantR, tzR, templateR, settingsR] = await Promise.all([
    supabase.from("tenant_customers").select("full_name, phone, whatsapp_opt_in").eq("id", booking.customer_id).single(),
    booking.service_id ? supabase.from("services").select("name").eq("id", booking.service_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("tenant_whatsapp_integrations").select("phone_number_id, access_token_secret_id").eq("tenant_id", tenantId).eq("status", "active").maybeSingle(),
    supabase.from("tenant_branding").select("display_name").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("tenants").select("name").eq("id", tenantId).single(),
    supabase.from("tenant_settings").select("timezone").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("whatsapp_templates").select("meta_name, language, body, variables, status").eq("tenant_id", tenantId).eq("key", TEMPLATE_KEY).maybeSingle(),
    supabase.from("booking_settings").select("allow_customer_reschedule").eq("tenant_id", tenantId).maybeSingle(),
  ]);

  const customer = customerR.data;
  const integration = integrationR.data;
  const template = templateR.data;
  // A shop with no booking_settings row has the default (customers may move their booking).
  const canMove = settingsR.data?.allow_customer_reschedule ?? true;

  if (!customer?.phone) return skip("customer has no phone on file");
  const to = toWhatsAppNumber(customer.phone);
  if (!to) return skip(`phone "${customer.phone}" is not a valid number`);
  const when = formatWhen(booking.start_time, tzR.data?.timezone ?? "UTC");

  const channel = await smsChannel(supabase, tenantId);
  if (channel !== "off") {
    const shop = brandingR.data?.display_name || tenantR.data?.name || "Reminder";
    const appUrl = (Deno.env.get("APP_BASE_URL") ?? "").trim().replace(/\/+$/, "");
    const link = appUrl && booking.tracking_token ? ` ${appUrl}/track/${booking.tracking_token}` : "";
    const smsText = plain(`${shop}: reminder, your booking is on ${when.date} at ${when.time}.${link}`);
    const send = () => sendReminderSms(supabase, booking, to, smsText);
    if (channel === "sms" && (await send())) return json({ sent: true, mode: "sms" });
    if (channel === "both") await send();
    if (channel === "fallback") smsBackup = send;
  }

  if (!integration?.phone_number_id || !integration?.access_token_secret_id) return skip("tenant has no active WhatsApp integration");
  const values: Record<string, string> = {
    customer_name: customer.full_name ? customer.full_name.split(" ")[0] : "there",
    service_name: serviceR.data?.name ?? "your",
    business_name: brandingR.data?.display_name || tenantR.data?.name || "us",
    booking_date: when.date,
    booking_time: when.time,
  };

  const source = template ?? { ...DEFAULT_TEMPLATE, meta_name: "", language: "en", status: "draft" };
  const variables: string[] = source.variables;
  const text = render(source.body, variables, values);

  // --- Inside the 24h session window? ---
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
    // WhatsApp allows up to 3 reply buttons; titles max 20 characters.
    const buttons = [
      { type: "reply", reply: { id: `rem_confirm:${booking.id}`, title: "Confirm" } },
      { type: "reply", reply: { id: `rem_cancel:${booking.id}`, title: "Can't make it" } },
    ];
    if (canMove) buttons.push({ type: "reply", reply: { id: `rem_move:${booking.id}`, title: "Move it" } });
    body = {
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: `${text}\n\nWill you make it?` },
        action: { buttons },
      },
    };
  } else {
    let optedIn = !!customer.whatsapp_opt_in;
    if (!optedIn) {
      const { data: optin } = await supabase.from("whatsapp_optins").select("id").eq("tenant_id", tenantId).eq("phone_key", last9).maybeSingle();
      optedIn = !!optin;
    }
    if (!optedIn) return skip("outside the 24h window and the customer has not opted in to WhatsApp updates");
    if (!template) return skip(`outside the 24h window and no "${TEMPLATE_KEY}" template exists for this tenant`);
    if (template.status !== "approved") return skip(`outside the 24h window and template "${template.meta_name}" is ${template.status}, not approved`);

    const hasButtons = !/_v1$/.test(template.meta_name);
    const components: Record<string, unknown>[] = [
      {
        type: "body",
        parameters: usedPlaceholders(template.body).map((n) => ({ type: "text", text: cleanParam(values[variables[n - 1]] ?? "") })),
      },
    ];
    if (hasButtons) {
      components.push(
        { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: `rem_confirm:${booking.id}` }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: `rem_cancel:${booking.id}` }] },
      );
    }
    mode = "template";
    body = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: { name: template.meta_name, language: { code: template.language }, components },
    };
  }

  const { data: accessToken, error: tokenErr } = await supabase.rpc("get_secret_by_id", { p_secret_id: integration.access_token_secret_id });
  if (tokenErr || !accessToken) {
    await log(mode, "failed", "could not resolve WhatsApp access token");
    await releaseForRetry();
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
    await releaseForRetry();
    return json({ error: "network error" }, 502);
  }
  const result = await resp.json().catch(() => null);

  if (!resp.ok) {
    const code = result?.error?.code;
    const msg = `${mode} send failed (${resp.status}${code ? `, code ${code}` : ""}): ${result?.error?.message ?? "unknown error"}`;
    console.error(msg, result);
    await log(mode, "failed", msg);
    if (resp.status >= 500) await releaseForRetry(); // 4xx (bad number, bad template) will not fix itself
    else await smsBackup();
    return json({ error: "whatsapp send failed", detail: result }, 502);
  }

  await log(mode, "sent", `to ${to}`);
  return json({ sent: true, mode, to, whatsapp: result });
});
