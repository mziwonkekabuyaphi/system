"use server"

// app/admin/pos/actions.ts
//
// The till. Same order of checks as the Orders actions: tenant from the session, POS module on,
// caller's permission, then the database. The browser sends ids, quantities and payment amounts only;
// create_pos_sale() reads the prices, checks the payments add up and takes the stock in one step.

import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { requireTenantMember } from "@/lib/tenant/current-tenant-member"
import { getTenantPermissions, type PermissionKey } from "@/lib/tenant/require-tenant-permission"
import { getEffectiveModules } from "@/lib/tenant/effective-modules"

import type { ActionResult, PaymentPart, SaleLineInput, TillData } from "./types"

const OPERATE = ["orders.operate", "orders.manage"] as PermissionKey[]

async function guard() {
  const { tenantId, userId } = await requireTenantMember()
  const supabase = getSupabaseServerClient()
  if (!supabase) return { error: "The server isn't configured." } as const
  if (!(await getEffectiveModules(tenantId)).on("pos")) return { error: "Point of sale isn't switched on for this shop." } as const
  const { granted } = await getTenantPermissions(OPERATE)
  if (!OPERATE.some((k) => granted.has(k))) return { error: "You don't have permission to use the till." } as const
  return { supabase, tenantId, userId } as const
}

export async function getTillData(): Promise<ActionResult<TillData>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }
  const { supabase, tenantId } = c

  const [services, products, sales] = await Promise.all([
    supabase.from("services").select("id, name, price").eq("tenant_id", tenantId).eq("active", true).order("name"),
    supabase
      .from("products")
      .select("id, name, price, track_inventory, stock_quantity")
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .eq("is_available", true)
      .order("name"),
    supabase
      .from("pos_sales")
      .select("id, sale_number, total, created_at, pos_sale_lines(name, quantity), pos_sale_payments(method, amount)")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
  ])
  const failed = services.error ?? products.error ?? sales.error
  if (failed) {
    console.error("[pos] load failed", failed)
    return { ok: false, error: "Couldn't load the till. Try again." }
  }

  return {
    ok: true,
    data: {
      items: [
        ...(services.data ?? []).map((s: any) => ({ kind: "service" as const, id: s.id, name: s.name, price: Number(s.price), stock: null })),
        ...(products.data ?? []).map((p: any) => ({
          kind: "product" as const,
          id: p.id,
          name: p.name,
          price: Number(p.price),
          stock: p.track_inventory && p.stock_quantity != null ? Number(p.stock_quantity) : null,
        })),
      ],
      recent: (sales.data ?? []).map((s: any) => ({
        id: s.id,
        number: s.sale_number,
        total: Number(s.total),
        createdAt: s.created_at,
        summary: (s.pos_sale_lines ?? []).map((l: any) => `${l.quantity} x ${l.name}`).join(", "),
        payments: (s.pos_sale_payments ?? []).map((p: any) => ({ method: p.method, amount: Number(p.amount) })),
      })),
    },
  }
}

export async function createSale(input: {
  clientRef: string
  lines: SaleLineInput[]
  payments: PaymentPart[]
  expectedTotal: number
}): Promise<ActionResult<{ saleNumber: number; repeat: boolean }>> {
  const c = await guard()
  if ("error" in c) return { ok: false, error: c.error! }

  const { data, error } = await c.supabase.rpc("create_pos_sale", {
    p_tenant: c.tenantId,
    p_user: c.userId,
    p_client_ref: input.clientRef,
    p_lines: input.lines.map(({ kind, id, quantity }) => ({ kind, id, quantity })),
    p_payments: input.payments.map(({ method, amount }) => ({ method, amount })),
    p_expected_total: input.expectedTotal,
  })
  if (error || !data) {
    console.error("[pos] create_pos_sale failed", error)
    return { ok: false, error: "The sale wasn't confirmed. Press Complete sale again: it won't be recorded twice." }
  }

  const r = data as { outcome: string; sale_number?: number; repeat?: boolean; name?: string; stock?: number }
  switch (r.outcome) {
    case "ok":
      return { ok: true, data: { saleNumber: Number(r.sale_number), repeat: !!r.repeat } }
    case "low_stock":
      return { ok: false, error: `Only ${r.stock} of ${r.name} left. Lower the quantity, or count it under Stock take.` }
    case "item_unavailable":
      return { ok: false, error: `${r.name ?? "An item"} is no longer for sale. Remove it and try again.` }
    case "price_changed":
      return { ok: false, error: "A price has changed. Check the new total and take payment again." }
    case "payment_mismatch":
      return { ok: false, error: "The payments don't add up to the total." }
    case "not_enabled":
      return { ok: false, error: "Point of sale isn't switched on for this shop." }
    default:
      return { ok: false, error: "That sale couldn't be saved. Check the quantities and amounts." }
  }
}
