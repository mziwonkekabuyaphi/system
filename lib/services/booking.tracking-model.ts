// File: lib/services/booking.tracking-model.ts
// ============================================================================
// PURE view-model for the public booking page (/b/<token>): no database, no imports.
// Takes a booking row plus a few shop settings and returns only what is safe to show a link-holder:
// first name only, no phone numbers, no internal ids.
// ============================================================================

type Svc = { name: string | null; price: number | string | null };

export interface BookingTrackingRow {
  status: string;
  start_time: string;
  end_time: string;
  created_at: string;
  reminder_sent_at?: string | null;
  customer_confirmed_at?: string | null;
  booking_reference: string | null;
  services?: Svc | Svc[] | null;
  booking_services?: Array<{ position: number; services: Svc | Svc[] | null }> | null;
}

export interface BookingTrackingContext {
  customerName: string | null;
  staffName: string | null;
  /** e.g. "B0012" (already formatted with the shop's prefix). */
  ticketLabel: string | null;
  location: { name: string | null; address: string | null } | null;
}

export interface BookingTrackingSettings {
  timezone: string;
  currency: string;
  allowCancel: boolean;
  allowReschedule: boolean;
  cancelWindowMinutes: number;
  rescheduleDeadlineMinutes: number;
}

export type BookingPhase = 'pending' | 'upcoming' | 'complete' | 'cancelled';
export type BookingStepState = 'done' | 'current' | 'upcoming';

export interface BookingStep {
  key: string;
  label: string;
  state: BookingStepState;
  /** "Mon 15 Dec, 16:40", only where the booking really has that timestamp. */
  time: string | null;
}

export interface BookingTrackingModel {
  phase: BookingPhase;
  terminal: boolean;
  reference: string | null;
  greetingName: string | null;
  headline: string;
  subline: string | null;
  /** "Sat 20 Dec · 10:30" */
  whenLabel: string;
  /** "in 2 days · about 45 min" (null once it is over) */
  relLabel: string | null;
  steps: BookingStep[];
  services: Array<{ name: string; priceLabel: string | null }>;
  totalLabel: string | null;
  staffFirstName: string | null;
  ticketLabel: string | null;
  location: { name: string | null; address: string | null; mapsUrl: string | null } | null;
  /** For the "Add to calendar" link (built on the server). */
  calendar: { serviceNames: string[]; startISO: string; endISO: string; reference: string | null } | null;
  canCancel: boolean;
  canReschedule: boolean;
  changeNote: string | null;
}

function money(currency: string, n: number): string {
  try {
    return new Intl.NumberFormat('en-ZA', { style: 'currency', currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

function parts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-ZA', { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const get = (t: string) => f.formatToParts(d).find((p) => p.type === t)?.value ?? '';
  return { day: `${get('weekday')} ${get('day')} ${get('month')}`, clock: `${get('hour')}:${get('minute')}` };
}
function dayKey(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function dateTimeLabel(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const p = parts(d, timeZone);
  return `${p.day}, ${p.clock}`;
}
function durationLabel(mins: number): string {
  if (!(mins > 0)) return '';
  if (mins < 60) return `about ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `about ${h} h${m ? ` ${m} min` : ''}`;
}

export function buildBookingTrackingModel(
  row: BookingTrackingRow,
  ctx: BookingTrackingContext,
  settings: BookingTrackingSettings,
  now: Date,
): BookingTrackingModel {
  const tz = settings.timezone;
  const start = new Date(row.start_time);
  const end = new Date(row.end_time);
  const status = row.status;
  const sp = parts(start, tz);
  const durationMins = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));

  // Services in the order the customer picked them, falling back to the primary service.
  const flat = (s: Svc | Svc[] | null | undefined): Svc | null => (Array.isArray(s) ? (s[0] ?? null) : (s ?? null));
  const linked = (row.booking_services ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((r) => flat(r.services))
    .filter((s): s is Svc => !!s && !!s.name);
  const primary = flat(row.services);
  const svcs = linked.length > 0 ? linked : primary && primary.name ? [primary] : [];
  const services = svcs.map((s) => ({
    name: String(s.name),
    priceLabel: s.price != null && Number.isFinite(Number(s.price)) ? money(settings.currency, Number(s.price)) : null,
  }));
  const total = svcs.reduce((sum, s) => sum + (Number(s.price) || 0), 0);

  // How long until it starts.
  let relLabel: string | null = null;
  const mins = Math.round((start.getTime() - now.getTime()) / 60_000);
  const over = now.getTime() >= end.getTime();
  if (status === 'cancelled' || status === 'completed' || over) {
    relLabel = null;
  } else {
    let when: string;
    const dayDiff = Math.round((Date.parse(dayKey(start, tz)) - Date.parse(dayKey(now, tz))) / 86_400_000);
    if (mins <= 0) when = 'happening now';
    else if (mins < 60) when = `in ${mins} min`;
    else if (dayDiff <= 0) when = `in about ${Math.round(mins / 60)} h`;
    else if (dayDiff === 1) when = 'tomorrow';
    else when = `in ${dayDiff} days`;
    relLabel = [when, durationLabel(durationMins)].filter(Boolean).join(' · ');
  }

  const phase: BookingPhase =
    status === 'cancelled' ? 'cancelled' : status === 'completed' ? 'complete' : status === 'confirmed' ? 'upcoming' : 'pending';

  // Headline + subline.
  let headline: string;
  let subline: string | null;
  if (status === 'cancelled') {
    headline = 'Booking cancelled';
    subline = 'This booking was cancelled. Message the shop if you would like to book again.';
  } else if (status === 'completed') {
    headline = 'Thanks for visiting';
    subline = 'We hope to see you again soon.';
  } else if (status === 'pending_approval') {
    headline = 'Waiting for the shop to confirm';
    subline = 'Your time is being held for you. We will message you as soon as it is confirmed.';
  } else if (status === 'awaiting_payment') {
    headline = 'Waiting for your payment';
    subline = 'Your time is held while you pay. Complete the payment in WhatsApp to confirm it.';
  } else {
    headline = "You're booked in";
    subline = row.customer_confirmed_at
      ? 'Thanks for confirming. See you then!'
      : row.reminder_sent_at
        ? 'We sent you a reminder. Reply to it to confirm you are coming.'
        : 'We will WhatsApp you a reminder before your visit.';
  }

  // Status steps. Times only where the booking really has the timestamp.
  const created = dateTimeLabel(row.created_at, tz);
  let steps: BookingStep[] = [];
  if (status !== 'cancelled') {
    const defs: Array<{ key: string; label: string; done: boolean; time: string | null }> =
      status === 'pending_approval'
        ? [
            { key: 'booked', label: 'Booked', done: true, time: created },
            { key: 'approval', label: 'Shop confirms', done: false, time: null },
            { key: 'reminder', label: 'Reminder', done: false, time: null },
            { key: 'visit', label: 'Your visit', done: false, time: `${sp.day}, ${sp.clock}` },
          ]
        : status === 'awaiting_payment'
          ? [
              { key: 'booked', label: 'Booked', done: true, time: created },
              { key: 'payment', label: 'Payment', done: false, time: null },
              { key: 'confirmed', label: 'Confirmed', done: false, time: null },
              { key: 'visit', label: 'Your visit', done: false, time: `${sp.day}, ${sp.clock}` },
            ]
          : [
              { key: 'booked', label: 'Booked', done: true, time: created },
              { key: 'reminder', label: 'Reminder sent', done: !!row.reminder_sent_at || status === 'completed', time: dateTimeLabel(row.reminder_sent_at, tz) },
              { key: 'confirmed', label: 'Confirmed by you', done: !!row.customer_confirmed_at || status === 'completed', time: dateTimeLabel(row.customer_confirmed_at, tz) },
              { key: 'visit', label: status === 'completed' ? 'Visit completed' : 'Your visit', done: status === 'completed', time: `${sp.day}, ${sp.clock}` },
            ];
    let currentTaken = false;
    steps = defs.map((d) => {
      const state: BookingStepState = d.done ? 'done' : !currentTaken ? (currentTaken = true, 'current') : 'upcoming';
      return { key: d.key, label: d.label, state, time: d.done || d.key === 'visit' ? d.time : null };
    });
  }

  // Cancel / reschedule: only while the shop's windows allow it (the real rules are enforced in the WhatsApp flow).
  const upcomingish = status === 'confirmed' || status === 'pending_approval';
  const cancelUntil = new Date(start.getTime() - settings.cancelWindowMinutes * 60_000);
  const moveUntil = new Date(start.getTime() - settings.rescheduleDeadlineMinutes * 60_000);
  const canCancel = settings.allowCancel && upcomingish && now < cancelUntil;
  const canReschedule = settings.allowReschedule && status === 'confirmed' && now < moveUntil;
  const cl = dateTimeLabel(cancelUntil.toISOString(), tz);
  const ml = dateTimeLabel(moveUntil.toISOString(), tz);
  let changeNote: string | null = null;
  if (canCancel && canReschedule) {
    changeNote = cl === ml ? `You can cancel or reschedule until ${cl}.` : `You can cancel until ${cl} and reschedule until ${ml}.`;
  } else if (canCancel) changeNote = `You can cancel until ${cl}.`;
  else if (canReschedule) changeNote = `You can reschedule until ${ml}.`;
  else if (upcomingish && (settings.allowCancel || settings.allowReschedule)) {
    changeNote = 'The time for changing this online has passed. Message the shop if you need help.';
  }

  const address = ctx.location?.address?.trim() || null;
  const location = ctx.location && (ctx.location.name || address)
    ? {
        name: ctx.location.name?.trim() || null,
        address,
        mapsUrl: address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null,
      }
    : null;

  return {
    phase,
    terminal: status === 'cancelled' || status === 'completed',
    reference: row.booking_reference,
    greetingName: ctx.customerName?.trim().split(/\s+/)[0] || null,
    headline,
    subline,
    whenLabel: `${sp.day} · ${sp.clock}`,
    relLabel,
    steps,
    services,
    totalLabel: services.length > 0 && total > 0 ? money(settings.currency, total) : null,
    staffFirstName: ctx.staffName?.trim().split(/\s+/)[0] || null,
    ticketLabel: ctx.ticketLabel,
    location,
    calendar: status === 'confirmed' || status === 'pending_approval'
      ? { serviceNames: services.map((s) => s.name), startISO: row.start_time, endISO: row.end_time, reference: row.booking_reference }
      : null,
    canCancel,
    canReschedule,
    changeNote,
  };
}
