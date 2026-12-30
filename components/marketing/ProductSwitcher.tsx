// components/marketing/ProductSwitcher.tsx
//
// The small "which product am I looking at" switcher shared by the Queue, Shisha, Lounge, Events and Online Store sites
// (and the way back to the ZozoApp platform site at "/"). One component, used by every top bar. It is a compact native <details> dropdown, so it needs
// no JavaScript and takes almost no room in the bar. It takes its colours from the page around it (--accent when the
// page defines one, else --ember), so it looks at home on either site.

import Link from "next/link"
import { Check, ChevronDown, LayoutGrid } from "lucide-react"
import styles from "./ProductSwitcher.module.css"

export type MarketingProduct = "shisha" | "lounge" | "events" | "store" | "queue" | "staff" | "app"

const PRODUCTS: ReadonlyArray<{ key: MarketingProduct; label: string; hint: string; href: string }> = [
  { key: "shisha", label: "ZozoShisha", hint: "Shisha sessions and refills", href: "/shisha" },
  { key: "lounge", label: "ZozoLounge", hint: "Members’ venues, door and floor", href: "/lounge" },
  { key: "events", label: "ZozoEvents", hint: "Tickets, box office and gate", href: "/events" },
  { key: "store", label: "WhatsApp Online Store", hint: "Orders, delivery and stock", href: "/store" },
  { key: "queue", label: "ZozoQueue", hint: "Bookings and queues", href: "/queue" },
  { key: "staff", label: "ZozoStaff", hint: "Clock-in, leave and payroll", href: "/zozostaff" },
  { key: "app", label: "ZozoApp", hint: "All products in one platform", href: "/" },
]

export function ProductSwitcher({ current }: { current: MarketingProduct }) {
  const here = PRODUCTS.find((p) => p.key === current)
  return (
    <details className={styles.switcher}>
      <summary className={styles.summary} aria-label={`Ndithini products. You are on ${here?.label ?? "this product"}`}>
        <LayoutGrid size={15} aria-hidden="true" />
        <span className={styles.label}>Products</span>
        <ChevronDown size={14} aria-hidden="true" className={styles.chev} />
      </summary>
      <div className={styles.menu}>
        {PRODUCTS.map((p) => (
          <Link key={p.key} href={p.href} className={styles.item} aria-current={p.key === current ? "true" : undefined}>
            <span><b>{p.label}</b><small>{p.hint}</small></span>
            {p.key === current && <Check size={15} aria-hidden="true" />}
          </Link>
        ))}
      </div>
    </details>
  )
}
