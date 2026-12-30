import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { SetupDemo } from "../../SetupDemo"

export const metadata: Metadata = {
  title: "ZozoQueue staff management — team, clock-in, shifts, leave and payroll",
  description: "Add your team, track the hours they work, handle leave and turn hours into pay.",
}

// Keep in step with app/admin/staff and app/admin/shifts.
const POINTS = [
  ["Your team", "Add staff, set their rates and clock-in PINs, and keep their payroll details."],
  ["Clock-in", "Staff clock in with a PIN. You can allow only your paired tablets."],
  ["Timesheets", "See shifts that need attention, such as a forgotten clock-out."],
  ["Shifts", "An add-on. Publish schedules, then compare them with hours worked, late minutes and no-shows."],
  ["Leave", "Approve or decline requests and see who is off soon."],
  ["Payroll", "An add-on. Clocked hours become gross pay, with PAYE and UIF estimated. Add bonuses, tips and advances."],
  ["Pay rules", "Switch on overtime, Sunday and public-holiday rates if you use them."],
]

export default function StaffManagementPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Run your team from the same place as your queue.</h1>
          <p className={hero.lead}>Know who is working, what hours they did and what you owe them.</p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Try it: add staff, clock in, run pay.</h2>
          </div>
          <IndustryProvider locked>
            <SetupDemo initialTab="staff" />
          </IndustryProvider>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>What you get</h2>
          </div>
          <ul className={own.cases}>
            {POINTS.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
