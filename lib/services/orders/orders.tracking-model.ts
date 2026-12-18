// File: lib/services/orders/orders.tracking-model.ts
// ============================================================================
// PURE logic behind the public live-tracking page (/track/<token>): turns one order row into what the
// customer sees: headline, status steps, ETA and driver first name.
//
// No imports from the app on purpose, so it can be unit-tested on its own.
//
// Privacy rules enforced here (the page only ever receives this model, never the raw row):
//   - the driver is shown by FIRST NAME only, and only once the order is ready / out for delivery;
//   - no phone numbers, no street address (delivery shows the area name only);
//   - the customer is greeted by first name only.
// ============================================================================

export type TrackFulfilment = 'collection' | 'delivery' | 'dine_in';
export type TrackStepState = 'done' | 'current' | 'upcoming';
export type TrackPhase = 'waiting' | 'active' | 'complete' | 'cancelled';

export interface TrackingOrderRow {
  order_number: string;
  status: string;
  fulfilment: string | null;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string | null;
  delivery_area_name: string | null;
  delivery_address: string | null;
  delivery_fee: number | string | null;
  /** Delivery only: set when the driver taps "Picked up". */
  picked_up_at?: string | null;
  delivered_at: string | null;
  table_label: string | null;
  total_amount: number | string | null;
  payment_status: string | null;
  customer_name: string | null;
  /** PostgREST returns a to-one embed as an object, but tolerate an array too. */
  order_drivers: { name: string | null; phone?: string | null } | Array<{ name: string | null; phone?: string | null }> | null;
  order_items: Array<{ product_name: string | null; quantity: number | string | null; unit_price?: number | string | null; subtotal?: number | string | null }> | null;
}

export interface TrackingSettings {
  prepMinutes: number;
  deliveryMinutes: number;
  currency: string;
  timezone: string;
}

export interface TrackStep {
  key: string;
  label: string;
  state: TrackStepState;
  /** "HH:MM" in the shop's timezone. Only set where we really know it: the first step (created_at) and the current step (last status change). */
  time: string | null;
}

export interface TrackingModel {
  orderNumber: string;
  fulfilment: TrackFulfilment;
  phase: TrackPhase;
  /** No more changes are coming: the page stops refreshing. */
  terminal: boolean;
  greetingName: string | null;
  headline: string;
  subline: string | null;
  steps: TrackStep[];
  /** ISO time the shop expects to be done (ready / delivered). Null when we can't say honestly. */
  etaIso: string | null;
  etaLabel: string | null;
  driverName: string | null;
  /** "18:42" in the shop's time zone. Delivery orders that are out for delivery only. */
  pickedUpLabel: string | null;
  /** Digits only, with country code (e.g. 27821234567). Only set while the order is ready / out for delivery. Used for the Call / WhatsApp buttons. */
  driverPhone: string | null;
  /** "HH:MM" of the last status change, shop timezone. */
  updatedLabel: string | null;
  place: string | null;
  items: Array<{ name: string; quantity: number; priceLabel: string | null }>;
  /** Full delivery address (delivery orders only). The page is behind an unguessable token, but anyone holding the link can read it. */
  address: string | null;
  /** Delivery fee label, e.g. "R25.00"; null when there is no fee. */
  deliveryFeeLabel: string | null;
  total: number;
  totalLabel: string;
}

const CURRENCY_SYMBOLS: Record<string, string> = { ZAR: 'R', USD: '$', EUR: '€', GBP: '£' };

export function formatMoney(currency: string, amount: number): string {
  const symbol = CURRENCY_SYMBOLS[currency];
  const v = Number(amount).toFixed(2);
  return symbol ? `${symbol}${v}` : `${currency} ${v}`;
}

const STEP_LABELS: Record<TrackFulfilment, string[]> = {
  delivery: ['Order received', 'Being prepared', 'Packed and ready', 'On the way', 'Delivered'],
  collection: ['Order received', 'Being prepared', 'Ready for collection', 'Collected'],
  dine_in: ['Order received', 'Being prepared', 'Ready', 'Served'],
};

/** Which step the order is AT (index into STEP_LABELS). -1 = not started, STEP_LABELS.length = all done. */
function stepIndex(status: string, fulfilment: TrackFulfilment): number {
  const last = STEP_LABELS[fulfilment].length;
  switch (status) {
    case 'placed': return 0;
    case 'preparing': return 1;
    case 'ready': return 2;
    case 'out_for_delivery': return 3;
    case 'collected':
    case 'completed': return last;
    default: return -1; // pending, awaiting_acceptance, scheduled, cancelled
  }
}

const first = (s: string | null | undefined): string | null => {
  const t = (s ?? '').trim().split(/\s+/)[0];
  return t ? t.slice(0, 30) : null;
};

function driverFirstName(row: TrackingOrderRow): string | null {
  const d = Array.isArray(row.order_drivers) ? row.order_drivers[0] : row.order_drivers;
  return first(d?.name);
}

function driverPhoneDigits(row: TrackingOrderRow): string | null {
  const d = Array.isArray(row.order_drivers) ? row.order_drivers[0] : row.order_drivers;
  const digits = (d?.phone ?? '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

function clockIso(iso: string | null | undefined, timezone: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-ZA', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  } catch {
    return null;
  }
}

function fmtClock(d: Date, timezone: string): string | null {
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-ZA', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  } catch {
    return null;
  }
}

function phaseIsFinal(status: string): boolean {
  return status === 'collected' || status === 'completed';
}

function fmtWhen(d: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-ZA', {
      timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

/**
 * When will it be done? Only said when we can back it with the shop's own prep/delivery minutes:
 *   placed / preparing  last status change + minutes (the same promise the WhatsApp message made)
 *   ready (delivery) / out for delivery   the original window, and only while it is still in the future
 * Ready for collection / served / final states have no ETA: it is already done.
 */
function computeEta(
  status: string,
  f: TrackFulfilment,
  row: TrackingOrderRow,
  s: TrackingSettings,
  now: Date,
): { iso: string; label: string } | null {
  const minutes = f === 'delivery' ? s.deliveryMinutes : s.prepMinutes;
  if (!(minutes > 0)) return null;
  const label = f === 'delivery' ? 'Estimated arrival' : 'Estimated ready time';
  const created = new Date(row.created_at).getTime();
  const changed = new Date(row.updated_at ?? row.created_at).getTime();
  if (!Number.isFinite(created) || !Number.isFinite(changed)) return null;

  if (status === 'placed' || status === 'preparing') {
    return { iso: new Date(changed + minutes * 60_000).toISOString(), label };
  }
  if (f === 'delivery' && (status === 'ready' || status === 'out_for_delivery')) {
    const at = created + minutes * 60_000;
    return at > now.getTime() ? { iso: new Date(at).toISOString(), label } : null;
  }
  return null;
}

export function buildTrackingModel(row: TrackingOrderRow, settings: TrackingSettings, now: Date = new Date()): TrackingModel {
  const f: TrackFulfilment = row.fulfilment === 'delivery' || row.fulfilment === 'dine_in' ? row.fulfilment : 'collection';
  const status = row.status;
  const driver = f === 'delivery' && ['ready', 'out_for_delivery'].includes(status) ? driverFirstName(row) : null;

  const labels = STEP_LABELS[f];
  const at = stepIndex(status, f);
  const steps: TrackStep[] = labels.map((label, i) => ({
    key: `s${i}`,
    label,
    time: null,
    state: at === -1 ? (i === 0 && status !== 'cancelled' ? 'current' : 'upcoming') : i < at ? 'done' : i === at ? 'current' : 'upcoming',
  }));
  // Honest timestamps: created_at for step 1, the last status change for the current step.
  const createdClock = clockIso(row.created_at, settings.timezone);
  const changedClock = clockIso(row.updated_at ?? row.created_at, settings.timezone);
  steps.forEach((st, i) => {
    if (i === 0 && st.state !== 'upcoming') st.time = createdClock;
    if (st.state === 'current' && i > 0) st.time = changedClock;
  });
  // Real timestamps where the orders table has them (driver pick-up, delivery).
  const clockIf = (iso: string | null) => clockIso(iso, settings.timezone);
  if (f === 'delivery') {
    if (steps[4] && steps[4].state !== 'upcoming' && row.delivered_at) steps[4].time = clockIf(row.delivered_at);
  } else if (phaseIsFinal(status)) {
    const lastStep = steps[steps.length - 1];
    if (lastStep) lastStep.time = changedClock;
  }
  // Cancelled: nothing is "current" or done any more.
  if (status === 'cancelled') steps.forEach((s) => { s.state = 'upcoming'; });

  let phase: TrackPhase = 'active';
  let headline = 'Order received';
  let subline: string | null = null;

  switch (status) {
    case 'pending':
      phase = 'waiting';
      headline = 'Waiting for your payment';
      subline = 'Your order starts as soon as the payment goes through.';
      break;
    case 'awaiting_acceptance':
      phase = 'waiting';
      headline = 'Waiting for the shop to confirm';
      subline = "You'll get a WhatsApp message the moment they accept it.";
      break;
    case 'scheduled':
      phase = 'waiting';
      headline = 'Scheduled';
      subline = row.scheduled_for ? `For ${fmtWhen(new Date(row.scheduled_for), settings.timezone)}.` : null;
      break;
    case 'placed':
      headline = 'Order received';
      subline = 'The shop will start preparing it shortly.';
      break;
    case 'preparing':
      headline = 'Being prepared';
      subline = 'Your order is being made right now.';
      break;
    case 'ready':
      if (f === 'delivery') {
        headline = 'Packed and ready';
        subline = driver ? `${driver} is collecting it for delivery.` : 'Waiting for a driver to pick it up.';
      } else if (f === 'dine_in') {
        headline = 'Ready';
        subline = 'On its way to your table.';
      } else {
        headline = 'Ready for collection!';
        subline = null;
      }
      break;
    case 'out_for_delivery':
      headline = 'On its way to you';
      subline = driver ? `${driver} is bringing your order.` : 'Your driver is on the way.';
      break;
    case 'collected':
    case 'completed':
      phase = 'complete';
      headline = f === 'delivery' ? 'Delivered' : f === 'dine_in' ? 'Served' : 'Collected';
      subline = 'Enjoy! 🥂';
      break;
    case 'cancelled':
      phase = 'cancelled';
      headline = 'Order cancelled';
      subline =
        row.payment_status === 'refunded' || row.payment_status === 'refund_pending'
          ? 'Your payment will be refunded.'
          : 'Contact the shop if you have any questions.';
      break;
    default:
      headline = 'Order received';
  }

  const eta = phase === 'active' ? computeEta(status, f, row, settings, now) : null;
  const total = Number(row.total_amount ?? 0);

  return {
    orderNumber: row.order_number,
    fulfilment: f,
    phase,
    terminal: phase === 'complete' || phase === 'cancelled',
    greetingName: first(row.customer_name),
    headline,
    subline,
    steps,
    etaIso: eta?.iso ?? null,
    etaLabel: eta?.label ?? null,
    driverName: driver,
    pickedUpLabel: f === 'delivery' && status === 'out_for_delivery' && row.picked_up_at ? fmtClock(new Date(row.picked_up_at), settings.timezone) : null,
    driverPhone: driver ? driverPhoneDigits(row) : null,
    updatedLabel: changedClock,
    place: f === 'delivery' ? (row.delivery_area_name?.trim() || null) : f === 'dine_in' ? (row.table_label?.trim() ? `Table ${row.table_label.trim()}` : null) : null,
    items: (row.order_items ?? [])
      .filter((i) => i.product_name)
      .map((i) => {
        const qty = Number(i.quantity ?? 1);
        const line = i.subtotal != null ? Number(i.subtotal) : i.unit_price != null ? Number(i.unit_price) * qty : NaN;
        return { name: String(i.product_name), quantity: qty, priceLabel: Number.isFinite(line) ? formatMoney(settings.currency, line) : null };
      }),
    address: f === 'delivery' ? (row.delivery_address?.trim() || null) : null,
    deliveryFeeLabel: f === 'delivery' && Number(row.delivery_fee ?? 0) > 0 ? formatMoney(settings.currency, Number(row.delivery_fee)) : null,
    total,
    totalLabel: formatMoney(settings.currency, total),
  };
}
