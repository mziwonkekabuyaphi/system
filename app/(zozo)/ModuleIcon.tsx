// app/(zozo)/ModuleIcon.tsx
//
// Maps a module's icon name (plain data in modules.ts) to its lucide icon..

import { Armchair, CalendarDays, Flame, Globe, Package, Ticket, Users, Wallet, Wine } from "lucide-react"
import type { ZozoModule } from "./modules"

const ICONS = {
  queue: CalendarDays,
  shisha: Flame,
  lounge: Armchair,
  events: Ticket,
  orders: Package,
  tables: Wine,
  passport: Wallet,
  staff: Users,
  web: Globe,
} as const

export function ModuleIcon({ name, size = 20 }: { name: ZozoModule["icon"]; size?: number }) {
  const Icon = ICONS[name]
  return <Icon size={size} aria-hidden="true" />
}
