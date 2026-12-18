// File: lib/services/orders/orders.tracking.ts
// ============================================================================
// Live-tracking LINKS for WhatsApp: https://<app>/track/<token>
//
// Best effort by design: if the link can't be built (app URL not configured, the tracking_token migration
// not run yet, a read error) the WhatsApp message simply goes out without the link line. A confirmation
// must never fail because of this.
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { platformOrigin } from '@/lib/domains/custom-domain-routing';
import { logger } from '@/lib/whatsapp/utils/logger';

/** 32 lowercase hex chars (see supabase/migrations/20261218100000_order_tracking_token.sql). */
export const TRACKING_TOKEN_RE = /^[a-f0-9]{32}$/;

export function buildTrackingLink(token: string | null | undefined): string | null {
  const origin = platformOrigin();
  if (!origin || !token || !TRACKING_TOKEN_RE.test(token)) return null;
  return `${origin}/track/${token}`;
}

/** order id -> tracking link, for the orders that have one. Never throws. */
export async function getTrackingLinks(db: SupabaseClient, tenantId: string, orderIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (orderIds.length === 0) return out;
  try {
    const { data, error } = await db.from('orders').select('id, tracking_token').eq('tenant_id', tenantId).in('id', orderIds);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const link = buildTrackingLink(row.tracking_token as string | null);
      if (link) out.set(row.id as string, link);
    }
  } catch (e) {
    logger.error('[orders] tracking links unavailable', { tenantId, error: e instanceof Error ? e.message : String(e) });
  }
  return out;
}

/**
 * Adds the tracking line(s) to a confirmation message. One order -> one link; a cart split over several
 * vendors makes several orders, so each gets its own labelled link.
 */
export async function appendTrackingLinks(
  db: SupabaseClient,
  tenantId: string,
  orders: Array<{ id: string; orderNumber: string }>,
  text: string,
): Promise<string> {
  const links = await getTrackingLinks(db, tenantId, orders.map((o) => o.id));
  if (links.size === 0) return text;
  if (orders.length === 1) {
    const link = links.get(orders[0].id);
    return link ? `${text}\n\n📍 Track your order live:\n${link}` : text;
  }
  const lines = orders.flatMap((o) => (links.has(o.id) ? [`#${o.orderNumber}: ${links.get(o.id)}`] : []));
  return `${text}\n\n📍 Track your orders live:\n${lines.join('\n')}`;
}
