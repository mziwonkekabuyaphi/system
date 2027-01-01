// The dashboard sidebar shared by the spa and salon demos. Mirrors the <aside> in app/admin/AdminView.tsx.
import { ChevronsRight, LogOut, PanelLeft } from "lucide-react"
import s from "./salonDiary.module.css"

const NAV = [["Control Centre", "Appointments", "Live Queue", "Monitor", "Inbox"], ["Analytics", "Analytics"], ["System", "Workforce", "Billing & Plans", "Settings"]]

export function SalonSidebar({ active }: { active: string }) {
  return (
    <div className={s.side} aria-hidden="true">
      <div className={s.brand}><i>S</i>Serenity Spa &amp; Salon</div>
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
