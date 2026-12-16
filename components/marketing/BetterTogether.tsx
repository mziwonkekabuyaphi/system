// components/marketing/BetterTogether.tsx
//
// "Better together" block shown on both the Shisha and the Lounge home pages. One component, two voices.
// Every claim below was checked against the code:
//   - one admin: Lounge (/admin/lounge) and Shisha (/admin/shisha) are both tabs of the same /admin and sign-in;
//   - one staff list: both use the shop's Staff Management people and access levels, and staff are billed once per
//     shop (lib/services/product-billing.ts, staffOwner);
//   - one customer record: lounge_members.customer_id and shisha_sessions.customer_id both point at tenant_customers;
//   - neither needs the other: neither module has a row in module_requires, and Lounge supports Lounge-only shops.

import Link from "next/link"
import { ArrowRight, Contact, LayoutDashboard, Users } from "lucide-react"
import styles from "./BetterTogether.module.css"

const POINTS = [
  [LayoutDashboard, "One admin", "Both run from the same sign-in and the same admin page. Switch from the Shisha tab to the Lounge tab without logging in again."],
  [Users, "One staff list", "Add your team once. Each product has its own access levels, so a floor host can run sessions without touching settings. Staff are billed once, never once per product."],
  [Contact, "One customer record", "When someone is both a member and a shisha customer, they are one person in your customer list, matched by their phone number."],
] as const

export function BetterTogether({ from }: { from: "shisha" | "lounge" }) {
  const onLounge = from === "lounge"
  return (
    <section className={styles.block} aria-labelledby="better-together">
      <div className={styles.inner}>
        <div className={styles.head}>
          <span className={styles.kicker}>Better together</span>
          <h2 id="better-together">{onLounge ? "Run shisha on the same floor?" : "Running a members’ lounge too?"}</h2>
          <p>
            {onLounge
              ? "ZozoLounge works on its own. If your venue also serves shisha, ZozoShisha plugs into the same account."
              : "ZozoShisha works on its own. If your venue also runs a members’ lounge, ZozoLounge plugs into the same account."}
          </p>
        </div>
        <div className={styles.points}>
          {POINTS.map(([Icon, title, body]) => (
            <article key={title} className={styles.point}>
              <span className={styles.icon}><Icon size={20} /></span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
        <p className={styles.note}>
          {onLounge ? "ZozoLounge doesn’t need ZozoShisha." : "ZozoShisha doesn’t need ZozoLounge."} Switch on one, or both.{" "}
          <Link href={onLounge ? "/shisha" : "/lounge"}>
            {onLounge ? "See ZozoShisha" : "See ZozoLounge"} <ArrowRight size={14} />
          </Link>
        </p>
      </div>
    </section>
  )
}
