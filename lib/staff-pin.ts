// Server-only: confirm the person holding a paired phone with their own clock-in PIN.
import type { getSupabaseServerClient } from "@/lib/supabase/admin"

type ServerClient = NonNullable<ReturnType<typeof getSupabaseServerClient>>

const MESSAGES: Record<string, string> = {
  wrong: "That PIN isn't right.",
  limited: "Too many wrong PINs. Wait 10 minutes.",
  no_pin: "You don't have a clock-in PIN yet. Ask a manager to set one.",
}

/** Null when the PIN is right, otherwise what to tell the person. Fails closed. */
export async function pinProblem(db: ServerClient, tenantId: string, staffId: string, pin: unknown): Promise<string | null> {
  const value = typeof pin === "string" ? pin.trim() : ""
  if (!value || value.length > 20) return "Enter your clock-in PIN."
  const { data, error } = await db.rpc("staff_pin_check", { p_tenant_id: tenantId, p_staff_id: staffId, p_pin: value })
  if (error) {
    console.error("[staff-pin] check failed:", error.message)
    return "Couldn't check your PIN. Please try again."
  }
  return data === "ok" ? null : (MESSAGES[String(data)] ?? "Couldn't check your PIN.")
}
