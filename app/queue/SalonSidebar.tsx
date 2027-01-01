// The dashboard sidebar shared by the queue and appointments demos. Mirrors the <aside> in app/admin/AdminView.tsx.
import { ChevronsRight, LogOut, PanelLeft } from "lucide-react"
import s from "./salonDiary.module.css"

const NAV = [["Control Centre", "Appointments", "Live Queue", "Monitor", "Inbox"], ["Analytics", "Analytics"], ["System", "Workforce", "Billing & Plans", "Settings"]]

/** The example shop a demo shows. Left out, the demos show the spa and salon. */
export type DemoShop = { name: string; initial: string; services: readonly string[] }

export function SalonSidebar({ active, shop }: { active: string; shop?: DemoShop }) {
  return (
    <div className={s.side} aria-hidden="true">
      <div className={s.brand}><i>{shop?.initial ?? "S"}</i>{shop?.name ?? "Serenity Spa & Salon"}</div>
      {NAV.map(([group, ...items]) => (
        <div key={group}>
          <small>{group}</small>
          {items.map((n) => <span key={n} data-on={n === active}>{n}</span>)}
        </div>
      ))}
      <div className={s.foot}>
        <span><LogOut size={15} />Sign out</span>
        <span><ChevronsRight size={15} />Keep open</span>
        <span><PanelLeft size={15} />Always show</span>
      </div>
    </div>
  )
}
