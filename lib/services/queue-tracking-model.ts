// File: lib/services/queue-tracking-model.ts
// ============================================================================
// PURE logic behind the public queue tracker (/track/<token> for a queue entry): turns one queue_entries row plus
// this entry's slot in the shop's queue simulation into what the customer sees.
//
// No imports from the app on purpose, so it can be unit-tested on its own.
//
// Rules enforced here (the page only ever receives this model):
//   - only THIS customer's own data: first name, ticket, services. Other people in line are just a count;
//   - the wait is rounded to 5 minutes (same rounding as the shop's public queue status) and under 3 minutes is "any moment";
//   - the shop's own switches are respected: "show estimated wait" off hides the wait, "allow position check" off hides
//     the place in line (the customer still sees waiting / called / done).
// ============================================================================

export type QueuePhase = 'active' | 'complete' | 'cancelled';
export type QueueStepState = 'done' | 'current' | 'upcoming';

export interface QueueTrackingRow {
  status: string;
  ticket_number: number | null;
  joined_at: string;
  called_at: string | null;
  completed_at: string | null;
  customer_name: string | null;
  /** Service names, in the order the customer picked them. Empty for a walk-in without a service. */
  services: string[];
  /** First name only is ever shown, and only while the customer is being served. */
  staff_name: string | null;
}

/** This entry's slot from getQueueSimulation(); null when it isn't in today's simulation. */
export interface QueueSlot {
  /** 1-based. Entries already called are numbered ahead of every waiting one. */
  position: number;
  etaMinutes: number;
  runningLate: boolean;
}

export interface QueueTrackingSettings {
  ticketPrefix: string;
  ticketDigits: number;
  showPosition: boolean;
  showWait: boolean;
  /** queue_settings.notify_before_turn_position: the "nearly your turn" threshold, in people ahead. */
  nearlyAhead: number;
  timezone: string;
}

export interface QueueStep {
  key: string;
  label: string;
  state: QueueStepState;
  time: string | null;
}

export interface QueueTrackingModel {
  phase: QueuePhase;
  terminal: boolean;
  ticketLabel: string | null;
  greetingName: string | null;
  headline: string;
  subline: string | null;
  /** People ahead of this customer. Null when we can't say (or the shop hides it). */
  ahead: number | null;
  etaIso: string | null;
  etaLabel: string | null;
  steps: QueueStep[];
  services: string[];
  servedBy: string | null;
}

const first = (s: string | null | undefined): string | null => {
  const t = (s ?? '').trim().split(/\s+/)[0];
  return t ? t.slice(0, 30) : null;
};

function clock(iso: string | null | undefined, timezone: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-ZA', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  } catch {
    return null;
  }
}

/** Same rounding as the shop's public queue status: under 3 min = 0, otherwise to the nearest 5. */
export function roundWait(minutes: number): number {
  if (!(minutes >= 3)) return 0;
  return Math.round(minutes / 5) * 5 || 5;
}

export function formatTicket(n: number | null, prefix: string, digits: number): string | null {
  return n == null ? null : `${prefix}${String(n).padStart(digits, '0')}`;
}

export function buildQueueTrackingModel(
  row: QueueTrackingRow,
  slot: QueueSlot | null,
  s: QueueTrackingSettings,
  now: Date = new Date(),
): QueueTrackingModel {
  const status = row.status;
  const ahead = status === 'waiting' && slot && s.showPosition ? Math.max(0, slot.position - 1) : null;
  const nearly = ahead !== null && ahead <= s.nearlyAhead;

  let phase: QueuePhase = 'active';
  let headline = "You're in the queue";
  let subline: string | null = 'This page updates by itself as the line moves.';
  let at = 0; // index of the current step; 4 = all done
  let eta: { iso: string; label: string } | null = null;
  let servedBy: string | null = null;

  switch (status) {
    case 'waiting': {
      if (ahead === 0) {
        headline = "You're next";
        subline = 'Stay close. We will call you any moment now.';
      } else if (ahead !== null) {
        headline = `${ahead} ${ahead === 1 ? 'person' : 'people'} ahead of you`;
      }
      if (slot?.runningLate) subline = 'The shop is running a little behind. Thanks for your patience.';
      if (slot && s.showWait && ahead !== 0) {
        const m = roundWait(slot.etaMinutes);
        if (m > 0) eta = { iso: new Date(now.getTime() + m * 60_000).toISOString(), label: 'Estimated turn' };
      }
      at = nearly ? 1 : 0;
      break;
    }
    case 'called':
      headline = "It's your turn!";
      servedBy = first(row.staff_name);
      subline = servedBy ? `${servedBy} is ready for you. Please come to the front.` : 'Please come to the front now.';
      at = 2;
      break;
    case 'done':
      phase = 'complete';
      headline = 'All done';
      subline = 'Thanks for visiting.';
      at = 4;
      break;
    case 'cancelled':
      phase = 'cancelled';
      headline = "You're no longer in the queue";
      subline = 'Join again any time.';
      at = -1;
      break;
    default:
      // A status we don't know: say so plainly rather than show a wrong place in line.
      phase = 'cancelled';
      headline = 'This visit has ended';
      subline = null;
      at = -1;
  }

  const labels = ['In the queue', 'Nearly your turn', 'Your turn', 'Done'];
  const times = [clock(row.joined_at, s.timezone), null, clock(row.called_at, s.timezone), clock(row.completed_at, s.timezone)];
  const steps: QueueStep[] = labels.map((label, i) => ({
    key: `q${i}`,
    label,
    state: at === -1 ? 'upcoming' : i < at ? 'done' : i === at ? 'current' : 'upcoming',
    // A time is only shown where we truly have one, and only once that step has been reached.
    time: at !== -1 && i <= at ? times[i] : null,
  }));

  return {
    phase,
    terminal: phase !== 'active',
    ticketLabel: formatTicket(row.ticket_number, s.ticketPrefix, s.ticketDigits),
    greetingName: first(row.customer_name),
    headline,
    subline,
    ahead,
    etaIso: eta?.iso ?? null,
    etaLabel: eta?.label ?? null,
    steps,
    services: row.services.filter(Boolean).slice(0, 10),
    servedBy,
  };
}
