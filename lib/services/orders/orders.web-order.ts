// File: lib/services/orders/orders.web-order.ts
// ============================================================================
// WEBSITE CART -> WHATSAPP
//
// The shop website's cart sends a fixed-layout message (lib/site/web-order.ts). It is read here without AI:
// every item is matched by name against the live catalogue, then the order goes into the SAME steps a typed
// order uses (fulfilment, limits, payment). Prices, stock and fees always come from the database.
//
//   card        -> payment link straight away (nothing is charged until the customer pays on it)
//   cash/wallet -> one "yes / no" confirmation first, because yes places or charges the order
//   anything missing or not offered by the shop -> the normal WhatsApp step asks for it
// ============================================================================

import type { ActionResult } from '@/lib/types/action';
import * as messages from '@/lib/services/messages/orders';
import { logger } from '@/lib/whatsapp/utils/logger';
import type { WebOrder } from '@/lib/site/web-order';
import { ensureCustomerForPhone, getFullMenu } from './orders.db';
import { actionResult, addItemToCart, validateProductAvailability, validateQuantity } from './orders.helpers';
import { beginCartPaymentStep } from './orders.flow-selection';
import { beginCardOrderCheckout, beginOrderConfirmation } from './orders.flow-checkout';
import { beginCheckoutStep, normalizeTable, orderLimitReply } from './orders.fulfilment';
import { enabledFulfilments, type TenantContext } from './orders.tenant';
import type { CartItem, FulfilmentSelection } from './orders.types';

const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

export async function handleWebOrderMessage(ctx: TenantContext, phone: string, order: WebOrder): Promise<ActionResult> {
  const menu = await getFullMenu(ctx);

  let cart: CartItem[] = [];
  const problems: string[] = [];
  for (const line of order.lines) {
    const product = menu.find((p) => same(p.name, line.name));
    if (!product) {
      problems.push(messages.searchNotFound(line.name));
      continue;
    }
    const quantity = validateQuantity(line.qty);
    const stock = validateProductAvailability(product, line.qty);
    if (!quantity.valid || !stock.valid) {
      problems.push((quantity.errorReply ?? stock.errorReply)!);
      continue;
    }
    cart = addItemToCart(cart, {
      productId: product.id,
      name: product.name,
      unitPrice: Number(product.price),
      quantity: line.qty,
      category: product.category,
    });
  }

  // Never quietly drop items: say what's wrong and let the customer fix the cart.
  if (problems.length > 0) {
    return actionResult(`${problems.join('\n')}\n\nNothing has been ordered. Please update your cart on the website and send it again.`);
  }

  const limit = orderLimitReply(ctx, cart);
  if (limit) return limit;

  const customer = await ensureCustomerForPhone(ctx, phone);
  if (!customer) return actionResult(messages.TECHNICAL_DIFFICULTY);

  const fulfilment = readFulfilment(ctx, order);
  if (!fulfilment) return beginCheckoutStep(ctx, customer, cart);

  const pay = order.pay && ctx.config.paymentMethods.includes(order.pay) ? order.pay : null;
  logger.info('[orders] website order received', { tenantId: ctx.tenantId, items: cart.length, method: fulfilment.method, pay });

  if (!pay) return beginCartPaymentStep(ctx, cart, null, fulfilment, customer);
  if (pay === 'card') {
    return beginCardOrderCheckout(ctx, phone, customer, cart, fulfilment.table ?? null, null, fulfilment);
  }
  return beginOrderConfirmation(ctx, cart, pay, fulfilment.table ?? null, null, fulfilment);
}

/** The customer's choice, only if the shop really offers it and it is complete. null = ask on WhatsApp. */
function readFulfilment(ctx: TenantContext, order: WebOrder): FulfilmentSelection | null {
  const method = order.method;
  if (!method || !enabledFulfilments(ctx.config, ctx.catalog).includes(method)) return null;
  if (method === 'collection') return { method };
  if (method === 'dine_in') {
    const table = normalizeTable(order.table);
    return table ? { method, table } : null;
  }
  const area = ctx.catalog.deliveryAreas.find((a) => same(a.name, order.area));
  if (!area || order.address.length < 5) return null;
  return { method, areaId: area.id, areaName: area.name, address: order.address };
}
