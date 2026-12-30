// app/queue/ProductMenu.tsx
//
// The "Products" menu in the ZozoQueue top bar. Looks like the shared ProductSwitcher, but lists ZozoQueue's
// own products. The other Zozo modules are linked from the footer.
import { ChevronDown, LayoutGrid } from "lucide-react"
import styles from "@/components/marketing/ProductSwitcher.module.css"
import { QUEUE_PRODUCTS } from "./products"
import nav from "./queueNav.module.css"

export function ProductMenu() {
  return (
    <details className={`${styles.switcher} ${nav.productMenu}`}>
      <summary className={styles.summary} aria-label="ZozoQueue products">
        <LayoutGrid size={15} aria-hidden="true" />
        <span className={styles.label}>Products</span>
        <ChevronDown size={14} aria-hidden="true" className={styles.chev} />
      </summary>
      <div className={styles.menu}>
        {QUEUE_PRODUCTS.map((p) => (
          <a key={p.href} href={p.href} className={styles.item}>
            <span><b>{p.label}</b><small>{p.hint}</small></span>
          </a>
        ))}
      </div>
    </details>
  )
}
