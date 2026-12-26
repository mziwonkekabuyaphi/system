// lib/services/vvip-extras.ts
// Settings for guest passes and table deposits (Settings > Event settings). Both are OFF by default.
// Read with select("*") so a database that hasn't had the migration yet reads as "off" instead of failing.

import type { SupabaseClient } from "@supabase/supabase-js"

export type BalanceMode = "deadline" | "door"

export interface VvipExtraSettings {
  guestPassesEnabled: boolean
  depositsEnabled: boolean
  /** Share of the table price taken up front, 5 to 95. */
  depositPercent: number
  /** deadline = the balance is due N hours before the event and unpaid tables are released; door = pay at the venue. */
  balanceMode: BalanceMode
  balanceDueHours: number
  /** An unpaid table that is released keeps its deposit (true) or gets it back (false). */
  forfeitDeposit: boolean
  /** WhatsApp the customer before the deadline and when their table is released. */
  balanceReminders: boolean
  /** Optional approved WhatsApp template for the balance reminder: {{1}} event, {{2}} amount, {{3}} due date. */
  balanceTemplate: string | null
}

export const DEFAULT_VVIP_EXTRAS: VvipExtraSettings = {
  guestPassesEnabled: false,
  depositsEnabled: false,
  depositPercent: 30,
  balanceMode: "deadline",
  balanceDueHours: 48,
  forfeitDeposit: true,
  balanceReminders: true,
  balanceTemplate: null,
}

type Row = Record<string, unknown>

export function vvipExtrasFromRow(row: Row | null | undefined): VvipExtraSettings {
  if (!row) return DEFAULT_VVIP_EXTRAS
  const int = (v: unknown, d: number, min: number, max: number) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d
  }
  return {
    guestPassesEnabled: row.guest_passes_enabled === true,
    depositsEnabled: row.deposits_enabled === true,
    depositPercent: int(row.deposit_percent, 30, 5, 95),
    balanceMode: row.balance_mode === "door" ? "door" : "deadline",
    balanceDueHours: int(row.balance_due_hours, 48, 1, 720),
    forfeitDeposit: row.forfeit_deposit !== false,
    balanceReminders: row.balance_reminders !== false,
    balanceTemplate: typeof row.balance_template === "string" && row.balance_template.trim() ? row.balance_template.trim() : null,
  }
}

export async function loadVvipExtras(supabase: SupabaseClient, tenantId: string): Promise<VvipExtraSettings> {
  try {
    const { data } = await supabase.from("tenant_event_settings").select("*").eq("tenant_id", tenantId).maybeSingle()
    return vvipExtrasFromRow(data as Row | null)
  } catch {
    return DEFAULT_VVIP_EXTRAS
  }
}
